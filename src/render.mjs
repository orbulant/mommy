import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

import { INSTALL_COMMAND } from './history.mjs';
import { LEVELS } from './level.mjs';

const IMAGE_TYPES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp', '.svg': 'svg+xml' };
const CHECK_LABELS = { checked: 'Checked', not_checked: 'Not checked', know_this: 'Know this' };

const escape = (text) => String(text).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
// Plain text, except that `backticks` become code.
const prose = (text) => escape(text).replace(/&#96;|`([^`]+)`/g, (match, code) => (code ? `<code>${code}</code>` : match));
const when = (value, render) => (value === undefined || value.length === 0 ? '' : render(value));
const each = (items, render) => items.map(render).join('');

function imageSource(path) {
  const type = IMAGE_TYPES[extname(path).toLowerCase()];
  if (!type) throw new Error(`Not an image file: ${path}`);
  return `data:image/${type};base64,${readFileSync(path).toString('base64')}`;
}

// Mock-ups run in a sandbox: their styles can't leak into the page and their scripts can't answer for the person.
const MOCK_SETUP = `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:15px/1.5 system-ui,sans-serif}</style>
<script>{const tellHeight=()=>parent.postMessage({mockHeight:document.documentElement.offsetHeight},'*');new ResizeObserver(tellHeight).observe(document.documentElement);addEventListener('message',tellHeight)}</script>`;

const previewRenderers = {
  html: ({ content, caption }) => `<iframe sandbox="allow-scripts" title="${escape(caption ?? 'Mock-up')}" srcdoc="${escape(MOCK_SETUP + content)}"></iframe>`,
  image: ({ content, caption }) => `<img src="${imageSource(content)}" alt="${escape(caption ?? '')}">`,
  diagram: ({ content }) => `<pre class="mermaid">${escape(content)}</pre>`,
  code: ({ content, language }) => codeBlock(content, language),
};

const codeBlock = (code, language) => `<pre><code class="language-${escape(language ?? 'plaintext')}">${escape(code)}</code></pre>`;
const where = (place) => when(place, (text) => `<p class="where">${escape(text)}</p>`);
const renderPreview = (preview) => `${previewRenderers[preview.type](preview)}${when(preview.caption, (text) => `<p class="caption">${prose(text)}</p>`)}`;

const renderPoints = (points) =>
  `<dl class="rows">${each(points, (point) => `<div><dt>${prose(point.title)}</dt><dd><p>${prose(point.detail)}</p>${where(point.where)}</dd></div>`)}</dl>`;

const renderOption = (question) => (option, index) => `
<div class="option${option.recommended ? ' is-recommended' : ''}">
  ${option.preview ? `<div class="preview">${renderPreview(option.preview)}</div>` : ''}
  <label><input type="${question.multiple ? 'checkbox' : 'radio'}" name="${escape(question.id)}" value="${escape(option.label)}">${index + 1}. ${escape(option.label)}</label>
  <p>${prose(option.summary)}</p>
  <ul>${each(option.pros ?? [], (text) => `<li class="pro">${prose(text)}</li>`)}${each(option.cons ?? [], (text) => `<li class="con">${prose(text)}</li>`)}</ul>
</div>`;

const renderOther = (question) => `
<div class="other">
  <input type="${question.multiple ? 'checkbox' : 'radio'}" name="${escape(question.id)}" value="" aria-label="Something else">
  <input type="text" data-other placeholder="Something else" aria-label="Describe something else">
</div>`;

// Shown once they pick something else than the recommendation: that is when the reason says most about them.
const renderReason = (question) =>
  question.options.some(({ recommended }) => recommended)
    ? `<label class="reason" hidden>What decided it? <input type="text" data-reason="${escape(question.id)}" placeholder="Optional"></label>`
    : '';

const renderQuestion = (question, index, questions) => `
<fieldset>
  <legend>${questions.length > 1 ? `${index + 1}. ` : ''}${prose(question.question)}</legend>
  ${when(question.help, (text) => `<p class="help">${prose(text)}</p>`)}
  ${question.options ? `<div class="options">${each(question.options, renderOption(question))}</div>${renderOther(question)}${renderReason(question)}` : `<textarea name="${escape(question.id)}" rows="3" aria-label="${escape(question.question)}"></textarea>`}
</fieldset>`;

const renderTrivia = (trivia, index) => `
<details${index === 0 ? ' open' : ''}>
  <summary>${prose(trivia.title)}</summary>
  ${when(trivia.explanation, (text) => `<p>${prose(text)}</p>`)}
  ${when(trivia.code, (code) => codeBlock(code, trivia.language))}
  ${where(trivia.where)}
  ${when(trivia.terms, (terms) => `<dl class="terms">${each(terms, (term) => `<div><dt><code>${escape(term.term)}</code>${when(term.from, (from) => `<span>from ${escape(from)}</span>`)}</dt><dd>${prose(term.meaning)}</dd></div>`)}</dl>`)}
</details>`;

const figure = (label, preview) => `<figure><h3>${label}</h3>${renderPreview(preview)}</figure>`;

// One order for every page, so people always know where to look.
const sections = (page) =>
  [
    ['before-after', 'Before and after', page.before && page.after && `<div class="compare">${figure('Before', page.before)}${figure('After', page.after)}</div>`],
    ['choices', page.questions?.length === 1 ? 'Your choice' : 'Your choices', when(page.questions, (questions) => questions.map(renderQuestion).join(''))],
    ['explained', 'Step by step', when(page.explained, renderPoints)],
    ['changed', 'What changes', when(page.changed, renderPoints)],
    ['unchanged', 'What stays the same', when(page.unchanged, renderPoints)],
    ['how', 'How it works', when(page.diagram, (content) => previewRenderers.diagram({ content }))],
    ['checks', 'Checks and risks', when(page.checks, (checks) => `<ul class="checks">${each(checks, (check) => `<li class="${check.status}"><b>${CHECK_LABELS[check.status]}</b><span>${prose(check.detail)}</span></li>`)}</ul>`)],
    ['trivia', 'Good to know', page.trivia.map(renderTrivia).join('')],
  ].filter(([, , html]) => html);

const renderLevelPicker = (current) => `
<div class="level">
  <label>Explained for <select>${each(LEVELS, ({ name }, level) => `<option value="${level}"${level === current ? ' selected' : ''}>${level} · ${name}</option>`)}</select></label>
  <button type="button" hidden>Rewrite this page</button>
</div>`;

const HISTORY_NOTES = {
  on: '<p class="caption">Your answers are saved in MemPalace, on this computer.</p>',
  missing: `<p class="caption"><b class="warning">Your choices are not being saved.</b> To save them on this computer, install <a href="https://docs.astral.sh/uv/" target="_blank" rel="noreferrer">uv</a> if you don't have it, then run <code>${INSTALL_COMMAND}</code> in a terminal (about 350 MB). To hide this, set <code>MOMMY_HISTORY=0</code>.</p>`,
  off: '',
};

export function renderPage(page, level, history) {
  const parts = sections(page);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(page.title)}</title>
<link rel="icon" href="/web/icon.svg">
<link rel="stylesheet" href="/web/page.css">
</head>
<body>
<nav><img src="/web/icon.svg" alt="">${each(parts, ([id, title]) => `<a href="#${id}">${title}</a>`)}${renderLevelPicker(level)}</nav>
<form>
<main>
<header><h1>${prose(page.title)}</h1>${when(page.intro, (text) => `<p>${prose(text)}</p>`)}</header>
${each(parts, ([id, title, html]) => `<section id="${id}"><h2>${title}</h2>${html}</section>`)}
<section id="notes"><h2><label for="notes-field">Anything to add?</label></h2><textarea id="notes-field" name="notes" rows="3" placeholder="Questions, changes, or a different idea"></textarea>${HISTORY_NOTES[history]}</section>
</main>
<footer><p role="status"></p><button>${page.questions?.length ? 'Confirm' : 'Done'}</button></footer>
</form>
<script src="/web/highlight.min.js"></script>
<script src="/web/mermaid.min.js"></script>
<script src="/web/page.js"></script>
</body>
</html>
`;
}
