# Annotate

Claude's replies are often long: a plan, a review, a design. Answering one point usually means copying
a sentence into the prompt, then another, and explaining which part you mean. Annotate lets you review a
reply the way you review a pull request: point at the exact words, say what you think, and send all of
it at once.

![Annotate demo](demo.gif)

## What it is for

- **Reviewing a plan** before Claude starts: "use our brand color here", "this step looks good", "drop
  this part".
- **Correcting a detail** in a long answer without rewriting the whole request.
- **Answering one sentence** quickly: select it, press **To prompt**, type, send.

## What you can do

Select text in a reply with the mouse. A line appears above the prompt with the quote:

| Button | What happens |
|---|---|
| **Annotate** | Opens the pane with the quote. Type a comment and press Enter, or pick **Looks good** or **Remove it**. Keep selecting: with the pane open, every new selection becomes the next quote. |
| **To prompt** | Puts the selection into your prompt box as a quote, ready to type under and send. No pane. |
| **×** | Hides the line; it comes back with your next selection. |

In the pane, every annotation is listed with its mark (`✎` comment, `✓` looks good, `✗` remove), the
quote and where it is. Add an optional general comment and press **Send N to Claude**: Claude gets one
message with every quote, its line in the reply (or `file:line` for a quote from a Read, Write or Edit
row), and your comment under it.

- Annotations stay for the whole session, through a reload of the mod, until you send them; the status
  line shows how many wait.
- Each comment is quoted line by line, so nothing you type runs as a slash command.
- In the desktop app, right-click a selection and pick **Annotate selection**.

## Install

```
/plugin install annotate --marketplace iviq/claude-missing-parts
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin marketplace add iviq/claude-missing-parts
claude plugin install annotate@claude-missing-parts
```

## Needs

- Claude Code v2.1.326 or later, with mods on (the default).
- In a terminal: [fullscreen rendering](https://code.claude.com/docs/en/fullscreen), since Claude Code
  sees a mouse selection only there. The pane docks beside the transcript from 110 columns, and sits
  above the prompt in a narrower window.

## What it does with your session

It reads the session's messages (to find a quote's line), reads the file a quoted Read, Write or Edit
row names, checks the mouse selection every 0.7 s while the session runs, and submits one prompt when
you press Send. It makes no network requests. Check it yourself:
`claude plugin validate <folder>` lists every call.

## Develop

```
claude --plugin-dir ./annotate     # loads it for one session, reloads on save
claude plugin test ./annotate      # hooks/annotate.test.tsx
```
