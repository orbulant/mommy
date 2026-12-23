import { spawn } from 'node:child_process';

const OPENERS = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] };

// Whether the page was opened. It can't be on a remote machine, or when MOMMY_OPEN is 0.
export function openBrowser(url) {
  if (process.env.MOMMY_OPEN === '0' || process.env.SSH_CONNECTION) return false;

  const [command, ...args] = OPENERS[process.platform] ?? ['xdg-open'];
  return new Promise((resolve) => {
    spawn(command, [...args, url], { stdio: 'ignore' })
      .on('error', () => resolve(false))
      .on('exit', (code) => resolve(code === 0));
  });
}
