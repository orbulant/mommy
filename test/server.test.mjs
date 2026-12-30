// Drives the built server the way a coding agent does. Run with `npm test`.
import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { request } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { PageServer } from '../src/page-server.mjs';

const trivia = [{ title: 'Why `inverse_of`?', terms: [{ term: 'inverse_of', from: 'Rails', meaning: 'Names the other side.' }] }];
const config = mkdtempSync(join(tmpdir(), 'mommy-'));
// The stand-in for MemPalace comes first on the PATH, so tests never write to a real one.
const testEnv = {
  ...process.env,
  PATH: [resolve('test/bin'), process.env.PATH].join(delimiter),
  FAKE_PALACE: join(config, 'palace.json'),
  MOMMY_HISTORY: '1',
  MOMMY_OPEN: '0',
  MOMMY_WAIT_SECONDS: '1',
  XDG_CONFIG_HOME: config,
};
const client = new Client({ name: 'test', version: '1.0.0' });

before(() =>
  client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['dist/server.mjs'],
      env: testEnv,
    }),
  ),
);
after(() => client.close());

const call = async (name, args) => {
  const { content, isError } = await client.callTool({ name, arguments: args });
  return isError ? { error: content[0].text } : JSON.parse(content[0].text);
};
const open = (page) => call('ask_on_page', { title: 'Pick a colour', trivia, ...page });
const answer = (url, body) => fetch(url, { method: 'POST', body: JSON.stringify(body) });

test('the history is empty before the first choice', async () => {
  assert.deepEqual(await call('read_choices', {}), { total_choices: 0, choices: [] });
});

test('returns the answers given on the page', async () => {
  const page = await open({ questions: [{ id: 'colour', question: 'Which?', options: [{ label: 'Red', summary: 'Warm' }, { label: 'Blue', summary: 'Cool' }] }] });
  assert.equal(page.status, 'waiting');
  assert.equal((await call('wait_for_answers', { page_id: page.page_id })).status, 'waiting');

  assert.equal((await answer(page.url, { answers: { colour: 'Red' }, notes: 'Thanks' })).status, 204);
  assert.equal((await answer(page.url, { answers: { colour: 'Blue' }, notes: '' })).status, 409);
  assert.deepEqual(await call('wait_for_answers', { page_id: page.page_id }), { status: 'answered', answers: { colour: 'Red' }, notes: 'Thanks' });
});

test('a closed page ends the wait, a reloaded one does not', async () => {
  const [closed, reloaded] = [await open({}), await open({})];
  await Promise.all([answer(closed.url, { closed: true }), answer(reloaded.url, { closed: true })]);
  await answer(reloaded.url, { closed: false });
  await sleep(5500);

  assert.equal((await call('wait_for_answers', { page_id: closed.page_id })).status, 'closed');
  assert.equal((await answer(closed.url, { answers: {} })).status, 409);
  assert.equal((await call('wait_for_answers', { page_id: reloaded.page_id })).status, 'waiting');
});

test('a page open in two browsers stays open until both are closed, and the first answer counts', async () => {
  const page = await open({});
  await answer(page.url, { tab: 'a', closed: false });
  await answer(page.url, { tab: 'b', closed: false });
  await answer(page.url, { tab: 'a', closed: true });
  await sleep(5500);

  assert.equal((await fetch(page.url, { method: 'HEAD' })).status, 200);
  assert.equal((await answer(page.url, { tab: 'b', answers: {}, notes: 'First' })).status, 204);
  assert.equal((await fetch(page.url, { method: 'HEAD' })).status, 410);
  assert.equal((await answer(page.url, { answers: {}, notes: 'Second' })).status, 409);
  assert.equal((await call('wait_for_answers', { page_id: page.page_id })).notes, 'First');
});

test('a page whose browser crashed ends the wait after ten silent minutes', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const pages = new PageServer();
  const { id, url } = await pages.publish('<p>Hello</p>');
  let outcome;
  pages.answersFor(id).then((answers) => (outcome = answers));

  await answer(url, { tab: 'a', closed: false });
  mock.timers.tick(9 * 60_000);
  assert.equal((await fetch(url, { method: 'HEAD' })).status, 200); // a tab checking in starts the count again
  mock.timers.tick(9 * 60_000);
  await sleep(0);
  assert.equal(outcome, undefined);

  mock.timers.tick(60_000);
  await sleep(0);
  assert.deepEqual(outcome, { closed: true });
  assert.equal((await fetch(url, { method: 'HEAD' })).status, 423);
  mock.timers.reset();
});

test('the link is reported as soon as the wait starts', async () => {
  const page = await open({});
  const messages = [];
  await client.callTool({ name: 'wait_for_answers', arguments: { page_id: page.page_id } }, undefined, { onprogress: ({ message }) => messages.push(message) });
  assert.deepEqual(messages, [`Waiting for your answer. Open in any browser: ${page.url}`]);
});

test('options are numbered in the order they are ranked, however many there are', async () => {
  const options = Array.from({ length: 12 }, (_, index) => ({ label: `Way ${index}`, summary: 'Works' }));
  const { url } = await open({ questions: [{ id: 'way', question: 'Which?', options }] });
  assert.match(await (await fetch(url)).text(), /value="Way 11">12\. Way 11</);
});

test('text is escaped and mock-ups are sandboxed', async () => {
  const { url } = await open({ explained: [{ title: 'First', detail: '<i>x</i>' }], intro: '<script>bad()</script> `code`', after: { type: 'html', content: '<b>x</b>' }, before: { type: 'code', content: 'a < b' } });
  const html = await (await fetch(url)).text();

  assert.doesNotMatch(html, /<script>bad|<i>x/);
  assert.match(html, /Step by step/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<iframe sandbox="allow-scripts"/);
});

