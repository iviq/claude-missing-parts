import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Ask, Book, Decision, Origin, Tab } from '../types'
import { ago, answerMessage, short, sessionName, trim, undoMessage } from './records'

const PANE = 'asks'
const POLL_MS = 2000

const asks = atom({ plugin: 'asks', key: 'asks' } as const, [], { shape: 'asks-1' })
const decisions = atom({ plugin: 'asks', key: 'decisions' } as const, [], { shape: 'decisions-1' })
const tab = atom({ plugin: 'asks', key: 'tab' } as const, 'asks')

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
  const open = a.filter(x => x.status === 'open')
  const fresh = seen ? open.filter(x => !seen?.has(x.id) && x.session !== me && x.at > started) : []
  seen = new Set(open.map(x => x.id))
  for (const x of fresh) $.ui.toast(`${x.id} from ${x.name}: ${short(x.title, 60)} · /asks`)
  $.ui.status(open.length ? `${open.length} open ask${open.length === 1 ? '' : 's'} · /asks` : undefined)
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
    await $.command.register({ name: 'asks', description: 'Open questions from every Claude session on this machine, and the decisions they logged' })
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
    await refresh($)
    await $.ui.open({ id: PANE, title: 'Asks', focus: true })
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const now = await $.clock.now()
    const shown = await read($, tab)
    const allAsks = await read($, asks)
    const allDecisions = await read($, decisions)
    const open = allAsks.filter(x => x.status !== 'closed').reverse()
    const recent = [...allDecisions].reverse().slice(0, 30)
    const who = (o: Origin) => (o.session === me ? 'this session' : o.name)

    return (
      <Box flexDirection="column" gap="sm">
        <Box gap="sm">
          <Button key="tab-asks" hotkey="1" plain variant={shown === 'asks' ? 'primary' : undefined} label={`Asks ${open.length}`} onPress={() => update($, tab, () => 'asks')}><Text color={shown === 'asks' ? 'suggestion' : 'text'} bold={shown === 'asks'}>{`Asks ${open.length}`}</Text></Button>
          <Button key="tab-decisions" hotkey="2" plain variant={shown === 'decisions' ? 'primary' : undefined} label={`Decisions ${allDecisions.filter(x => x.status === 'active').length}`} onPress={() => update($, tab, () => 'decisions')}><Text color={shown === 'decisions' ? 'suggestion' : 'text'} bold={shown === 'decisions'}>{`Decisions ${allDecisions.filter(x => x.status === 'active').length}`}</Text></Button>
        </Box>
        {shown === 'asks' && open.length === 0 && <Text dimColor>No open asks. Claude files one with its ask tool when it needs you.</Text>}
        {shown === 'asks' &&
          open.map(a => (
            <Box flexDirection="column" borderStyle="round" borderColor="subtle" paddingX={1}>
              <Text dimColor>
                {a.id} · {who(a)} · {ago(now - a.at)}
              </Text>
              <Text bold color="text">{a.title}</Text>
              {a.details ? <Text color="text">{a.details}</Text> : null}
              {a.status === 'answered' ? (
                <Text color="success">answered: {short(a.answer ?? '', 120)} · on its way to the session</Text>
              ) : (
                <Box flexDirection="column">
                  {a.proposals.map((p, i) => (
                    <Button key={`${a.id}-p${i}`} label={p} onPress={() => answer($, a.id, p)}><Text color="text">{p}</Text></Button>
                  ))}
                  <Input key={`${a.id}-answer`} placeholder="Your answer (Enter sends)" submitLabel="Send" onSubmit={v => answer($, a.id, v)} />
                  <Button key={`${a.id}-dismiss`} plain label="Dismiss" onPress={() => dismiss($, a.id)}><Text color="text">Dismiss</Text></Button>
                </Box>
              )}
            </Box>
          ))}
        {shown === 'decisions' && recent.length === 0 && <Text dimColor>No decisions yet. Claude logs one with its decide tool.</Text>}
        {shown === 'decisions' &&
          recent.map(d => (
            <Box flexDirection="column" borderStyle="round" borderColor="subtle" paddingX={1}>
              <Text dimColor>
                {d.id} · {who(d)} · {ago(now - d.at)}
                {d.status === 'active' ? '' : d.status === 'undo' ? ' · undo asked' : ' · undo sent'}
              </Text>
              <Text bold color="text">{d.title}</Text>
              <Text color="text">{d.decided}</Text>
              <Text dimColor>why: {d.why}</Text>
              {d.rejected ? <Text dimColor>not: {d.rejected}</Text> : null}
              {d.touch ? <Text dimColor>touches: {d.touch}</Text> : null}
              {d.rollback ? <Text dimColor>rollback: {d.rollback}</Text> : null}
              {d.status === 'active' ? <Button key={`${d.id}-undo`} plain label="Ask to undo" onPress={() => undo($, d.id)}><Text color="text">Ask to undo</Text></Button> : null}
            </Box>
          ))}
      </Box>
    )
  })
}
