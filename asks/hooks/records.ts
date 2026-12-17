import type { Ask, Book, Decision } from '../types'

// Closed records kept per book, so the store stays far under its 4 MiB.
export const KEEP = 150

const clean = (s: string) => s.replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

// Quoted line by line, so nothing the person typed can start a slash command.
export const quote = (s: string) =>
  clean(s)
    .trim()
    .split('\n')
    .map(l => (l.trim() ? `> ${l}` : '>'))
    .join('\n')

export const answerMessage = (a: Ask) =>
  [`The person answered ${a.id} «${clean(a.title)}»:`, quote(a.answer ?? ''), '', `${a.id} is closed; act on the answer.`].join('\n')

export const undoMessage = (d: Decision) =>
  [
    `The person asked to undo decision ${d.id} «${clean(d.title)}».`,
    `What you decided: ${clean(d.decided)}`,
    d.rollback ? `Your rollback note: ${clean(d.rollback)}` : 'You left no rollback note: work out how to undo it.',
    '',
    `The Decisions pane already shows ${d.id} as undone; nothing to mark.`,
    'Roll it back now, then say in one line what you undid. If there is nothing to undo or it cannot be undone, say so in one line.',
  ].join('\n')

/** The book with its oldest finished records dropped past KEEP; open ones always stay. */
export function trim<T extends { status: string }>(book: Book<T>, done: (r: T) => boolean): Book<T> {
  const finished = book.items.filter(done)
  if (finished.length <= KEEP) return book
  const drop = new Set(finished.slice(0, finished.length - KEEP))
  return { ...book, items: book.items.filter(r => !drop.has(r)) }
}

/** The session's display name from its transcript's tail: the /rename title, else --name, else the folder. */
export function sessionName(tail: string, folder: string): string {
  let name = ''
  for (const m of tail.matchAll(/"(?:customTitle|agentName)":"((?:[^"\\]|\\.)*)"/g)) name = m[1] ?? name
  if (name) {
    try {
      return JSON.parse(`"${name}"`)
    } catch {}
  }
  return folder.split('/').filter(Boolean).at(-1) ?? 'session'
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return 'now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
}

export const short = (s: string, n: number) => {
  const q = s.trim().replace(/\s+/g, ' ')
  return q.length > n ? `${q.slice(0, n)}…` : q
}
