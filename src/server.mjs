#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import packageInfo from '../package.json' with { type: 'json' };
import { finishSaving, historyStatus, readConcerns, readHistory, saveChoices, saveFingerprint, takeSaveProblem } from './history.mjs';
import { LEVELS, describeLevel, readLevel, saveLevel } from './level.mjs';
import { openBrowser } from './open-browser.mjs';
import { PageServer } from './page-server.mjs';
import { renderPage } from './render.mjs';
import { pageShape } from './schema.mjs';

// Many MCP clients give up on a call after 60 seconds, so by default we answer "still waiting" before that.
const WAIT_SECONDS = Number(process.env.MOMMY_WAIT_SECONDS) || 50;
const PROGRESS_SECONDS = 15;
// Claude Code cuts a tool description off after about 2,000 characters, and the rest of ours uses about half.
const MAX_CONCERNS_LENGTH = 600;

const pages = new PageServer();
let level = readLevel();
let concerns;
const server = new McpServer(
  { name: packageInfo.name, version: packageInfo.version },
  {
    instructions:
      'Always use ask_on_page, not chat, for an explanation that takes more than a few sentences: how or why something works, a walkthrough, a commit or finished work, the results of a review or research. Also use it when someone has to choose between options that are easier to see than to read, or when several decisions are needed at once. Instructions from the person or their project come first. It opens a page in their browser and returns their answers.',
  },
);

const describeConcerns = () =>
  concerns
    ? `

What this reader usually worries about: ${concerns}
When an option conflicts with one of these, say so in its cons. Still rank and recommend on merit, not on what they usually pick.`
    : '';

const askDescription = () =>
  `Open an interactive page in the person's browser that explains something, lets them choose between options with mock-ups, diagrams and trade-offs, and teaches the unfamiliar parts. Waits, then returns their answers and notes. Text fields are plain text; \`backticks\` become code. Never include secrets.

Write every word of the page for this reader. ${describeLevel(level)}

At every level: name the thing instead of writing "it" or a label you made up. Use full sentences, not arrows or fragments. Say plainly when something failed, was skipped or is a guess.${describeConcerns()}`;

function changeLevel(newLevel) {
  if (!LEVELS[newLevel]) throw new Error(`Unknown level: ${newLevel}`);
  level = newLevel;
  saveLevel(level);
  askOnPage.update({ description: askDescription() });
}

function changeConcerns(newConcerns) {
  if (!newConcerns) return;
  concerns = newConcerns;
  askOnPage.update({ description: askDescription() });
}

const result = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });

const stillWaiting = (id, wasOpened) =>
  result({
    status: 'waiting',
    page_id: id,
    url: pages.urlOf(id),
    next: wasOpened
      ? 'The person is still reading. Call wait_for_answers with this page_id. If they answer in chat instead, use that and stop waiting.'
      : 'The browser could not be opened. Give the person this url, then call wait_for_answers with this page_id.',
  });

// Clients that show progress restart their timeout each time it arrives.
function reportProgress({ _meta, sendNotification }, message) {
  if (_meta?.progressToken === undefined) return () => {};

  let progress = 0;
  const report = () => {
    progress += 1;
    sendNotification({ method: 'notifications/progress', params: { progressToken: _meta.progressToken, progress, message } }).catch(() => {});
  };
  report();
  const timer = setInterval(report, PROGRESS_SECONDS * 1000);
  return () => clearInterval(timer);
}

async function waitForAnswers(id, extra, browser) {
  const stopProgress = reportProgress(extra, `Waiting for your answer${browser ? ` in ${browser}` : ''}. Open in any browser: ${pages.urlOf(id)}`);
  let timer;
  const timeUp = new Promise((resolve) => {
    timer = setTimeout(resolve, WAIT_SECONDS * 1000);
    extra.signal.addEventListener('abort', resolve);
  });

  const answers = await Promise.race([pages.answersFor(id), timeUp]);
  clearTimeout(timer);
  stopProgress();
  if (!answers) return stillWaiting(id, true);
  if (answers.closed) {
    return result({
      status: 'closed',
      next: 'The page was closed without an answer. Do not open it again or repeat its questions. Carry on in chat with whatever does not depend on the answers, and say in one line what does.',
    });
  }
  if (answers.level === undefined) return result({ status: 'answered', ...answers, history_problem: takeSaveProblem() });

  changeLevel(answers.level);
  return result({ status: 'rewrite', next: 'The person asked for this page at another level. Write it again for this reader and call ask_on_page.', reader: describeLevel(level) });
}

const askOnPage = server.registerTool(
  'ask_on_page',
  {
    title: 'Ask on a page',
    description: askDescription(),
    inputSchema: pageShape,
  },
  async (page, extra) => {
    const { id, url } = await pages.publish(renderPage(page, level, historyStatus()));
    pages.answersFor(id).then((sent) => saveChoices(page, sent));
    const browser = await openBrowser(url);
    return browser ? waitForAnswers(id, extra, browser) : stillWaiting(id, false);
  },
);

server.registerTool(
  'wait_for_answers',
  {
    title: 'Wait for answers',
    description: 'Keep waiting for a page that ask_on_page returned as "waiting".',
    inputSchema: { page_id: z.string() },
  },
  async ({ page_id: id }, extra) => {
    if (!pages.answersFor(id)) throw new Error('Unknown page_id. Pages last until the session ends: open a new one with ask_on_page.');
    return waitForAnswers(id, extra);
  },
);

server.registerTool(
  'set_level',
  {
    title: 'Set explanation level',
    description: `Change how pages are written for this person, from now on and in every agent. Use only when they ask. ${LEVELS.map(({ name, reader }, index) => `${index} ${name}: ${reader}`).join(' ')}`,
    inputSchema: { level: z.number().int().min(0).max(LEVELS.length - 1) },
  },
  ({ level: newLevel }) => {
    changeLevel(newLevel);
    return result({ status: 'saved', reader: describeLevel(level) });
  },
);

server.registerTool(
  'read_choices',
  {
    title: 'Read past choices',
    description: `Read what this person chose on earlier pages, newest first, and their latest fingerprint: a description of how they decide. Use only when they ask about their choices or their fingerprint. Repeat with next_offset until it is missing.

To build a fingerprint: read every choice, find the concerns and trade-offs that repeat, and note when they overruled the recommendation. Back every claim with the ids of the choices behind it, and list the choices that contradict it. Show the draft with ask_on_page, then call save_fingerprint with what they approved.`,
    inputSchema: { offset: z.number().int().min(0).optional() },
    annotations: { readOnlyHint: true },
  },
  async ({ offset }) => result(await readHistory(offset)),
);

server.registerTool(
  'save_fingerprint',
  {
    title: 'Save the fingerprint',
    description: 'Save the description of how this person decides, after they approved it on a page or in chat. Earlier versions are kept.',
    inputSchema: {
      concerns: z.string().min(1).max(MAX_CONCERNS_LENGTH).describe('What they usually worry about, in a few plain sentences. Every agent sees this before it writes a page. No project or client names.'),
      fingerprint: z.string().min(1).describe('The full text, with the ids of the choices behind each claim.'),
    },
  },
  async ({ concerns: newConcerns, fingerprint }) => {
    await saveFingerprint(newConcerns, fingerprint);
    changeConcerns(newConcerns);
    return result({ status: 'saved' });
  },
);

// The page server would keep this process alive after the client has gone.
process.stdin.on('end', () => finishSaving().finally(() => process.exit()));
await server.connect(new StdioServerTransport());
readConcerns().then(changeConcerns, (error) => console.error(`mommy could not read the fingerprint. ${error.message}`));
