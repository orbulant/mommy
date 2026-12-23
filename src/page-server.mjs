import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_FILES = ['page.css', 'page.js', 'highlight.min.js', 'mermaid.min.js', 'icon.svg'];
const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
// Open tabs ask for the page's status to learn that it was answered in another tab, or that the agent stopped waiting.
const ANSWERED_STATUS = 410;
const CLOSED_STATUS = 423;
const MAX_ANSWER_BYTES = 1_000_000;
const RELOAD_MILLISECONDS = 5000;
// An open tab checks in every few seconds, or about once a minute in the background. A crashed one goes silent.
const SILENCE_CHECK_MILLISECONDS = 30_000;
const MAX_SILENT_CHECKS = 20;
const webFolder = fileURLToPath(new URL('../web/', import.meta.url));

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_ANSWER_BYTES) throw new Error('Answer too large');
  }
  return JSON.parse(body);
}

// The page can be open in several tabs or browsers. It counts as closed once none are left.
function trackTab(page, { tab, closed }) {
  clearTimeout(page.closing);
  if (closed) page.tabs.delete(tab);
  else page.tabs.add(tab);
  page.silenceCheck ??= setInterval(() => endIfSilent(page), SILENCE_CHECK_MILLISECONDS);
  // A reload reports its tab as closed too, then as open again.
  if (page.tabs.size === 0) page.closing = setTimeout(() => settle(page, { closed: true }), RELOAD_MILLISECONDS);
}

// Counts checks instead of comparing times, so a computer waking from sleep does not look like ten silent minutes.
function endIfSilent(page) {
  page.silentChecks += 1;
  if (page.silentChecks >= MAX_SILENT_CHECKS) settle(page, { closed: true });
}

function settle(page, outcome) {
  clearTimeout(page.closing);
  clearInterval(page.silenceCheck);
  page.isSettled = true;
  page.status = outcome.closed ? CLOSED_STATUS : ANSWERED_STATUS;
  page.resolve(outcome);
}

// Serves pages on this computer only. Any website open in the browser can also send requests to a local
// port, so each page's address is a random id it can't know, and the Host check stops a domain that has
// been pointed at this computer from reading one.
export class PageServer {
  #pages = new Map();
  #origin;

  async publish(html) {
    await this.#start();
    const id = randomBytes(16).toString('hex');
    const page = { html, status: 200, silentChecks: 0, tabs: new Set() };
    page.answers = new Promise((resolve) => (page.resolve = resolve));
    this.#pages.set(id, page);
    return { id, url: `${this.#origin}/${id}` };
  }

  // What the person sent, `{ closed: true }` if they closed the page, or undefined for an unknown page.
  answersFor(id) {
    return this.#pages.get(id)?.answers;
  }

  urlOf(id) {
    return `${this.#origin}/${id}`;
  }

  #start() {
    this.starting ??= new Promise((resolve, reject) => {
      const server = createServer((request, response) => this.#handle(request, response));
      server.on('error', reject);
      server.unref(); // the connection to the agent decides how long this process lives
      server.listen(0, '127.0.0.1', () => {
        this.#origin = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
    return this.starting;
  }

  async #handle(request, response) {
    const reply = (status, type = 'text/plain', body = '') => response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
    if (`http://${request.headers.host}` !== this.#origin) return reply(403);

    const [, first, second] = request.url.split('/');
    if (first === 'web' && WEB_FILES.includes(second)) return reply(200, TYPES[extname(second)], readFileSync(webFolder + second));

    const page = this.#pages.get(first);
    if (!page) return reply(404);
    page.silentChecks = 0;
    if (request.method !== 'POST') return reply(page.status, 'text/html; charset=utf-8', page.html);
    if (page.isSettled) return reply(409);

    try {
      const sent = await readJson(request);
      if (page.isSettled) return reply(409); // another tab answered while this one was sending
      if (sent.closed === undefined) settle(page, sent);
      else trackTab(page, sent);
      reply(204);
    } catch {
      reply(400);
    }
  }
}