test('other websites cannot read or answer a page', async () => {
  const { url } = await open({});
  const { port, pathname, origin } = new URL(url);
  const status = (path, headers) => new Promise((resolve) => request({ host: '127.0.0.1', port, path, headers }, (response) => resolve(response.resume().statusCode)).end());

  assert.equal((await answer(`${origin}/guess`, {})).status, 404);
  assert.equal(await status(pathname, { host: 'evil.example' }), 403);
  assert.equal(await status('/web/../package.json'), 404);
});

test('mistakes come back as errors the agent can fix', async () => {
  assert.match((await call('ask_on_page', { title: 'No trivia' })).error, /trivia/);
  assert.match((await open({ before: { type: 'image', content: '/etc/hosts' }, after: { type: 'code', content: '' } })).error, /Not an image/);
  assert.match((await call('wait_for_answers', { page_id: 'nope' })).error, /Unknown page_id/);
});

test('the level changes how the agent is told to write, from chat or from the page', async () => {
  const description = async () => (await client.listTools()).tools.find(({ name }) => name === 'ask_on_page').description;
  const saved = () => readFileSync(join(config, 'mommy/level'), 'utf8').trim();
  assert.match(await description(), /Level 2, Developer/);

  await call('set_level', { level: 3 });
  assert.match(await description(), /Level 3, Senior/);
  assert.equal(saved(), '3');

  const page = await open({});
  assert.match(await (await fetch(page.url)).text(), /<option value="3" selected>/);
  await answer(page.url, { level: 0 });
  const reply = await call('wait_for_answers', { page_id: page.page_id });
  assert.equal(reply.status, 'rewrite');
  assert.match(reply.reader, /Level 0, Beginner/);
  assert.equal(saved(), '0');

  assert.match((await call('set_level', { level: 4 })).error, /level/);
});

test('answers are saved in the background, even when MemPalace is busy at first, and closed pages are not', async () => {
  const before = (await call('read_choices', {})).total_choices;
  const page = await open({
    title: 'Which store?',
    questions: [{ id: 'store', question: 'Where?', options: [{ label: 'File', summary: 'Simple', recommended: true }, { label: 'Database', summary: 'Searchable', cons: ['Heavier'] }] }],
  });
  assert.match(await (await fetch(page.url)).text(), /data-reason="store"[\s\S]*saved in MemPalace/);
  await answer(page.url, { answers: { store: 'Database' }, reasons: { store: 'I want to search it' }, notes: '' });
  await answer((await open({ title: 'Nothing said' })).url, { answers: {}, notes: '' });
  await answer((await open({ title: 'Other level' })).url, { level: 0 });

  const { choices, total_choices: total } = await call('read_choices', {});
  assert.equal(total, before + 1);
  assert.match(choices[0].content, /Decision: Which store\?[\s\S]*Picked: Database\nWhat decided it: I want to search it\nRecommended: File[\s\S]*2\. Database: Searchable\n {3}- Heavier/);
});

test('a saved fingerprint reaches the agent before it writes a page, now and in later sessions', async () => {
  const description = async (from) => (await from.listTools()).tools.find(({ name }) => name === 'ask_on_page').description;
  await call('save_fingerprint', { concerns: 'Old worry.', fingerprint: 'First version' });
  await call('save_fingerprint', { concerns: 'Too many moving parts.', fingerprint: 'Second version' });
  assert.match(await description(client), /usually worries about: Too many moving parts\.\n/);
  assert.match((await call('read_choices', {})).fingerprint, /Second version/);
  assert.match((await call('save_fingerprint', { concerns: 'x'.repeat(601), fingerprint: 'Long' })).error, /concerns/);

  const later = new Client({ name: 'later', version: '1.0.0' });
  await later.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.mjs'], env: testEnv }));
  for (let tries = 0; tries < 50 && !/Too many/.test(await description(later)); tries += 1) await sleep(100);
  assert.match(await description(later), /Too many moving parts/);
  await later.close();
});

test('MOMMY_HISTORY=0 saves nothing', async () => {
  const off = new Client({ name: 'off', version: '1.0.0' });
  await off.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.mjs'], env: { ...testEnv, MOMMY_HISTORY: '0' } }));
  const { content } = await off.callTool({ name: 'ask_on_page', arguments: { title: 'Private', trivia } });
  const { url } = JSON.parse(content[0].text);
  assert.doesNotMatch(await (await fetch(url)).text(), /MemPalace/);
  await answer(url, { answers: {}, notes: 'Keep this out' });
  await off.close();
  assert.doesNotMatch(readFileSync(testEnv.FAKE_PALACE, 'utf8'), /Keep this out/);
});

test('without MemPalace, a page warns that nothing is saved and the agent learns how to install it', async () => {
  const bare = new Client({ name: 'bare', version: '1.0.0' });
  await bare.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.mjs'], env: { ...testEnv, PATH: '', HOME: config, USERPROFILE: config } }));
  const { content } = await bare.callTool({ name: 'ask_on_page', arguments: { title: 'Bare', trivia } });
  assert.match(await (await fetch(JSON.parse(content[0].text).url)).text(), /not being saved[\s\S]*uv tool install mempalace/);
  assert.match((await bare.callTool({ name: 'read_choices', arguments: {} })).content[0].text, /uv tool install mempalace/);
  await bare.close();
});
