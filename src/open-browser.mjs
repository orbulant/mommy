import { execFile, spawn } from 'node:child_process';

const OPENERS = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] };
const NAME_COMMANDS = {
  darwin: ['osascript', '-l', 'JavaScript', '-e', "ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('http://127.0.0.1')).lastPathComponent.js"],
  linux: ['xdg-settings', 'get', 'default-web-browser'],
};

function defaultBrowserName() {
  const [command, ...args] = NAME_COMMANDS[process.platform] ?? [];
  if (!command) return 'your default browser';

  return new Promise((resolve) => {
    execFile(command, args, { timeout: 2000 }, (error, output) => resolve((!error && output.trim().replace(/\.(app|desktop)$/, '')) || 'your default browser'));
  });
}

function open(url) {
  const [command, ...args] = OPENERS[process.platform] ?? ['xdg-open'];
  return new Promise((resolve) => {
    spawn(command, [...args, url], { stdio: 'ignore' })
      .on('error', () => resolve(false))
      .on('exit', (code) => resolve(code === 0));
  });
}

// The name of the browser the page was opened in, or undefined if it wasn't opened. It can't be on a remote
// machine, or when MOMMY_OPEN is 0.
export async function openBrowser(url) {
  if (process.env.MOMMY_OPEN === '0' || process.env.SSH_CONNECTION) return undefined;

  const [wasOpened, name] = await Promise.all([open(url), defaultBrowserName()]);
  return wasOpened ? name : undefined;
}
