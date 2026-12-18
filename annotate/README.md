# Annotate

Review what Claude wrote the way you review a pull request. Select text in a reply with the mouse,
comment on it, mark it "looks good" or ask to remove it, collect several, and **Send** them to Claude
as one message, each quote with its line. No more copying text into the prompt to answer it.

![Annotate demo](demo.gif)

- **Select, then comment.** Selected text shows above the prompt with an **Annotate** button. With the
  pane open, every new selection lands in it as the next quote.
- **Knows where the quote is.** A quote from a reply gets its line in that reply; a quote from a
  Read, Write or Edit row gets `file:line`.
- **One message.** Send gives Claude every annotation and an optional general comment, each comment
  quoted line by line, so nothing in it runs as a command.
- **Kept until sent.** Annotations stay for the whole session, through a reload of the mod; the status
  line shows how many wait to be sent.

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

## Use

1. Select text in one of Claude's replies with the mouse.
2. Press **Annotate** above the prompt (or run `/annotate`). The pane opens with the quote. For a
   one-off reply press **To prompt** instead: the selection goes into your prompt box as a quote, ready
   to type under and send. **×** hides the
   line when you change your mind; it comes back with the next selection.
3. Type a comment and press Enter, or pick **Looks good** / **Remove it**.
4. Select the next piece; it lands in the pane as the next quote.
5. Press **Send N to Claude**.

In the desktop app, right-click a selection and pick **Annotate selection**.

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
