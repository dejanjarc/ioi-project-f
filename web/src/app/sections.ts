import type { ShowDialog } from './dialog.ts'

export interface Section {
  years?: readonly number[]
  mount(root: HTMLElement, showDialog: ShowDialog, signal: AbortSignal): (year: number) => void
}
