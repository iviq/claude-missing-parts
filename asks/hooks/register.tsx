import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { Ask, Book, Decision, Origin, Tab } from '../types'
import { ago, answerMessage, chatDecisionQuote, chatQuote, explainAskMessage, explainDecisionMessage, short, sessionName, trim, undoMessage } from './records'

const PANE = 'asks'
const POLL_MS = 2000

const asks = atom({ plugin: 'asks', key: 'asks' } as const, [], { shape: 'asks-1' })
const decisions = atom({ plugin: 'asks', key: 'decisions' } as const, [], { shape: 'decisions-1' })
const tab = atom({ plugin: 'asks', key: 'tab' } as const, 'asks')
const expanded = atom({ plugin: 'asks', key: 'expanded' } as const, [] as string[], { shape: 'expanded-1' })

const ASK_TOOL = `Ask the person (the human running you) a question, a request, or a command for them to run, without stopping your work.

Use it for anything that waits for the person: a choice only they can make, access or a secret, a command they must run themselves (an interactive login, a "!" command), an approval. It lands in their Asks pane, shared by all their Claude sessions on this machine; their answer comes back to you later as a message. Keep working on whatever does not depend on it.

- First look at open asks with list_asks: if the same question is open (yours or another session's), refer to its id instead of filing again.
- title: one line. details: short lines, one per line: what you need, why, what you already checked, where things are. Not one paragraph.
- proposals: ready answers when there are clear options (they become buttons). Put your recommendation first.
- When the person answers somewhere else (in this chat), call close_ask with their answer.`

const DECIDE_TOOL = `Log a decision you made yourself where the person could reasonably have chosen otherwise. They read it in the Decisions pane and can ask you to undo it.

Log it when it is: picking an approach among real alternatives; deviating from the request (narrowed, postponed, did it differently, accepted a limitation); your own answer to an open question in the request; something irreversible within what you were allowed to do.
Do not log routine steps, trivia, fixes of your own mistakes, anything the person already confirmed, or anything still waiting for their answer (that is ask). Unsure and reversible: log it. Irreversible: do not decide, ask instead. Usually 0-3 per task.`

let me = ''
let folder = ''
let started = 0
let seen: Set<string> | undefined

async function origin($: EngineInterface): Promise<Origin> {
  let tail = ''
  try {
    const { transcriptPath } = await $.session.info()
    if (transcriptPath) {
      const { size } = await $.fs.stat(transcriptPath)
      const offset = Math.max(0, size - 262144)
      tail = await $.fs.read(transcriptPath, { offset, length: size - offset })
    }
  } catch {}
  return { session: me, name: sessionName(tail, folder), folder }
}

// Store writes from several sessions race: write only over the version just read, else read again.
async function change<T>($: EngineInterface, key: string, fn: (book: Book<T>) => Book<T>): Promise<Book<T>> {
  for (let i = 0; i < 20; i++) {
    const held = await $.store.get(key, { isVersioned: true })
    const book = (held.value as Book<T> | undefined) ?? { next: 1, items: [] }
    const next = fn(book)
    const { isSet } = await $.store.set(key, next, { ifVersion: held.version })
    if (isSet) return next
  }
  throw new Error(`${key}: the store kept changing under this write`)
}

async function load<T>($: EngineInterface, key: string): Promise<T[]> {
  const book = (await $.store.get(key)) as Book<T> | undefined
  return book?.items ?? []
}

async function refresh($: EngineInterface) {
  const [a, d] = await Promise.all([load<Ask>($, 'asks'), load<Decision>($, 'decisions')])
  const [ra, rd] = await Promise.all([read($, asks), read($, decisions)])
  if (JSON.stringify(a) !== JSON.stringify(ra)) await update($, asks, () => a)
  if (JSON.stringify(d) !== JSON.stringify(rd)) await update($, decisions, () => d)
  return { a, d }
}

