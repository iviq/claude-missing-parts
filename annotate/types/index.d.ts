export type NoteKind = 'comment' | 'looks_good' | 'delete'

// Where a quote was found: a reply's line, or a file's path and line.
export type Quote = { text: string; where: string; file?: string; line?: number }

export type Note = Quote & { id: string; kind: NoteKind; comment: string }

declare module 'claude-code' {
  interface PluginState {
    annotate: {
      notes: Shaped<Note[]>
      pending: Shaped<Quote | null>
      general: string
      offer: Shaped<{ text: string; requestId?: string } | null>
    }
  }
}
