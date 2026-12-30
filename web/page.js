const form = document.querySelector('form');
const status = form.querySelector('footer [role="status"]');
const button = form.querySelector('footer button');
const levelPicker = document.querySelector('.level select');
const rewriteButton = document.querySelector('.level button');
const questions = [...form.querySelectorAll('fieldset')];
const mockUps = [...document.querySelectorAll('iframe')];
const tab = crypto.randomUUID();
const CHECK_MILLISECONDS = 2000;
let wasOpen = false;
let isOver = false;

const isAnswered = (question) => [...question.elements].some((field) => (/radio|checkbox/.test(field.type) ? field.checked && field.value : field.name && field.value.trim()));

function showProgress() {
  if (isOver) return;
  const answered = questions.filter(isAnswered).length;
  status.textContent = questions.length ? `${answered} of ${questions.length} answered` : '';
  button.disabled = answered < questions.length;
}

// Typing in "Something else" picks it and becomes its value.
function useOtherText(field) {
  const choice = field.previousElementSibling;
  choice.value = field.value.trim();
  choice.checked = Boolean(choice.value);
}

function showReason(question) {
  const reason = question.querySelector('.reason');
  if (reason) reason.hidden = ![...question.querySelectorAll(':checked')].some((choice) => choice.value && !choice.closest('.is-recommended'));
}

function collectReasons() {
  const fields = [...form.querySelectorAll('.reason:not([hidden]) input')].filter(({ value }) => value.trim());
  return fields.length ? { reasons: Object.fromEntries(fields.map(({ dataset, value }) => [dataset.reason, value.trim()])) } : {};
}

function collectAnswers() {
  const data = new FormData(form);
  const { notes } = Object.fromEntries(data);
  const names = [...new Set(data.keys())].filter((name) => name !== 'notes');
  const isList = (name) => form.querySelector(`input[type="checkbox"][name="${CSS.escape(name)}"]`);
  return { answers: Object.fromEntries(names.map((name) => [name, isList(name) ? data.getAll(name).filter(Boolean) : data.get(name)])), ...collectReasons(), notes };
}

function stop(message) {
  clearInterval(statusCheck);
  button.disabled = rewriteButton.disabled = levelPicker.disabled = true;
  status.textContent = message;
  isOver = true;
}

function finish(message) {
  stop(message);
  form.classList.add('is-sent');
  form.querySelector('main').inert = true;
}

// The first answer counts. Browsers only let a page close its own tab in some cases, so lock it as well.
async function checkStatus() {
  const response = await fetch(location.pathname, { method: 'HEAD' }).catch(() => undefined);
  if (response?.ok) wasOpen = true;
  if (isOver) return;
  // Leaves the page readable, so anything already typed can still be copied.
  if (response?.status === 423) return stop('Your agent stopped waiting for this page. Reply in chat instead.');
  if (response?.status !== 410) return;

  finish('This page was already answered. You can close this tab.');
  if (wasOpen) close(); // not when someone comes back to read an answered page
}
const statusCheck = setInterval(checkStatus, CHECK_MILLISECONDS);

async function send(content, confirmation) {
  clearInterval(statusCheck);
  button.disabled = rewriteButton.disabled = levelPicker.disabled = true;
  try {
    const response = await fetch(location.pathname, { method: 'POST', body: JSON.stringify(content) });
    if (!response.ok) throw new Error(response.status);
    finish(confirmation);
  } catch {
    status.textContent = 'Not sent: this page was already answered or closed, or has lost its connection. Reply to your agent directly.';
    button.disabled = false;
  }
}

function fitMockUp({ source, data }) {
  const frame = mockUps.find((iframe) => iframe.contentWindow === source);
  if (frame && Number.isFinite(data?.mockHeight)) frame.style.height = `${Math.min(data.mockHeight, 640)}px`;
}

addEventListener('message', fitMockUp);
const tellClosed = (closed) => navigator.sendBeacon(location.pathname, JSON.stringify({ tab, closed }));
addEventListener('pageshow', () => tellClosed(false));
addEventListener('pagehide', () => tellClosed(true));
mockUps.forEach((iframe) => iframe.contentWindow.postMessage('height?', '*')); // for those that loaded before this script
form.addEventListener('input', ({ target }) => {
  if (target.matches('[data-other]')) useOtherText(target);
  questions.forEach(showReason);
  showProgress();
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  send(collectAnswers(), 'Sent. You can go back to your agent.');
});
levelPicker.addEventListener('change', () => (rewriteButton.hidden = levelPicker.selectedOptions[0].defaultSelected));
rewriteButton.addEventListener('click', () => send({ level: Number(levelPicker.value) }, 'Your agent is rewriting this page. It will open in a new tab.'));
levelPicker.value = levelPicker.querySelector('[selected]').value; // a reload would keep an unsent choice
questions.forEach(showReason);
showProgress();
checkStatus();

document.querySelectorAll('pre code').forEach((block) => hljs.highlightElement(block));
mermaid.initialize({ startOnLoad: false, sequence: { wrap: true }, theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'neutral' });
// A wide diagram shrinks to fit, but only while its text stays readable. After that it scrolls.
const keepReadable = ({ style }) => (style.minWidth = `calc(${style.maxWidth} * 0.75)`);
mermaid.run({ suppressErrors: true }).then(() => document.querySelectorAll('.mermaid svg').forEach(keepReadable));