// Every session runs this: it picks up answers to its own asks and the undo requests for its own decisions.
async function poll($: EngineInterface) {
  const { a, d } = await refresh($)
  for (const ask of a.filter(x => x.session === me && x.status === 'answered')) {
    await change<Ask>($, 'asks', b => ({ ...b, items: b.items.map(x => (x.id === ask.id ? { ...x, status: 'closed' } : x)) }))
    void $.prompt.submit({ text: answerMessage(ask) })
  }
  for (const dec of d.filter(x => x.session === me && x.status === 'undo')) {
    await change<Decision>($, 'decisions', b => ({ ...b, items: b.items.map(x => (x.id === dec.id ? { ...x, status: 'undone' } : x)) }))
    void $.prompt.submit({ text: undoMessage(dec) })
  }
  for (const ask of a.filter(x => x.session === me && x.status === 'open' && x.reply === 'explain')) {
    await change<Ask>($, 'asks', b => ({ ...b, items: b.items.map(x => (x.id === ask.id ? { ...x, reply: undefined } : x)) }))
    void $.prompt.submit({ text: explainAskMessage(ask) })
  }
  for (const dec of d.filter(x => x.session === me && x.explain)) {
    await change<Decision>($, 'decisions', b => ({ ...b, items: b.items.map(x => (x.id === dec.id ? { ...x, explain: undefined } : x)) }))
    void $.prompt.submit({ text: explainDecisionMessage(dec) })
  }
  const open = a.filter(x => x.status === 'open')
  const fresh = seen ? open.filter(x => !seen?.has(x.id) && x.session !== me && x.at > started) : []
  seen = new Set(open.map(x => x.id))
  for (const x of fresh) $.ui.toast(`${x.id} from ${x.name}: ${short(x.title, 60)} · /asks`)
}

async function fileAsk($: EngineInterface, input: Record<string, unknown>) {
  const title = String(input.title ?? '').trim()
  if (!title) return { deny: 'title is required' }
  const details = String(input.details ?? '').trim()
  const proposals = Array.isArray(input.proposals) ? input.proposals.map(String).filter(p => p.trim()).slice(0, 6) : []
  const who = await origin($)
  const at = await $.clock.now()
  let id = ''
  await change<Ask>($, 'asks', b => {
    const same = b.items.find(x => x.status === 'open' && x.session === me && x.title === title)
    if (same) {
      id = same.id
      return b
    }
    id = `A${b.next}`
    const ask: Ask = { ...who, id, title, details, proposals, at, status: 'open' }
    return trim({ next: b.next + 1, items: [...b.items, ask] }, x => x.status === 'closed')
  })
  await refresh($)
  return { result: `Filed ${id}. The person sees it in their Asks pane; the answer comes back to you as a message. Keep working on what does not depend on it.` }
}

async function closeAsk($: EngineInterface, input: Record<string, unknown>) {
  const id = String(input.id ?? '').trim().toUpperCase()
  let found = false
  await change<Ask>($, 'asks', b => ({
    ...b,
    items: b.items.map(x => {
      if (x.id !== id) return x
      found = true
      return { ...x, status: 'closed', answer: String(input.answer ?? x.answer ?? '') }
    }),
  }))
  await refresh($)
  return found ? { result: `${id} closed.` } : { deny: `No ask ${id}.` }
}

async function listAsks($: EngineInterface) {
  const open = (await load<Ask>($, 'asks')).filter(x => x.status === 'open')
  if (open.length === 0) return { result: 'No open asks.' }
  return { result: open.map(x => `${x.id} (${x.session === me ? 'yours' : x.name}, ${x.folder}): ${x.title}`).join('\n') }
}

async function logDecision($: EngineInterface, input: Record<string, unknown>) {
  const field = (k: string) => String(input[k] ?? '').trim()
  if (!field('title') || !field('decided') || !field('why')) return { deny: 'title, decided and why are required' }
  const who = await origin($)
  const at = await $.clock.now()
  let id = ''
  await change<Decision>($, 'decisions', b => {
    id = `D${b.next}`
    const dec: Decision = {
      ...who,
      id,
      at,
      status: 'active',
      title: field('title'),
      decided: field('decided'),
      why: field('why'),
      ...(field('rejected') && { rejected: field('rejected') }),
      ...(field('touch') && { touch: field('touch') }),
      ...(field('rollback') && { rollback: field('rollback') }),
    }
    return trim({ next: b.next + 1, items: [...b.items, dec] }, () => true)
  })
  await refresh($)
  return { result: `Logged ${id}.` }
}

async function answer($: EngineInterface, id: string, text: string) {
  if (!text.trim()) return
  const at = await $.clock.now()
  await change<Ask>($, 'asks', b => ({
    ...b,
    items: b.items.map(x => (x.id === id && x.status === 'open' ? { ...x, status: 'answered', answer: text.trim(), answeredAt: at } : x)),
  }))
  await poll($)
}

