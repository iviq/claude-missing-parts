import type { Note } from '../types'

// The selection is rendered text (no `**`, bullets drawn as glyphs), the source is markdown:
// compare both with the markup and spacing taken out.
const bare = (s: string) =>
  s
    .replace(/^\s*(?:[-+*•]|\d+[.)])\s+/, '')
    .replace(/[*_`#>|~\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** The 1-based first and last source lines the quote spans, or undefined when it is not there. */
export function findLines(source: string, quote: string): { from: number; to: number } | undefined {
  const wanted = quote.split('\n').map(bare).filter(Boolean)
  if (wanted.length === 0) return undefined
  const first = wanted[0] ?? ''
  const last = wanted[wanted.length - 1] ?? first
  // A rendered line can be a wrapped part of a source line, or hold several of them.
  const meets = (line: string, part: string) => line.includes(part) || (line.length > 12 && part.includes(line))
  const lines = source.split('\n').map(bare)
  const from = lines.findIndex(l => meets(l, first))
  if (from < 0) return undefined
  let to = from
  if (wanted.length > 1) {
    const end = lines.slice(from + 1, from + 400).findIndex(l => meets(l, last))
    if (end >= 0) to = from + 1 + end
  }
  return { from: from + 1, to: to + 1 }
}

export const span = (r: { from: number; to: number }) => (r.from === r.to ? `line ${r.from}` : `lines ${r.from}–${r.to}`)

const clean = (s: string) => s.replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

// The same message the Herdr Annotate mod (and plannotator) sends, so agents read both alike.
// Comments are quoted line by line, so no line of the message can start a command.
export function formatNotes(notes: readonly Note[], general: string): string {
  const quoted = (s: string) => clean(s).trim().split('\n').map(l => (l.trim() ? `> ${l}` : '>'))
  const files = [...new Set(notes.map(n => n.file).filter(Boolean))]
  const title = files.length === 1 && notes.every(n => n.file) ? files[0] : 'claude · replies'
  const out = [`# Annotations on ${title}`]
  notes.forEach((n, i) => {
    out.push('', `## Annotation ${i + 1} (${n.where})`)
    const q = clean(n.text).trim()
    if (n.kind === 'looks_good') out.push(`Looks good: "${q}"`)
    else if (n.kind === 'delete') out.push(`Remove this: "${q}"`, ...(clean(n.comment).trim() ? quoted(n.comment) : []))
    else out.push(`Comment on: "${q}"`, ...quoted(n.comment))
  })
  if (clean(general).trim()) out.push('', '## General comment', ...quoted(general))
  return out.join('\n')
}

export const short = (s: string, n: number) => {
  const q = s.trim().replace(/\s+/g, ' ')
  return q.length > n ? `${q.slice(0, n)}…` : q
}
