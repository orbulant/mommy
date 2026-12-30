import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import packageInfo from '../package.json' with { type: 'json' };

const WING = 'mommy';
const COMMAND = process.platform === 'win32' ? 'mempalace-mcp.exe' : 'mempalace-mcp';
export const INSTALL_COMMAND = 'uv tool install mempalace';
const CALL_MILLISECONDS = 300_000; // the first save downloads MemPalace's language model
const LIST_PAGE = 100; // the most MemPalace lists at once
const CHOICES_PER_READ = 20; // agents cut off long tool results
// MemPalace takes one writer at a time and refuses the others, for minutes while it imports a long chat history.
const MAX_SAVE_TRIES = 25;
const MAX_RETRY_SECONDS = 30;
// How MemPalace answers before anything has been saved in it.
const EMPTY_ERRORS = /Chroma database missing|No palace found/;
const DIVIDER = '\n\n---\n\n';

let pendingSaves = Promise.resolve();
let saveProblem;

// `uv tool install` uses ~/.local/bin, which apps that were not started from a terminal don't have on their PATH.
function findMemPalace() {
  const folders = [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.local', 'bin')];
  return folders.map((folder) => join(folder, COMMAND)).find((path) => existsSync(path));
}

// 'on', 'off' when the person turned it off, or 'missing' when MemPalace is not installed.
export function historyStatus() {
  if (process.env.MOMMY_HISTORY === '0') return 'off';
  return findMemPalace() ? 'on' : 'missing';
}

// Starts MemPalace only for as long as it is needed: it uses hundreds of megabytes of memory while it runs.
async function withPalace(use) {
  if (process.env.MOMMY_HISTORY === '0') throw new Error('History is turned off by MOMMY_HISTORY=0.');
  const command = findMemPalace();
  if (!command) throw new Error(`MemPalace is not installed. It is installed with: ${INSTALL_COMMAND}`);

  const client = new Client({ name: packageInfo.name, version: packageInfo.version });
  try {
    await client.connect(new StdioClientTransport({ command, env: process.env, stderr: 'ignore' }));
    return await use(async (name, args) => {
      const { content } = await client.callTool({ name: `mempalace_${name}`, arguments: args }, undefined, { timeout: CALL_MILLISECONDS });
      const reply = JSON.parse(content[0].text);
      if (reply.error) throw new Error(`MemPalace: ${reply.error}`);
      return reply;
    });
  } finally {
    await client.close();
  }
}

const save = (room, content) => withPalace((call) => call('add_drawer', { wing: WING, room, content, added_by: WING }));

// Saving the same text twice keeps one copy, so trying again is safe.
async function saveWithRetries(room, content) {
  for (let tries = 1; ; tries += 1) {
    try {
      return await save(room, content);
    } catch (error) {
      if (tries === MAX_SAVE_TRIES) throw error;
      await sleep(Math.min(2 ** (tries - 1), MAX_RETRY_SECONDS) * 1000);
    }
  }
}

async function listPage(call, room, offset) {
  try {
    return await call('list_drawers', { wing: WING, room, limit: LIST_PAGE, offset });
  } catch (error) {
    if (EMPTY_ERRORS.test(error.message)) return { drawers: [], count: 0, total: 0 };
    throw error;
  }
}

async function listNewestFirst(call, room) {
  const drawers = [];
  let total;
  do {
    const page = await listPage(call, room, drawers.length);
    if (page.count === 0) break;
    drawers.push(...page.drawers);
    total = page.total;
  } while (drawers.length < total);
  return drawers.sort((a, b) => b.metadata.filed_at.localeCompare(a.metadata.filed_at)).map(({ drawer_id: id }) => id);
}

async function readDrawers(call, ids) {
  if (ids.length === 0) return [];
  const { results } = await call('get_drawers', { drawer_ids: ids });
  return results.map(({ drawer_id: id, content }) => ({ id, content }));
}

const line = (label, value) => (value?.length ? [`${label}: ${[value].flat().join(', ')}`] : []);

function describeOption({ label, summary, pros = [], cons = [] }, index) {
  return [`${index + 1}. ${label}: ${summary}`, ...pros.map((text) => `   + ${text}`), ...cons.map((text) => `   - ${text}`)];
}

function describeQuestion({ id, question, help, options = [] }, { answers = {}, reasons = {} }) {
  return [
    '',
    `Question: ${question}`,
    ...line('Context', help),
    `Picked: ${[answers[id] ?? []].flat().join(', ') || 'nothing'}`,
    ...line('What decided it', reasons[id]),
    ...line('Recommended', options.find(({ recommended }) => recommended)?.label),
    ...(options.length ? ['Options, in the order offered:', ...options.flatMap(describeOption)] : []),
  ];
}

// Plain sentences, because MemPalace searches by meaning. Previews are left out: they say little about the reasons.
export function describeChoices(page, sent, when = new Date()) {
  return [
    `Decision: ${page.title}`,
    `When: ${when.toISOString()}`,
    `Project: ${basename(process.env.CLAUDE_PROJECT_DIR || process.cwd())}`,
    ...line('Why it mattered', page.intro),
    ...line('Their note', sent.notes),
    ...(page.questions ?? []).flatMap((question) => describeQuestion(question, sent)),
  ].join('\n');
}

// Saves in the background, so the agent gets the answer straight away.
export function saveChoices(page, sent) {
  const saidSomething = sent.notes || Object.values(sent.answers ?? {}).some((answer) => answer.length > 0);
  if (!saidSomething || historyStatus() !== 'on') return;

  const content = describeChoices(page, sent);
  pendingSaves = pendingSaves
    .then(() => saveWithRetries('choices', content))
    .catch((error) => (saveProblem = `An earlier answer was not saved to the history. ${error.message}`));
}

export const finishSaving = () => pendingSaves;

// Reported once, with the next answer.
export function takeSaveProblem() {
  const problem = saveProblem;
  saveProblem = undefined;
  return problem;
}

export async function readHistory(offset = 0) {
  await finishSaving();
  return withPalace(async (call) => {
    const ids = await listNewestFirst(call, 'choices');
    const [latest] = await readDrawers(call, (await listNewestFirst(call, 'fingerprints')).slice(0, 1));
    const next = offset + CHOICES_PER_READ;
    return {
      fingerprint: latest?.content,
      total_choices: ids.length,
      choices: await readDrawers(call, ids.slice(offset, next)),
      next_offset: next < ids.length ? next : undefined,
    };
  });
}

// Every version is kept. The concerns go first, so they can be read back on their own.
export const saveFingerprint = (concerns, fingerprint) => save('fingerprints', [concerns, `Fingerprint of ${new Date().toISOString()}\n\n${fingerprint}`].join(DIVIDER));

export async function readConcerns() {
  if (historyStatus() !== 'on') return undefined;
  const [latest] = await withPalace(async (call) => readDrawers(call, (await listNewestFirst(call, 'fingerprints')).slice(0, 1)));
  return latest?.content.split(DIVIDER)[0];
}
