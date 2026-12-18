# Claude Missing Parts

Mods for [Claude Code](https://code.claude.com/docs/en/plugins/mods/overview): what was missing once
one person runs many coding agents. Each mod is a plugin in this repository's marketplace.

## Annotate

Answer a long reply point by point without copying it into the prompt. Select the exact words with the
mouse, comment on them, mark them **looks good** or **remove**, collect as many as you need, and send
them as one message: Claude gets each quote with its line and your comment under it. For a quick answer
to one sentence, **To prompt** drops the selection into your prompt box as a quote.
[More](annotate)

![Annotate](annotate/demo.gif)

## Asks & Decisions

Two things get lost when Claude works on its own: what it needs from you, and what it decided without
you. **Asks** are its questions, requests and commands for you to run, filed with the answers it would
accept; one click sends your answer back to the session that asked, while it keeps working on the rest.
**Decisions** are the calls it made where you could have chosen otherwise, each with why, the rejected
option and how to undo it; ask it to explain one, or reject it and it rolls the change back. One pane
holds both for every Claude session on the machine. [More](asks)

![Asks & Decisions](asks/demo.gif)

## Install

```
/plugin install annotate --marketplace iviq/claude-missing-parts
/plugin install asks --marketplace iviq/claude-missing-parts
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin marketplace add iviq/claude-missing-parts
claude plugin install annotate@claude-missing-parts
claude plugin install asks@claude-missing-parts
```

Each mod's README says what it needs and what it reads.

## Also

[herdr-missing-parts](https://github.com/iviq/herdr-missing-parts): the same ideas as mods and layouts
for the Herdr terminal (feature-grouped sidebar, Asks & Decisions panels, Annotate, restore after reboot).

## License

[MIT](LICENSE)
