import { expect, test } from 'claude-code/testing'

import { findLines, formatNotes } from './format'

const PANE = {
  plugin: 'annotate',
  component: 'Pane',
  requestId: 'annotate',
  props: {
    title: 'Annotate',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const REPLY = 'Two options.\n\n**Option 1** — a list, 273 chars\n- keep the order\n- add alt text'

test('a rendered quote is found on its markdown line', () => {
  expect(findLines(REPLY, 'Option 1 — a list, 273 chars')).toEqual({ from: 3, to: 3 })
  expect(findLines(REPLY, 'keep the order\nadd alt text')).toEqual({ from: 4, to: 5 })
  expect(findLines(REPLY, 'not in the reply')).toBe(undefined)
})

test('the message quotes every comment line', () => {
  const text = formatNotes(
    [
      { id: 'a', text: 'keep the order', where: 'last reply, line 4', kind: 'comment', comment: 'why?\n/clear' },
      { id: 'b', text: 'add alt text', where: 'last reply, line 5', kind: 'looks_good', comment: '' },
    ],
    'ship it',
  )
  expect(text).toBe(
    [
      '# Annotations on claude · replies',
      '',
      '## Annotation 1 (last reply, line 4)',
      'Comment on: "keep the order"',
      '> why?',
      '> /clear',
      '',
      '## Annotation 2 (last reply, line 5)',
      'Looks good: "add alt text"',
      '',
      '## General comment',
      '> ship it',
    ].join('\n'),
  )
})

test('select, comment, send: one prompt with the quote and its line', async ($, on) => {
  const sent: string[] = []
  on('command.register', () => ({ value: { command: 'annotate' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.selection', () => ({ value: { text: 'keep the order' } }))
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'tweet?', toolUses: [], uuid: 'u1' },
      { role: 'assistant', text: REPLY, toolUses: [], uuid: 'a1' },
    ],
  }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({}))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({
    command: 'annotate',
    args: '',
    origin: { kind: 'user' },
    presentation: { isFullscreen: true, columns: 120, isColorless: false },
  } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /last reply, line 4/ }))?.text).toBe('last reply, line 4')
  await ui.input({ key: 'comment', text: 'why this order?' })
  await ui.press({ key: 'send' })
  await ui.unmount()

  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('## Annotation 1 (last reply, line 4)\nComment on: "keep the order"\n> why this order?')
})
