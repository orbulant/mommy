#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import packageInfo from '../package.json' with { type: 'json' };
import { openBrowser } from './open-browser.mjs';
import { PageServer } from './page-server.mjs';
import { renderPage } from './render.mjs';
import { pageShape } from './schema.mjs';

// Many MCP clients give up on a call after 60 seconds, so by default we answer "still waiting" before that.
const WAIT_SECONDS = Number(process.env.MOMMY_WAIT_SECONDS) || 50;
const PROGRESS_SECONDS = 15;

const pages = new PageServer();
const server = new McpServer(
  { name: packageInfo.name, version: packageInfo.version },
  {
    instructions:
      'Use ask_on_page instead of a list in chat when someone has to choose between options that are easier to see than to read, when several decisions are needed at once, or to explain finished work. It opens a page in their browser and returns their answers.',
  },
);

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
function reportProgress({ _meta, sendNotification }) {
  if (_meta?.progressToken === undefined) return () => {};

  let progress = 0;
  const timer = setInterval(() => {
    progress += 1;
    sendNotification({ method: 'notifications/progress', params: { progressToken: _meta.progressToken, progress, message: 'Waiting for the answers in the browser' } }).catch(() => {});
  }, PROGRESS_SECONDS * 1000);
  return () => clearInterval(timer);
}

async function waitForAnswers(id, extra) {
  const stopProgress = reportProgress(extra);
  let timer;
  const timeUp = new Promise((resolve) => {
    timer = setTimeout(resolve, WAIT_SECONDS * 1000);
    extra.signal.addEventListener('abort', resolve);
  });

  const answers = await Promise.race([pages.answersFor(id), timeUp]);
  clearTimeout(timer);
  stopProgress();
  return answers ? result({ status: 'answered', ...answers }) : stillWaiting(id, true);
}

server.registerTool(
  'ask_on_page',
  {
    title: 'Ask on a page',
    description:
      'Open an interactive page in the person\'s browser that explains something, lets them choose between options with mock-ups, diagrams and trade-offs, and teaches the unfamiliar parts. Waits, then returns their answers and notes. Text fields are plain text; `backticks` become code. Never include secrets.',
    inputSchema: pageShape,
  },
  async (page, extra) => {
    const { id, url } = await pages.publish(renderPage(page));
    return (await openBrowser(url)) ? waitForAnswers(id, extra) : stillWaiting(id, false);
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

// The page server would keep this process alive after the client has gone.
process.stdin.on('end', () => process.exit());
await server.connect(new StdioServerTransport());
