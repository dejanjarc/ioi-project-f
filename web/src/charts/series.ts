import { group, index, mean } from 'd3'

export type Resolution = 'month' | 'day' | 'hour'

export interface Observation {
  key: string
  value: number | null
  observed: number | null
  expected: number | null
  source?: string
}

/** One local calendar year. Month slots are present even when measurements are missing. */
export interface Series {
  year: number
  months: Observation[]
  days: Map<string, Observation[]>
  hours: Map<string, Observation[]>
  heat: HeatCell[]
}

/** National data can implement this interface with source IDs and its own reporting years. */
export interface TimeSeriesDataset<Key extends string> {
  years: number[]
  seriesFor: (id: Key, year: number) => Series
}

export function supported(series: Series, resolution: Resolution) {
  if (resolution === 'hour') return series.heat.length > 0
  if (resolution === 'day') return series.days.size > 0
  return series.months.some((d) => d.value !== null) || series.days.size > 0 || series.heat.length > 0
}

export interface HeatCell {
  month: number
  hour: number
  value: number | null
  count: number
}

/** Average valid samples by local clock hour, including both autumn occurrences. */
export function heatmap(hours: Observation[]): HeatCell[] {
  const groups = group(
    hours.filter((d) => d.value !== null),
    (d) => Number(d.key.slice(5, 7)),
    (d) => Number(d.key.slice(11, 13)),
  )
  return Array.from({ length: 288 }, (_, i) => {
    const month = Math.floor(i / 24) + 1
    const hour = i % 24
    const values = groups.get(month)?.get(hour) ?? []
    return { month, hour, value: mean(values, (d) => d.value) ?? null, count: values.length }
  })
}

const localOffset = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Ljubljana',
  timeZoneName: 'longOffset',
})

/** Pad absent rows for a partially delivered day without inventing measured zeros. */
function completeDay(rows: Observation[], expected: number): Observation[] {
  if (rows.length === expected) return rows

  const first = rows[0].key
  const midnight = Date.parse(`${first.slice(0, 10)}T00:00:00${first.slice(-6)}`)

  function offsetAt(instant: number) {
    const parts = localOffset.formatToParts(instant)
    const offset = parts.find((part) => part.type === 'timeZoneName')
    if (!offset) throw new Error('Missing Ljubljana time zone offset')
    return offset.value.slice(3)
  }

  const start = Date.parse(`${first.slice(0, 10)}T00:00:00${offsetAt(midnight)}`)
  const known = new Map(rows.map((d) => [Date.parse(d.key), d]))
  return Array.from({ length: expected }, (_, i) => {
    const instant = start + i * 3600000
    const existing = known.get(instant)
    if (existing) return existing
    const offset = offsetAt(instant)
    const local = new Date(instant + Number(offset.slice(0, 3)) * 3600000)
    return {
      key: local.toISOString().slice(0, 19) + offset,
      value: null,
      observed: null,
      expected: null,
    }
  })
}

export function calendarMonths(
  year: number,
  reported?: ReadonlyMap<string, Observation>,
): Observation[] {
  return Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`
    return reported?.get(key) ?? { key, value: null, observed: null, expected: null }
  })
}

interface Measurements {
  months: Iterable<Observation>
  days?: Iterable<Observation>
  hours?: Iterable<Observation>
}

/** Build a chart series from one year's GWh, MWh and offset-bearing MW observations. */
export function createSeries(year: number, measurements: Measurements): Series {
  const reported = index(measurements.months, (d) => d.key)
  const dates = Array.from(measurements.days ?? []).sort((a, b) => a.key.localeCompare(b.key))
  const readings = Array.from(measurements.hours ?? [])
  // Only repeated local hours require a UTC offset comparison.
  readings.sort((a, b) => {
    const first = a.key.slice(0, 13)
    const second = b.key.slice(0, 13)
    if (first === second) return Date.parse(a.key) - Date.parse(b.key)
    return first < second ? -1 : 1
  })

  const byDate = group(readings, (d) => d.key.slice(0, 10))
  for (const { key, expected } of dates) {
    const rows = byDate.get(key)
    if (rows && expected) byDate.set(key, completeDay(rows, expected))
  }

  return {
    year,
    months: calendarMonths(year, reported),
    days: group(dates, (d) => d.key.slice(0, 7)),
    hours: byDate,
    heat: readings.some((d) => d.value !== null) ? heatmap(readings) : [],
  }
}