async function quick($: EngineInterface, id: string, reply: 'explain' | 'done' | 'drop') {
  const at = await $.clock.now()
  const answers = { done: 'already done', drop: "we don't need this" } as const
  await change<Ask>($, 'asks', b => ({
    ...b,
    items: b.items.map(x =>
      x.id !== id || x.status !== 'open'
        ? x
        : reply === 'explain'
          ? { ...x, reply }
          : { ...x, reply, status: 'answered', answer: answers[reply], answeredAt: at },
    ),
  }))
  await poll($)
  if (reply === 'explain') $.ui.toast(`Asked for ${id} to be explained in its session's chat`)
}

async function explainDecision($: EngineInterface, id: string) {
  await change<Decision>($, 'decisions', b => ({ ...b, items: b.items.map(x => (x.id === id ? { ...x, explain: true } : x)) }))
  await poll($)
  $.ui.toast(`Asked for ${id} to be explained in its session's chat`)
}

async function chat($: EngineInterface, text: string) {
  await $.prompt.fill({ text, mode: 'append' })
  await $.ui.close({ id: PANE })
}

async function toggle($: EngineInterface, id: string) {
  await update($, expanded, l => (l.includes(id) ? l.filter(x => x !== id) : [...l, id]))
}

async function expandAll($: EngineInterface, ids: string[], on: boolean) {
  await update($, expanded, l => (on ? [...new Set([...l, ...ids])] : l.filter(x => !ids.includes(x))))
}

async function dismissAll($: EngineInterface, shown: Tab) {
  if (shown === 'asks') {
    await change<Ask>($, 'asks', b => ({ ...b, items: b.items.map(x => (x.status === 'open' ? { ...x, status: 'closed' } : x)) }))
  } else {
    await change<Decision>($, 'decisions', b => ({ ...b, items: b.items.map(x => (x.dismissed ? x : { ...x, dismissed: true })) }))
  }
  await refresh($)
}

async function dismissDecision($: EngineInterface, id: string) {
  await change<Decision>($, 'decisions', b => ({ ...b, items: b.items.map(x => (x.id === id ? { ...x, dismissed: true } : x)) }))
  await refresh($)
}

async function openPane($: EngineInterface, shown: Tab) {
  await refresh($)
  await update($, tab, () => shown)
  await $.ui.open({ id: PANE, title: 'Asks', focus: true })
}

async function dismiss($: EngineInterface, id: string) {
  await change<Ask>($, 'asks', b => ({ ...b, items: b.items.map(x => (x.id === id ? { ...x, status: 'closed' } : x)) }))
  await refresh($)
}

