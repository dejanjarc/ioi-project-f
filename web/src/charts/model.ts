import type { tooltip } from '../ui.ts'
import type { Resolution, Series } from './series.ts'

export type Comparison = 'seasons' | 'hours'

/** One selection per series, retained across resizes and language changes. */
export class ChartState {
  readonly series: Series
  comparison: Comparison
  resolution: Resolution = 'month'
  yearly = false
  month = ''
  date = ''

  constructor(series: Series, comparison: Comparison = 'seasons') {
    this.series = series
    this.comparison = series.heat.length ? comparison : 'seasons'
    this.setMonth(series.days.keys().next().value ?? `${series.year}-01`)
  }

  setMonth(month: string) {
    this.month = month
    this.date = `${month}-01`
  }
}

export interface ChartOptions {
  state: ChartState
  color: string
  tip: ReturnType<typeof tooltip>
}
