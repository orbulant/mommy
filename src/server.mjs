#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import packageInfo from '../package.json' with { type: 'json' };
import { LEVELS, describeLevel, readLevel, saveLevel } from './level.mjs';
import { openBrowser } from './open-browser.mjs';
import { PageServer } from './page-server.mjs';
import { renderPage } from './render.mjs';
import { pageShape } from './schema.mjs';

// Many MCP clients give up on a call after 60 seconds, so by default we answer "still waiting" before that.
const WAIT_SECONDS = Number(process.env.MOMMY_WAIT_SECONDS) || 50;
const PROGRESS_SECONDS = 15;

const pages = new PageServer();
let level = readLevel();
const server = new McpServer(
  { name: packageInfo.name, version: packageInfo.version },
  {
    instructions:
      'Always use ask_on_page, not chat, for an explanation that takes more than a few sentences: how or why something works, a walkthrough, a commit or finished work, the results of a review or research. Also use it when someone has to choose between options that are easier to see than to read, or when several decisions are needed at once. Instructions from the person or their project come first. It opens a page in their browser and returns their answers.',
  },
);

const askDescription = () =>
  `Open an interactive page in the person's browser that explains something, lets them choose between options with mock-ups, diagrams and trade-offs, and teaches the unfamiliar parts. Waits, then returns their answers and notes. Text fields are plain text; \`backticks\` become code. Never include secrets.

Write every word of the page for this reader. ${describeLevel(level)}

At every level: name the thing instead of writing "it" or a label you made up. Use full sentences, not arrows or fragments. Say plainly when something failed, was skipped or is a guess.`;

function changeLevel(newLevel) {
  if (!LEVELS[newLevel]) throw new Error(`Unknown level: ${newLevel}`);
  level = newLevel;
  saveLevel(level);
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
  if (answers.level === undefined) return result({ status: 'answered', ...answers });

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
    const { id, url } = await pages.publish(renderPage(page, level));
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

// The page server would keep this process alive after the client has gone.
process.stdin.on('end', () => process.exit());
await server.connect(new StdioServerTransport());
