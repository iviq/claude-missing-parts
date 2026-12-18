# Asks & Decisions

When Claude works on its own for a while, two things get lost in the scroll: the questions it needs
you to answer, and the choices it made without asking. This mod gives both a place of their own: an
**Asks** tab for what waits on you, a **Decisions** tab for what was decided for you. One pane shows
them for every Claude session on this machine, so you can run several agents and still see, in one
place, what each one needs from you.

![Asks & Decisions demo](demo.gif)

## Asks: what waits on you

An ask is anything Claude cannot finish without you:

- **a question** only you can answer: private or shared, which provider, ship behind a flag or not;
- **a request**: access to a bucket, an API key, a review;
- **a command** you have to run yourself: an interactive login, a `!` command, a deploy.

Claude files it with its `ask` tool, with what it needs, why, what it already checked and, when there
are clear options, the answers it would accept, its recommendation first. Then it keeps working on
whatever does not depend on the answer, instead of stopping and waiting for you to scroll back.

What you can do with an ask:

| Button | What happens |
|---|---|
| **A ready answer** | One click on one of Claude's proposals. The answer goes back to the session that asked, as a message, and the ask closes. |
| **Your answer** | Type anything in the card's field and press Enter. |
| **explain in chat** | The asking session explains it in its own chat: the context, its recommendation, what happens if you say no. The ask stays open. |
| **already done** | You did it yourself; the session carries on. |
| **we don't need this** | The session drops it and whatever depended on it. |
| **chat about this** | The ask goes into your own prompt box as a quote, to talk it over in the session you are in. |
| **dismiss** | Hide it without telling the session anything. |

Claude checks the open asks before filing (`list_asks`), so two sessions do not ask you the same thing
twice. If you answer in the chat instead, Claude closes the ask itself (`close_ask`).

## Decisions: what was decided for you

A decision is a call Claude made on its own where you could reasonably have chosen otherwise: picking
one approach among real alternatives, narrowing or postponing part of the task, answering an open
question in your request itself, or doing something hard to undo within what it was allowed. Routine
steps are not logged, so the tab stays short: usually zero to three per task.

Claude logs each one with its `decide` tool: what it decided, why, the option it rejected, what it
touched, and how to roll it back. You read them when you have a minute, not in the middle of the
transcript.

What you can do with a decision:

| Button | What happens |
|---|---|
| **explain in chat** | The session that made it explains why, without changing anything yet. |
| **reject** | The session gets a rollback request with its own rollback note, undoes the change and says what it undid. |
| **chat about this** | The decision goes into your prompt box as a quote. |
| **dismiss** | Hide it once you have read it. |

## The pane

- `/asks` opens it on Asks, `/decisions` on Decisions; so do the **Asks** and **Decisions** buttons
  above the prompt, shown while any are open.
- Each ask and decision is a card: its head shows who filed it and when, a click opens it.
  **expand all** / **collapse all** and **dismiss all** act on the whole tab.
- Marks: `●` open ask, `◐` explanation asked, `✓` answered, `◆` decision, `↺` rollback asked.
- A toast tells you when another session files an ask.

## Install

```
/plugin install asks --marketplace iviq/claude-missing-parts
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin marketplace add iviq/claude-missing-parts
claude plugin install asks@claude-missing-parts
```

## Tips

- Install it in user scope, so every session can ask and answer.
- Use a Claude Code theme that matches your terminal (`/theme`, Auto): the pane's buttons are drawn in
  the terminal's own text color.
- `1` and `2` switch tabs once the pane has the keys; Tab walks the buttons.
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
