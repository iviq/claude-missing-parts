import { expect, test } from 'claude-code/testing'

import { answerMessage, explainAskMessage, sessionName, trim } from './records'

const PANE = {
  plugin: 'asks',
  component: 'Pane',
  requestId: 'asks',
  props: { title: 'Asks', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the session name comes from the newest title in the transcript', () => {
  const tail = '{"agentName":"pm checkout"}\n{"type":"custom-title","customTitle":"checkout \\"v2\\""}\n'
  expect(sessionName(tail, '/repo/app')).toBe('checkout "v2"')
  expect(sessionName('', '/repo/app')).toBe('app')
})

test('an answer is quoted, so it cannot run a slash command', () => {
  const text = answerMessage({
    id: 'A3', title: 'Ship it?', details: '', proposals: [], at: 0, status: 'answered', answer: '/clear\nyes',
    session: 's', name: 'n', folder: '/',
  })
  expect(text).toContain('> /clear\n> yes')
})

test('quick answers say what the person meant', () => {
  const base = { id: 'A4', title: 'Flag?', details: '', proposals: [] as string[], at: 0, session: 's', name: 'n', folder: '/' }
  expect(answerMessage({ ...base, status: 'answered', reply: 'done', answer: 'already done' })).toContain('is already done')
  expect(answerMessage({ ...base, status: 'answered', reply: 'drop', answer: "we don't need this" })).toContain("we don't need A4")
  expect(explainAskMessage({ ...base, status: 'open', reply: 'explain' })).toContain('A4 stays open')
})

test('trim drops the oldest finished records and keeps the open ones', () => {
  const items = Array.from({ length: 200 }, (_, i) => ({ id: i, status: i === 0 ? 'open' : 'closed' }))
  const kept = trim({ next: 201, items }, x => x.status === 'closed')
  expect(kept.items.length).toBe(151)
  expect(kept.items[0]?.id).toBe(0)
  expect(kept.items[1]?.id).toBe(50)
})

test('ask, answer from the pane, the asking session gets the answer', async ($, on) => {
  const store = new Map<string, { value: unknown; version: number }>()
  const sent: string[] = []
  on('store.get', (_, e) => {
    const held = store.get(e.key) ?? { value: undefined, version: 0 }
    return e.isVersioned ? { value: held.value, version: held.version } : { value: held.value }
  })
  on('store.set', (_, e) => {
    const held = store.get(e.key) ?? { value: undefined, version: 0 }
    if (e.ifVersion !== undefined && e.ifVersion !== held.version) return { value: { isSet: false, version: held.version } }
    store.set(e.key, { value: e.value, version: held.version + 1 })
    return { value: e.ifVersion !== undefined ? { isSet: true, version: held.version + 1 } : undefined }
  })
  on('session.id', () => ({ value: 's1' }))
  on('session.info', () => ({ value: { transcriptPath: '' } }))
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'asks' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__asks__${e.name}` } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/work/app', surface: 'terminal', isInteractive: true })
  const filed = await $.tool.run({
    tool: 'mcp__asks__ask',
    title: 'Ship behind a flag?',
    details: 'Monday release',
    proposals: ['Yes, 10%', 'Wait for the e2e fix'],
  } as never)
  expect(JSON.stringify(filed)).toContain('Filed A1')

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Ship behind a flag/ }))?.text).toBe('Ship behind a flag?')
  await ui.press({ key: 'A1-head' })
  await ui.press({ key: 'A1-p0' })
  await ui.unmount()

  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('The person answered A1 «Ship behind a flag?»:\n> Yes, 10%')
  const book = store.get('asks')?.value as { items: { status: string }[] }
  expect(book.items[0]?.status).toBe('closed')

  const logged = await $.tool.run({ tool: 'mcp__asks__decide', title: 'Kept Stripe Elements', decided: 'No custom fields', why: 'PCI scope' } as never)
  expect(JSON.stringify(logged)).toContain('Logged D1')
})