async function undo($: EngineInterface, id: string) {
  await change<Decision>($, 'decisions', b => ({
    ...b,
    items: b.items.map(x => (x.id === id && x.status === 'active' ? { ...x, status: 'undo' } : x)),
  }))
  await poll($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    me = await $.session.id()
    folder = e.cwd
    started = await $.clock.now()
    await $.command.register({ name: 'asks', description: 'Open questions from every Claude session on this machine' })
    await $.command.register({ name: 'decisions', description: 'Decisions Claude sessions on this machine made without you' })
    $.ui.status(undefined)
    await $.tool.register({
      name: 'ask',
      description: ASK_TOOL,
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'One line' },
          details: { type: 'string', description: 'Short lines: what you need, why, what you checked, where things are' },
          proposals: { type: 'array', items: { type: 'string' }, description: 'Ready answers, recommendation first' },
        },
        required: ['title', 'details'],
      },
    })
    await $.tool.register({
      name: 'close_ask',
      description: 'Close one of your asks once the person answered it anywhere else (in this chat, by voice). Give their answer.',
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', description: 'A12' }, answer: { type: 'string' } },
        required: ['id'],
      },
    })
    await $.tool.register({
      name: 'list_asks',
      description: 'List the open asks of every session on this machine, to avoid filing a duplicate.',
      isDeferred: false,
      isReadOnly: true,
      inputSchema: { type: 'object', properties: {} },
    })
    await $.tool.register({
      name: 'decide',
      description: DECIDE_TOOL,
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'One line' },
          decided: { type: 'string', description: 'What you decided' },
          why: { type: 'string' },
          rejected: { type: 'string', description: 'The other option, and why not' },
          touch: { type: 'string', description: 'File, PR or branch it touched' },
          rollback: { type: 'string', description: 'How to undo it, or "irreversible: why"' },
        },
        required: ['title', 'decided', 'why'],
      },
    })
    $.clock.every(POLL_MS, () => void poll($).catch(() => {}))
    return next(e)
  })

  const failed = (err: unknown) => ({ deny: `asks: ${String(err)}` })
  on('tool.run', { tool: 'mcp__asks__ask' }, ($, e) => fileAsk($, e as unknown as Record<string, unknown>).catch(failed))
  on('tool.run', { tool: 'mcp__asks__close_ask' }, ($, e) => closeAsk($, e as unknown as Record<string, unknown>).catch(failed))
  on('tool.run', { tool: 'mcp__asks__list_asks' }, $ => listAsks($).catch(failed))
  on('tool.run', { tool: 'mcp__asks__decide' }, ($, e) => logDecision($, e as unknown as Record<string, unknown>).catch(failed))

  on('command.run', { command: 'asks' }, async $ => {
    await openPane($, 'asks')
    return {}
  })
  on('command.run', { command: 'decisions' }, async $ => {
    await openPane($, 'decisions')
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const open = (await read($, asks)).filter(x => x.status === 'open').length
    const active = (await read($, decisions)).filter(x => x.status === 'active' && !x.dismissed).length
    if (!open && !active) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box gap="sm" marginTop={1}>
        <Text dimColor>◇</Text>
        <Button key="band-asks" label={`Asks ${open}`} onPress={() => openPane($, 'asks')}>
          <Text color="text">{`Asks ${open}`}</Text>
        </Button>
        <Button key="band-decisions" label={`Decisions ${active}`} onPress={() => openPane($, 'decisions')}>
          <Text color="text">{`Decisions ${active}`}</Text>
        </Button>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Markdown } = $.ui.resolve(e)
    const now = await $.clock.now()
    const shown = await read($, tab)
    const opened = await read($, expanded)
    const allAsks = await read($, asks)
    const allDecisions = await read($, decisions)
    const open = allAsks.filter(x => x.status !== 'closed').reverse()
    const recent = allDecisions.filter(x => !x.dismissed).reverse().slice(0, 30)
    const who = (o: Origin) => (o.session === me ? 'this session' : o.name)
    const ids = (shown === 'asks' ? open : recent).map(x => x.id)
    const allOpen = ids.length > 0 && ids.every(id => opened.includes(id))

    const btn = (key: string, label: string, onPress: () => unknown) => (
      <Button key={key} label={label} onPress={onPress}>
        <Text color="text">{label}</Text>
      </Button>
    )
    // The terminal inverts the control under the pointer, so there the colors go in swapped.
    const danger =
      e.surface === 'terminal'
        ? ({ color: 'error', backgroundColor: 'inverseText' } as const)
        : ({ color: 'inverseText', backgroundColor: 'error' } as const)
    const tabBtn = (id: Tab, hotkey: string, label: string) => (
      <Button key={`tab-${id}`} hotkey={hotkey} plain label={label} onPress={() => update($, tab, () => id)}>
        <Text color={shown === id ? 'claude' : 'text'} bold={shown === id}>
          {label}
        </Text>
      </Button>
    )
    // A card's head is one button: it opens and closes the card.
    const head = (id: string, glyph: string, tone: string, meta: string, title: string) => (
      <Button key={`${id}-head`} plain label={`${id} ${title}`} onPress={() => toggle($, id)}>
        <Box flexDirection="column">
          <Text>
            <Text color={tone}>{glyph}</Text>
            <Text dimColor>
              {' '}
              {meta} {opened.includes(id) ? '▾' : '▸'}
            </Text>
          </Text>
          <Text bold color="text">
            {title}
          </Text>
        </Box>
      </Button>
    )
    const actions = (top: boolean, children: RenderChildren) => (
      <Box gap="sm" flexWrap="wrap" marginTop={top ? 1 : 0}>
        {children}
      </Box>
    )
    const card = (id: string, children: RenderChildren) => (
      <Box key={`${id}-card`} flexDirection="column" borderStyle="round" borderColor="subtle" paddingX={1}>
        {children}
      </Box>
    )

    return (
      <Box flexDirection="column" gap="sm">
        <Box gap="sm" paddingLeft={1}>
          {tabBtn('asks', '1', `Asks ${open.length}`)}
          <Text color="subtle">│</Text>
          {tabBtn('decisions', '2', `Decisions ${allDecisions.filter(x => x.status === 'active' && !x.dismissed).length}`)}
          {ids.length > 0 ? (
            <Box marginLeft={4}>
              {allOpen
                ? btn('collapse-all', 'collapse all', () => expandAll($, ids, false))
                : btn('expand-all', 'expand all', () => expandAll($, ids, true))}
            </Box>
          ) : null}
          {(shown === 'asks' ? open.some(x => x.status === 'open') : recent.length > 0) ? (
            <Box key="dismiss-all" marginLeft={2}>
              <Button key={`dismiss-all-${shown}`} label="dismiss all" hover={danger} onPress={() => dismissAll($, shown)}>
                <Text color="text" hover={danger}>
                  dismiss all
                </Text>
              </Button>
            </Box>
          ) : null}
        </Box>
        {shown === 'asks' && open.length === 0 && <Text dimColor>No open asks. Claude files one with its ask tool when it needs you.</Text>}
        {shown === 'asks' &&
          open.map(a => {
            const answered = a.status === 'answered'
            const explaining = a.reply === 'explain'
            const meta = `${a.id} · ${who(a)} · ${ago(now - a.at)}${explaining ? ' · explanation asked' : ''}`
            return card(
              a.id,
              <Box flexDirection="column">
                {head(a.id, answered ? '✓' : explaining ? '◐' : '●', answered ? 'success' : explaining ? 'warning' : 'claude', meta, a.title)}
                {opened.includes(a.id) && a.details ? <Markdown text={a.details} /> : null}
                {answered ? (
                  <Text color="success">answered: {short(a.answer ?? '', 120)} · on its way to the session</Text>
                ) : opened.includes(a.id) ? (
                  <Box flexDirection="column">
                    {a.proposals.map((p, i) => btn(`${a.id}-p${i}`, p, () => answer($, a.id, p)))}
                    {actions(
                      a.proposals.length > 0,
                      [
                        btn(`${a.id}-chat`, 'chat about this', () => chat($, chatQuote(a, who(a)))),
                        btn(`${a.id}-explain`, 'explain in chat', () => quick($, a.id, 'explain')),
                        btn(`${a.id}-done`, 'already done', () => quick($, a.id, 'done')),
                        btn(`${a.id}-drop`, "we don't need this", () => quick($, a.id, 'drop')),
                        btn(`${a.id}-dismiss`, 'dismiss', () => dismiss($, a.id)),
                      ],
                    )}
                    <Input key={`${a.id}-answer`} placeholder="Your answer (Enter sends)" submitLabel="Send" onSubmit={v => answer($, a.id, v)} />
                  </Box>
                ) : null}
              </Box>,
            )
          })}
        {shown === 'decisions' && recent.length === 0 && <Text dimColor>No decisions yet. Claude logs one with its decide tool.</Text>}
        {shown === 'decisions' &&
          recent.map(d => {
            const undoing = d.status !== 'active'
            const meta = `${d.id} · ${who(d)} · ${ago(now - d.at)}${
              d.status === 'undo' ? ' · undo asked' : d.status === 'undone' ? ' · undo sent' : ''
            }${d.explain ? ' · explanation asked' : ''}`
            return card(
              d.id,
              <Box flexDirection="column">
                {head(d.id, undoing ? '↺' : d.explain ? '◐' : '◆', undoing || d.explain ? 'warning' : 'suggestion', meta, d.title)}
                {opened.includes(d.id) ? (
                  <Box flexDirection="column">
                    <Markdown text={d.decided} />
                    <Text dimColor>why: {d.why}</Text>
                    {d.rejected ? <Text dimColor>not: {d.rejected}</Text> : null}
                    {d.touch ? <Text dimColor>touches: {d.touch}</Text> : null}
                    {d.rollback ? <Text dimColor>rollback: {d.rollback}</Text> : null}
                    {actions(
                      true,
                      d.status === 'active'
                        ? [
                            btn(`${d.id}-chat`, 'chat about this', () => chat($, chatDecisionQuote(d, who(d)))),
                            btn(`${d.id}-explain`, 'explain in chat', () => explainDecision($, d.id)),
                            btn(`${d.id}-undo`, 'reject', () => undo($, d.id)),
                            btn(`${d.id}-dismiss`, 'dismiss', () => dismissDecision($, d.id)),
                          ]
                        : [
                            btn(`${d.id}-chat`, 'chat about this', () => chat($, chatDecisionQuote(d, who(d)))),
                            btn(`${d.id}-dismiss`, 'dismiss', () => dismissDecision($, d.id)),
                          ],
                    )}
                  </Box>
                ) : null}
              </Box>,
            )
          })}
      </Box>
    )
  })
}
