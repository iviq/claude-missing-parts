# Asks & Decisions

Claude asks you with the answers ready, and logs the calls it made without you. One pane holds the open
questions of every Claude session on this machine: answer with a click, and the answer goes back to the
session that asked, even when you answer from another one.

![Asks](preview.png)

- **Asks without stopping.** Claude files a question, a request or a command for you to run with its
  `ask` tool, and keeps working on what does not depend on it. Ready answers become buttons.
- **Answer from anywhere.** `/asks` in any session shows every open ask, with the session that filed
  it. A click or a typed answer reaches the asking session as a message.
- **Quick answers.** **explain in chat** has the asking session explain in its own chat and keeps the
  ask open; **already done** and **we don't need this** close it; **chat about this** puts the ask
  into your prompt box as a quote, to talk it over in the session you are in.
- **Decisions you can undo.** Claude logs a choice you might have made differently with its `decide`
  tool: what, why, the option it rejected, what it touched, how to roll it back. **explain in chat**
  asks the session why; **reject** sends it a rollback request; **chat about this** and **dismiss**
  work as on asks.
- **No duplicates.** Claude checks the open asks first (`list_asks`) and refers to one already filed.

![Decisions](decisions.png)

## Install

```
/plugin install asks --marketplace iviq/claude-missing-parts
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin marketplace add iviq/claude-missing-parts
claude plugin install asks@claude-missing-parts
```

Install it where all your sessions see it (user scope), so every session can ask and answer.

## Use

- `/asks` opens the pane on Asks, `/decisions` on Decisions; so do the **Asks** and **Decisions** buttons
  above the prompt, shown while any are open. `1` and `2` switch between them once the
  pane has the keys; Tab walks the buttons.
- Each ask and decision is a card: click its head to open it; **expand all** and **collapse all**
  beside the tabs open or close every card on the tab.
- **dismiss all**, beside the tabs, clears the tab you are on: every open ask, or every decision.
- A toast tells you when another session files an ask.
- Use a Claude Code theme that matches your terminal (`/theme`, Auto): the pane's buttons are drawn in
  the terminal's own text color.
- Claude reaches for the tools by itself. To nudge it, say "ask me with the ask tool" or "log that
  with decide".

## How it works

The records live in the mod's own store on this machine, shared by every session that loads it. Each
session checks it every 2 seconds and picks up the answers to its own asks, so nothing travels between
sessions but the store. An answer to a session that has ended waits until that session is resumed.
Answers and undo requests arrive as a prompt from the plugin, each line of your text quoted, so nothing
you type runs as a slash command.

It reads the tail of the session's transcript for the session's name (`/rename` or `--name`), makes no
network requests, and keeps the newest 150 closed asks and decisions.
`claude plugin validate <folder>` lists every call.

## Needs

Claude Code v2.1.326 or later, with mods on (the default).

## Develop

```
claude --plugin-dir ./asks     # loads it for one session, reloads on save
claude plugin test ./asks      # hooks/asks.test.tsx
```
