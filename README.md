# Claude Missing Parts

Mods for [Claude Code](https://code.claude.com/docs/en/plugins/mods/overview): what was missing once
one person runs many coding agents. Each mod is a plugin in this repository's marketplace.

| Mod | What it does |
|---|---|
| [Annotate](annotate) | Review Claude's replies like a pull request: select text, comment, send every comment as one message |
| [Asks & Decisions](asks) | Claude asks you with answers ready and logs the calls it made without you; answer any session's question from one pane |

![Annotate](annotate/preview.png)

![Asks & Decisions](asks/preview.png)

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
