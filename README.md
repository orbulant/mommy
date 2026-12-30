<p align="center">
  <img src="assets/banner.png" alt="mommy: your coding agent explains the options, you click the one you want" width="100%">
</p>

<p align="center">
  <a href="https://github.com/orbulant/mommy/actions/workflows/ci.yml"><img src="https://github.com/orbulant/mommy/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/orbulant/mommy?color=5b35e8" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2020-17784a?logo=nodedotjs&logoColor=white" alt="Node.js 20 or newer">
  <img src="https://img.shields.io/badge/MCP-server-1b1a26" alt="MCP server">
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757" alt="Claude Code plugin">
</p>

Coding agents ask you to choose from a wall of text. **mommy** gives them a better way to ask: a page in your browser with mock-ups you can try, honest trade-offs, a recommendation, and a short lesson on the parts you may have forgotten. Click **Confirm** and the agent carries on with your answer. Close the page instead, and it carries on in chat.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/page-dark.png">
  <img src="assets/page-light.png" alt="A page asking which sign-in to build, with two working mock-ups, their pros and cons, and a Confirm button">
</picture>

## Install

You need [Node.js](https://nodejs.org) 20 or newer and [git](https://git-scm.com). The installer checks both, then adds mommy to every agent it finds: Claude Code, Codex, Gemini CLI and GitHub Copilot CLI.

To remember your choices, mommy uses [MemPalace](https://github.com/MemPalace/mempalace). The installer adds it when you have [uv](https://docs.astral.sh/uv/). It takes about 350 MB, plus a language model of about 80 MB. Without it, mommy works the same but remembers nothing.

```bash
curl -fsSL https://raw.githubusercontent.com/orbulant/mommy/main/install.sh | bash
```

Restart your agent and ask: *"Use mommy to help me choose how people sign in."*

<details>
<summary>Install in Claude Code by hand</summary>

```
/plugin marketplace add orbulant/mommy
/plugin install mommy@mommy
```

To remember your choices, also run `uv tool install mempalace`. Until you do, each page reminds you that nothing is being saved.

</details>

<details>
<summary>Install in any other MCP client</summary>

```bash
git clone https://github.com/orbulant/mommy.git ~/.mommy
```

Then add this to the client's MCP settings, with your own full path:

```json
{ "mcpServers": { "mommy": { "command": "node", "args": ["/full/path/to/.mommy/dist/server.mjs"] } } }
```

</details>

<details>
<summary>Uninstall</summary>

Run the lines for the agents you use, then delete the shared copy:

```bash
claude plugin uninstall mommy@mommy
codex mcp remove mommy
gemini mcp remove -s user mommy
copilot mcp remove mommy
rm -rf ~/.mommy ~/.config/mommy
```

Your history stays in MemPalace. If you use MemPalace for nothing else, `uv tool uninstall mempalace` and deleting its data folder, `~/.config/mempalace`, removes it all.

</details>

## Pick your level

mommy explains things for the person reading. Every level gets the same pages and the same trivia: nobody remembers every keyword.

| Level | For | How it explains |
| --- | --- | --- |
| **0 · Beginner** | People who don't write code | No jargon. Asks about results, and decides the technical parts for you |
| **1 · Learner** | People new to coding or to this framework | Real terms, each explained the first time |
| **2 · Developer** (default) | People who code for a living | Everyday terms are fine. Explains what belongs to a framework, library or codebase |
| **3 · Senior** | People with long experience | Any term. Straight to trade-offs and edge cases, with reminders for the rarely used parts |

Change it at the top of any page, and the agent rewrites that page for you. Or run `/mommy:mommy 0` in Claude Code, or tell any agent *"set mommy to level 0"*. The level is saved for all your agents.

## Your fingerprint

mommy keeps the choices you make: what was offered, what was recommended, what you picked, and why if you say so. Once there are enough of them, run `/mommy:fingerprint` in Claude Code, or tell any agent *"build my mommy fingerprint"*.

- It reads your choices, and in Claude Code your chats too, and describes what you usually worry about, which trade-offs you accept and when you push back. Every claim names the choices behind it.
- You correct the draft on a page before it is saved. Every version is kept.
- Agents then point out when an option conflicts with your usual concerns. They still recommend on merit, so they don't only tell you what you already like.
- Ask *"why does my fingerprint say I avoid dependencies?"* to get the decisions and chats behind it.

Expect an early sketch until you have made about 30 choices.

## What is on a page

Every page uses the same order, so you always know where to look. The agent leaves out what it does not need.

| Section | What it tells you |
| --- | --- |
| **Before and after** | How it is today, and how it will be |
| **Your choices** | Every realistic option, ranked best first, with previews, pros, cons and a recommendation. You can always type something else |
| **Step by step** | How something works, one part at a time |
| **What changes** and **what stays the same** | The effect on people, and what you need not worry about |
| **How it works** | A diagram |
| **Checks and risks** | What was tested, and what was not |
| **Good to know** | Why the code is written that way, and which library each unfamiliar word comes from |

## How it works

```mermaid
sequenceDiagram
  participant A as Coding agent
  participant M as mommy
  participant Y as You
  A->>M: ask_on_page (options, previews, trivia)
  M->>Y: Opens a page in your browser
  Y->>M: Pick, add a note, Confirm
  M->>A: { "answers": { "method": "Email link" }, "notes": "" }
```

The agent sends plain data and mommy draws the page, so any agent that speaks [MCP](https://modelcontextprotocol.io) can use it. There are five tools:

- **`ask_on_page`** opens a page and waits for your answers. While it waits, it reports the browser it opened and the page's link.
- **`wait_for_answers`** keeps waiting, for agents that limit how long a tool may run.
- **`set_level`** changes how pages are written for you.
- **`read_choices`** and **`save_fingerprint`** read your history and save your fingerprint.

## Private by default

- Pages are served from your own computer, at a random address that other websites cannot guess.
- mommy has no account, no tracking and no cloud. Diagrams and code colours work offline.
- Mock-ups run in a sandbox, so they cannot press Confirm for you.
- Pages disappear when the agent's session ends. If MemPalace is installed, your answers, notes and the text of the options are saved in it, on your computer. Set `MOMMY_HISTORY=0` to save nothing.
- `/mommy:fingerprint` also copies your Claude Code chats into MemPalace, word for word, including any secrets or client code in them. They stay there after Claude Code deletes its own copy. Expect more disk space than the chats themselves take.

## Settings

Your level is kept in `~/.config/mommy/level`. Set the rest as environment variables for the MCP server.

| Variable | Default | Use |
| --- | --- | --- |
| `MOMMY_OPEN` | `1` | Set to `0` to get a link instead of opening the browser |
| `MOMMY_HISTORY` | `1` | Set to `0` to stop saving your choices, and to hide the reminder to install MemPalace |
| `MOMMY_WAIT_SECONDS` | `50` (one day in Claude Code) | How long one tool call waits before it reports "still waiting" |

You can open the link in another browser on the same computer. The first answer counts: other tabs lock, and close if the browser allows it. Closing a tab only counts as closing the page when no other tab has it open. If the browser crashes, the agent stops waiting after about ten minutes.

On a remote machine over SSH, the agent gives you the link. Forward its port to open it.

## Contributing

```bash
npm install
npm run demo   # opens the page in the screenshot
npm test       # builds, then drives the server like an agent does
```

Commit `dist/` with your change: people install mommy straight from this repository.

## Licence

[MIT](LICENSE). mommy includes [Mermaid](https://mermaid.js.org) and [highlight.js](https://highlightjs.org), with their licences in [`web/`](web), and the packages listed in [`dist/LICENSES.txt`](dist/LICENSES.txt).
