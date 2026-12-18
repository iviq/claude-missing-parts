import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Note, NoteKind, Quote } from '../types'
import { findLines, formatNotes, short, span } from './format'

const PANE = 'annotate'
const HINT = 'Select text in a reply with the mouse: it lands here as a quote to comment on.'

// Bump a shape tag when its fields change: it declines what an earlier version stored.
const notes = atom({ plugin: 'annotate', key: 'notes' } as const, [], { shape: 'notes-1' })
const pending = atom({ plugin: 'annotate', key: 'pending' } as const, null, { shape: 'pending-1' })
const general = atom({ plugin: 'annotate', key: 'general' } as const, '')
const offer = atom({ plugin: 'annotate', key: 'offer' } as const, null, { shape: 'offer-1' })

let cwd = ''
// What the person has typed so far; Inputs keep their own text between redraws.
let draft = ''
let generalDraft = ''
let lastSeen = ''

const isOpen = async ($: EngineInterface) => (await $.ui.panes()).some(p => p.id === PANE)

function where(path: string) {
  return cwd && path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path
}


// The quote's place: a file line for a Read/Write/Edit row, a reply line otherwise.
async function locate($: EngineInterface, text: string, row?: string): Promise<Quote> {
  const got = await $.session.messages({ last: 400 })
  const rows = Array.isArray(got) ? got : []
  if (row) {
    for (const m of rows) {
      const use = m.toolUses.find(u => u.tool_use_id === row)
      if (!use) continue
      const path = typeof use.input.file_path === 'string' ? use.input.file_path : undefined
      if (!path) return { text, where: use.tool }
      const file = where(path)
      try {
        const r = findLines(await $.fs.read(path), text)
        if (r) return { text, file, line: r.from, where: `${file}:${r.from}${r.to > r.from ? `-${r.to}` : ''}` }
      } catch {}
      return { text, file, where: file }
    }
  }
  const replies = rows.filter(m => m.role === 'assistant' && m.text.trim())
  const own = row ? replies.find(m => m.uuid === row) : undefined
  const newest = replies.at(-1)
  for (const m of own ? [own] : [...replies].reverse()) {
    const r = findLines(m.text, text)
    if (!r) continue
    const opening = m.text.trim().split('\n')[0]?.replace(/^[#>*\s-]+/, '').replace(/[*_`]/g, '') ?? ''
    const name = m === newest ? 'last reply' : `reply "${short(opening, 32)}"`
    return { text, line: r.from, where: `${name}, ${span(r)}` }
  }
  return { text, where: 'selection' }
}

function open($: EngineInterface) {
  return $.ui.open({ id: PANE, title: 'Annotate', focus: true })
}

async function capture($: EngineInterface, picked?: { text: string; requestId?: string }) {
  const sel = picked ?? (await $.ui.selection())
  if (!sel?.text.trim()) {
    if (!(await isOpen($))) $.ui.toast(HINT)
  } else {
    const quote = await locate($, sel.text, sel.requestId)
    draft = ''
    await update($, pending, () => quote)
    await update($, offer, () => null)
  }
  await open($)
}

// The engine raises no event for a mouse selection, so it is read on a short timer:
// with the pane open a new selection becomes the quote, otherwise the band offers it.
async function watch($: EngineInterface) {
  const sel = await $.ui.selection()
  const text = sel?.text.trim() ?? ''
  if (text === lastSeen) return
  lastSeen = text
  if (text && sel && (await isOpen($)) && !draft.trim()) {
    await capture($, sel)
    return
  }
  await update($, offer, () => (text && sel ? { text: sel.text, requestId: sel.requestId } : null))
}

// The band goes with it, so the keys fall back to the prompt box.
async function toPrompt($: EngineInterface, text: string) {
  const quoted = text
    .trim()
    .split('\n')
    .map(l => (l.trim() ? `> ${l}` : '>'))
    .join('\n')
  await $.prompt.fill({ text: `${quoted}\n\n`, mode: 'append' })
  await update($, offer, () => null)
}

async function save($: EngineInterface, kind: NoteKind, comment: string) {
  const p = await read($, pending)
  if (!p) return
  if (kind === 'comment' && !comment.trim()) {
    $.ui.toast('Type a comment first, or pick Looks good / Remove')
    return
  }
  const note: Note = { ...p, id: `n${Date.now()}`, kind, comment: kind === 'looks_good' ? '' : comment.trim() }
  await update($, notes, l => [...l, note])
  await update($, pending, () => null)
  draft = ''
}

async function remove($: EngineInterface, id: string) {
  await update($, notes, l => l.filter(n => n.id !== id))
}

async function send($: EngineInterface) {
  const all = await read($, notes)
  const words = generalDraft || (await read($, general))
  if (all.length === 0 && !words.trim()) return
  await $.prompt.submit({ text: formatNotes(all, words), asUser: true, consent: 'Pressed Send in the Annotate pane' })
  await update($, notes, () => [])
  await update($, general, () => '')
  generalDraft = ''
  await $.ui.close({ id: PANE })
  $.ui.toast(`Sent ${all.length} annotation${all.length === 1 ? '' : 's'}`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    cwd = e.cwd
    await $.command.register({
      name: 'annotate',
      description: 'Comment on the text you selected in a reply; Send gives Claude every comment as one message',
    })
    $.ui.status(undefined)
    $.clock.every(700, () => void watch($))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const sel = await read($, offer)
    if (!sel || e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box gap="sm" marginTop={1}>
        <Text dimColor>✎</Text>
        <Text bold color="text">
          annotate:
        </Text>
        <Text italic dimColor wrap="truncate-end">
          “{short(sel.text, 60)}”
        </Text>
        <Button key="annotate" variant="primary" label="Annotate" onPress={() => capture($, sel)} />
        <Button key="to-prompt" label="To prompt" onPress={() => toPrompt($, sel.text)}>
          <Text color="text">To prompt</Text>
        </Button>
        <Button key="hide" plain role="dismiss" label="×" onPress={() => update($, offer, () => null)}>
          <Text dimColor>×</Text>
        </Button>
      </Box>
    )
  })

  on('command.run', { command: 'annotate' }, async $ => {
    await capture($)
    return {}
  })

  on('ui.render', { component: 'ContextMenu' }, ($, e, next) => {
    const sel = e.props.selection
    if (!sel?.text.trim()) return next(e)
    const { Button } = $.ui.resolve(e)
    return (
      <Button key="annotate" onPress={() => capture($, sel)}>
        Annotate selection
      </Button>
    )
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const n = (await read($, notes)).length
    if (!n) return next(e)
    const mine = `annotate: ${n} to send · /annotate`
    return next({ ...e, props: { ...e.props, text: e.props.text ? `${mine}\n${e.props.text}` : mine } })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const list = await read($, notes)
    const quote = await read($, pending)
    const room = Math.max(40, e.props.bodyColumns * 3)

    const label = (n: Note) =>
      n.kind === 'looks_good' ? 'looks good' : n.kind === 'delete' ? `remove${n.comment ? ` · ${n.comment}` : ''}` : n.comment

    return (
      <Box flexDirection="column" gap="md">
        {quote ? (
          <Box flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
            <Text dimColor>{quote.where}</Text>
            <Text italic color="text">“{short(quote.text, room)}”</Text>
            <Input
              key="comment"
              autoFocus
              placeholder="Your comment (Enter saves)"
              submitLabel="Save"
              onInput={v => {
                draft = v
              }}
              onSubmit={v => save($, 'comment', v)}
            />
            <Box gap="sm">
              <Button key="good" label="Looks good" onPress={() => save($, 'looks_good', '')}><Text color="text">Looks good</Text></Button>
              <Button key="remove" label="Remove it" onPress={() => save($, 'delete', draft)}><Text color="text">Remove it</Text></Button>
              <Button key="cancel" label="Cancel" onPress={() => update($, pending, () => null)}><Text color="text">Cancel</Text></Button>
            </Box>
          </Box>
        ) : (
          <Text dimColor>{HINT}</Text>
        )}
        {list.map((n, i) => (
          <Box key={`note-${n.id}`} flexDirection="column" hover={{ scope: `note-${n.id}` }}>
            <Box gap="sm">
              <Text color={n.kind === 'looks_good' ? 'success' : n.kind === 'delete' ? 'error' : 'suggestion'}>
                {n.kind === 'looks_good' ? '✓' : n.kind === 'delete' ? '✗' : '✎'}
              </Text>
              <Text bold color="text">{i + 1}.</Text>
              <Text dimColor wrap="truncate-end">
                {n.where}
              </Text>
              <Box display="none" hover={{ scope: `note-${n.id}`, display: 'flex' }}>
                <Button key={`rm-${n.id}`} plain label="×" onPress={() => remove($, n.id)}><Text color="text">×</Text></Button>
              </Box>
            </Box>
            <Text italic dimColor>
              “{short(n.text, room)}”
            </Text>
            <Text color={n.kind === 'looks_good' ? 'success' : n.kind === 'delete' ? 'error' : 'text'}>{label(n)}</Text>
          </Box>
        ))}
        {list.length > 0 && (
          <Box flexDirection="column" gap="md">
            <Input
              key="general"
              placeholder="General comment (optional)"
              onInput={v => {
                generalDraft = v
              }}
              onSubmit={v => update($, general, () => v)}
            />
            <Button key="send" variant="primary" label={`Send ${list.length} to Claude`} onPress={() => send($)} />
          </Box>
        )}
      </Box>
    )
  })
}
