---
name: mommy
description: Explain something or ask the person to choose, on an interactive page in their browser instead of a wall of text in chat. Always use it to explain anything that takes more than a few sentences - how or why something works, a walkthrough, a diff, commit or pull request, a bug's cause, the results of a review, audit or research - even when they don't mention a page. Also use before asking someone to pick between options that are easier to see than to read (screens, flows, data models, architecture), when several decisions are needed at once, before writing code for a visual change, after finishing a non-trivial change, and whenever they ask to see, compare, visualise or be walked through something. Also use to change how simply mommy explains things (level 0 to 3).
argument-hint: "[0-3]"
---

# Mommy

Call the `ask_on_page` tool. It opens a page in the person's browser, waits, and returns their answers. If it returns `waiting`, call `wait_for_answers` with the `page_id`.

Every explanation goes on a page, unless the person or their project's instructions say otherwise. If you are about to explain something in chat with headings, a list or more than a few sentences, open a page instead.

Stay in chat only for an answer of a few sentences, a small finished change, or a single choice that reads fine in two lines. Also stay there when no page can be opened.

## Level

The `ask_on_page` description says who the reader is. Write the whole page for them: options, trade-offs, checks and trivia. Never add a remark about their level.

- Called with only a number from 0 to 3, or asked to explain more simply or more technically from now on: call `set_level`, confirm in one line, and stop.
- If a page returns `rewrite`, the person changed the level there. Write the same page again for the new reader.

## Choosing

- One topic per page. Ask everything you need about it together, and leave other topics for later.
- Ask only what changes what you do next. Decide the rest yourself and say so.
- Each question stands on its own: name the screen, file, function or table it is about.
- Give every realistic option you can find, ranked best first. There is no limit. Include the smallest change, reusing what exists, a library, and doing nothing, when they apply. Never pad the list with options nobody would pick.
- Mark the first option `recommended`. Its summary says why it wins, and each other summary says why it ranks below the one before.
- Say what each option costs to build, and to undo when that is hard, such as a database migration.
- For anything visual, give every option a working `html` preview that copies the real screen's colours, spacing and labels. Do this before writing the code.
- Show `before` and `after` whenever something already exists.

## Explaining

For how or why something works, or what you found: put the answer in `title` and `intro`, the steps or parts in `explained`, how they connect in `diagram`, and what you did or did not verify in `checks`. Leave out any section that does not fit.

For finished work, send `before`, `after`, `changed`, `unchanged`, `checks` and `trivia`, with no `questions`. The person can send a note back. Say what each change does for people, and be honest about what you did not check.

## Trivia

People forget what they don't write every week. Pick two to four things this work touches, at every level.

- **Good picks:** framework options (`inverse_of`, `useSyncExternalStore`), library settings, odd CSS, legacy code and why it is still there. Skip what this reader uses every day.
- Use real code from the work, say where each word comes from, and say what would happen without it.
- Check facts in the installed version's source or docs, not from memory.

## Around the page

- In chat, say in one sentence what the page is for. Don't repeat its content.
- Afterwards, say what you understood in one line and carry on.
- If the person answers in chat instead, use that answer. If they skip a question or close the page (`closed`), don't ask it again: carry on without it, or say in one line what is blocked.
- A click on the page is a choice, not permission. Before anything destructive, public or paid that they have not asked for in chat, ask in chat.
- Never put passwords, keys or customer data on a page.
- Write in a normal, friendly, professional voice. The name is the only joke.
