import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_LEVEL = 2;

// `guide` is read by the agent before it writes a page.
export const LEVELS = [
  {
    name: 'Beginner',
    reader: 'Does not write code.',
    guide:
      'No jargon at all: say what a thing does for them, not what it is called. If a technical word is unavoidable, explain it on the spot with an everyday comparison. Ask only about outcomes they can see or feel (looks, cost, speed, effort). Decide purely technical matters yourself and tell them what you chose. Show code only when it is the subject, and explain every line. Use trivia for the ideas behind the work, such as what a database is.',
  },
  {
    name: 'Learner',
    reader: 'Is learning to code, or new to this language or framework.',
    guide:
      'Use the real technical words, but explain each one in a few words the first time. Keep code short and explain what each part does. Say why the recommended option is the usual choice. Use trivia for the building blocks this work relies on.',
  },
  {
    name: 'Developer',
    reader: 'Writes code for a living.',
    guide:
      'Use everyday programming terms without explaining them. Explain anything specific to a framework, a library or this codebase. Use trivia for options and settings that people look up rather than remember.',
  },
  {
    name: 'Senior',
    reader: 'Has long experience.',
    guide:
      'Any technical term is fine. Go straight to trade-offs, edge cases, failure modes and cost. Stay clear and short: senior does not mean complicated. Nobody remembers every keyword, so still use trivia for the rarely written parts (decorators, `inverse_of`, unusual library options): what it does, why it is needed here, and what breaks without it. Skip the basics, and never remark on what they should already know.',
  },
];

// One setting for the person, shared by every agent on this computer.
const folder = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'mommy');
const file = join(folder, 'level');

export function readLevel() {
  try {
    const level = Number(readFileSync(file, 'utf8').trim() || NaN);
    return LEVELS[level] ? level : DEFAULT_LEVEL;
  } catch {
    return DEFAULT_LEVEL;
  }
}

export function saveLevel(level) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, `${level}\n`);
}

export const describeLevel = (level) => `Level ${level}, ${LEVELS[level].name}. The reader: ${LEVELS[level].reader} ${LEVELS[level].guide}`;
