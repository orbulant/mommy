---
name: fingerprint
description: Build or question the person's decision fingerprint - what they usually worry about, which trade-offs they accept and when they push back - from the choices and chats kept in MemPalace. Use when they ask for their fingerprint, manifest, constitution or decision style, ask what they usually choose, or ask why their fingerprint says something.
argument-hint: "[a question about your fingerprint]"
---

# Fingerprint

mommy saves every answered page in MemPalace. This skill adds the person's chats, and turns both into a description of how they decide.

Call `read_choices` first. If it says that MemPalace is not installed:

1. Say that nothing has been saved so far, and offer to run the install command from its message. Say that it takes about 350 MB, plus a language model of about 80 MB on first use.
2. Run it only after they say yes in chat. If `uv` is missing, point them to https://docs.astral.sh/uv/ and stop.

If the shell can't find `mempalace`, use `~/.local/bin/mempalace` in the commands below: `uv` installs it there, and that folder is not always on the PATH.

## Build it

1. **Import their chats.** Run this in the shell. The first time takes minutes, so allow ten or run it in the background, and wait for it to finish. Later runs only add what is new.

   ```bash
   find "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects" -maxdepth 2 -name '*.jsonl' -exec mempalace sweep {} \;
   ```

   Keep `-maxdepth 2`. It leaves out the transcripts of helper agents, which would make MemPalace skip messages the person wrote. Skip this step when there are no Claude Code chats.
2. **Read every choice.** Call `read_choices`, and repeat with `next_offset` until it is missing.
3. **Find the pushback in their chats.** Run `mempalace search "<query>" --results 20` with several queries in the words a person would use, such as "that is too complicated", "I don't want", "why do we need", "no, instead". Then search for each concern you found, and for its opposite. Only text after `USER:` can be theirs, and not when it starts with `[tool_result`, sits in a tag such as `<system-reminder>`, or was pasted.
4. **Write the draft.**
   - Cover what they worry about, which trade-offs they accept, when they overrule the recommendation, and how they push back.
   - Back each claim with the ids of its choices or a short quote with its session file, and say how many there are. List what contradicts it.
   - Call a claim tentative when fewer than three separate decisions support it. With fewer than about 30 decisions in total, say at the top that this is an early sketch.
   - What they said counts for more than what they picked. Never guess a reason: write "reason not given".
   - Describe decisions, not the person's character, health or private life. Leave out secrets, client names and customer data.
   - When there is an earlier fingerprint, say what changed since then.
5. **Let them correct it.** Show the draft with `ask_on_page`: the claims and their evidence in `explained`, and a question for each claim you are unsure of.
6. **Save it.** Call `save_fingerprint` with the corrected text. Put what they usually worry about in `concerns`: agents see that part before they write a page. If they close the page without answering, don't save.

## Answer a question about it

For "why does it say that?", call `read_choices` and give the choices the fingerprint cites. Then search their chats for the story around them. Say when the reason was never recorded.
