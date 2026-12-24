import associations from '../../../../data/generation-sources.json' with { type: 'json' }
import { localDay, localTimestamp } from '../../charts/calendar.ts'
import { csvParse } from 'd3'
import { colors, numeric, type Plant } from '../../data.ts'

export const sources = {
  jedrska: colors.nuclear,
  pretocne_he: colors.hydro,
  biomasa: colors.biomass,
  rjavi_premog_lignit: colors.thermal,
  nafta: '#824a58',
  plin: '#d17842',
  crpalne_he: colors.pumped_storage,
  odpadki: colors.waste,
  veter: colors.wind,
  sonce: colors.solar,
}
export type SourceId = keyof typeof sources
export const sourceIds = Object.keys(sources) as SourceId[]

const assignments: Record<string, string[]> = associations.plants
const defaults: Record<string, string[]> = associations.types

/** Explicit empty lists indicate sites without a matching national category. */
export function sourcesFor(plant: Plant): SourceId[] {
  return (assignments[plant.plant_id] ?? defaults[plant.source_type] ?? []) as SourceId[]
}

export interface Hour {
  instant: number
  local: string
  values: Record<SourceId, number | null>
  estimatedOil: boolean
}

export type MixScale = 'hour' | 'day' | 'month'

export interface MixPeriod extends Omit<Hour, 'instant'> {
  key: string
  total: number | null
  coverage: Record<SourceId, number>
  reportedOil: boolean
  observed: number
  expected: number
}

function total(values: Hour['values']) {
  const known = Object.values(values).filter((value) => value !== null)
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null
}

/** Sum the hours observed for each source and keep its coverage with the result. */
export function mixPeriods(
  days: Map<string, Hour[]>,
  year: number,
  scale: MixScale,
  day: string,
  monthlyOil: ReadonlyMap<string, number | null> = new Map(),
): MixPeriod[] {
  if (scale === 'hour') {
    return (days.get(day) ?? []).map((row) => {
      const coverage = Object.fromEntries(
        sourceIds.map((id) => [id, Number(row.values[id] !== null)]),
      ) as MixPeriod['coverage']
      return {
        ...row,
        key: row.local,
        total: total(row.values),
        coverage,
        observed: Math.min(...Object.values(coverage)),
        expected: 1,
        reportedOil: false,
      }
    })
  }
  const dates = [...days.keys()].filter((key) => key.startsWith(`${year}-`))
  const keys = scale === 'day' ? dates : [...new Set(dates.map((key) => key.slice(0, 7)))]
  return keys.map((key): MixPeriod => {
    const first = key.padEnd(10, '-01')
    const count = scale === 'day' ? localDay(first).length : hoursInMonth(first)
    const rows =
      scale === 'day'
        ? (days.get(key) ?? [])
        : dates.filter((value) => value.startsWith(key)).flatMap((date) => days.get(date) ?? [])
    const coverage = {} as MixPeriod['coverage']
    const values = {} as Hour['values']
    for (const id of sourceIds) {
      const readings = rows.map((row) => row.values[id]).filter((value) => value !== null)
      coverage[id] = readings.length
      values[id] = readings.length ? readings.reduce((sum, value) => sum + value, 0) / 1000 : null
    }
    const estimatedOil = rows.some((row) => row.estimatedOil)
    const oil = monthlyOil.get(key)
    const reportedOil = scale === 'month' && oil != null
    if (reportedOil) {
      values.nafta = oil
      coverage.nafta = count
    }
    const required = sourceIds.filter((id) => id !== 'nafta' || !reportedOil)
    const observed = rows.filter((row) => required.every((id) => row.values[id] !== null)).length
    return {
      key,
      local: first,
      values,
      total: total(values),
      estimatedOil: estimatedOil && !reportedOil,
      reportedOil,
      coverage,
      observed,
      expected: count,
    }
  })
}

function hoursInMonth(first: string) {
  const date = new Date(first)
  date.setUTCMonth(date.getUTCMonth() + 1)
  const next = date.toISOString().slice(0, 10)
  return (localDay(next)[0] - localDay(first)[0]) / 3600000
}

/** Fill gaps between delivered dates, leaving unreported years unavailable. */
export function parseProduction(files: string[]) {
  const readings = new Map<number, Hour>()
  const ranges = new Map<string, [string, string]>()
  const required = ['cas_utc', 'cas_slovenija', ...sourceIds.map((id) => `${id}_mw`)]
  for (const text of files) {
    const rows = csvParse(text)
    for (const key of required) {
      if (rows.columns.filter((column) => column === key).length !== 1)
        throw new Error(`Missing or duplicate production column: ${key}`)
    }
    for (const row of rows) {
      const instant = Date.parse(row.cas_utc)
      const local = row.cas_slovenija
      if (
        !Number.isFinite(instant) ||
        new Date(instant).toISOString().replace('.000Z', 'Z') !== row.cas_utc.replace('+00:00', 'Z') ||
        instant % 3600000 !== 0 ||
        localTimestamp(instant) !== local
      ) {
        throw new Error(`Invalid national hour: ${row.cas_utc} / ${local}`)
      }
      if (readings.has(instant)) throw new Error(`Duplicate national hour: ${local}`)
      const values = Object.fromEntries(
        sourceIds.map((id) => [id, numeric(row[`${id}_mw`])]),
      ) as Hour['values']
      readings.set(instant, {
        instant,
        local,
        values,
        estimatedOil: row.nafta_status === 'iz_mesecne_vsote_entsoe',
      })
      const key = local.slice(0, 4)
      const day = local.slice(0, 10)
      const range = ranges.get(key)
      if (!range) ranges.set(key, [day, day])
      else if (day < range[0]) range[0] = day
      else if (day > range[1]) range[1] = day
    }
  }

  const days = new Map<string, Hour[]>()
  const missing = Object.fromEntries(sourceIds.map((id) => [id, null])) as Hour['values']
  for (const [first, last] of [...ranges.values()].sort()) {
    for (let date = Date.parse(first); date <= Date.parse(last); date += 86400000) {
      const day = new Date(date).toISOString().slice(0, 10)
      days.set(
        day,
        localDay(day).map(
          (instant) =>
            readings.get(instant) ?? {
              instant,
              local: localTimestamp(instant),
              values: missing,
              estimatedOil: false,
            },
        ),
      )
    }
  }
  return days
}
