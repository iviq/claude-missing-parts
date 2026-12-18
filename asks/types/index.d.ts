// Who filed a record: the session (its id is where the answer goes back) and how the pane names it.
export type Origin = { session: string; name: string; folder: string }

export type Ask = Origin & {
  id: string
  title: string
  details: string
  proposals: string[]
  at: number
  status: 'open' | 'answered' | 'closed'
  answer?: string
  answeredAt?: number
  // A quick answer from the pane instead of a typed one; 'explain' keeps the ask open.
  reply?: 'explain' | 'done' | 'drop'
}

export type Decision = Origin & {
  id: string
  title: string
  decided: string
  why: string
  rejected?: string
  touch?: string
  rollback?: string
  at: number
  status: 'active' | 'undo' | 'undone'
  explain?: true
  dismissed?: true
}

export type Book<T> = { next: number; items: T[] }

export type Tab = 'asks' | 'decisions'

declare module 'claude-code' {
  interface PluginState {
    asks: {
      asks: Shaped<Ask[]>
      decisions: Shaped<Decision[]>
      tab: Tab
      // Cards opened in this session's pane, by record id.
      expanded: Shaped<string[]>
    }
  }
}
