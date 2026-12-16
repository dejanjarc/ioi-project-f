import { csvParse, group } from 'd3'
import { readAsset } from '../../app/assets.ts'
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

// A mixed-fuel plant can match several national series. Its output is never split by fuel.
const fuels: Record<string, SourceId[]> = {
  tes: ['rjavi_premog_lignit', 'plin'],
  te_tol: ['plin', 'rjavi_premog_lignit', 'biomasa'],
  teb: ['plin', 'nafta'],
  spte_siska: ['plin'],
}
const categories: Partial<Record<Plant['source_type'], SourceId[]>> = {
  nuclear: ['jedrska'],
  hydro: ['pretocne_he'],
  pumped_storage: ['crpalne_he'],
  wind: ['veter'],
  solar: ['sonce'],
  biomass: ['biomasa'],
  waste: ['odpadki'],
}
export function sourcesFor(plant: Plant): SourceId[] {
  if (plant.plant_id === 'moste') return [] // Reservoir hydro has no national column.
  return fuels[plant.plant_id] ?? categories[plant.source_type] ?? []
}

export interface Hour {
  instant: number
  local: string
  values: Record<SourceId, number | null>
  total: number | null
}

export type MixScale = 'hour' | 'day' | 'month'

export interface MixPeriod extends Omit<Hour, 'instant'> {
  key: string
  instants: number[]
  observed: number
  expected: number
}

const offsets = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Ljubljana',
  timeZoneName: 'shortOffset',
})

function localMidnight(utcDay: number) {
  const offset = offsets.formatToParts(utcDay).find((part) => part.type === 'timeZoneName')
  return utcDay - Number(offset?.value.slice(3)) * 3600000
}

/** Sum one-hour readings over common coverage. Unreported intervals are never estimated. */
export function mixPeriods(days: Map<string, Hour[]>, year: number, scale: MixScale, day: string) {
  if (scale === 'hour') {
    return (days.get(day) ?? []).map(
      (row): MixPeriod => ({
        ...row,
        key: row.local,
        instants: [row.instant],
        observed: Number(row.total !== null),
        expected: 1,
      }),
    )
  }
  const dates = [...days.keys()].filter((key) => key.startsWith(`${year}-`))
  const keys = scale === 'day' ? dates : [...new Set(dates.map((key) => key.slice(0, 7)))]
  return keys.map((key): MixPeriod => {
    const first = key.padEnd(10, '-01')
    const start = Date.parse(`${first}T00:00:00Z`)
    const next = new Date(start)
    if (scale === 'day') next.setUTCDate(next.getUTCDate() + 1)
    else next.setUTCMonth(next.getUTCMonth() + 1)
    const count = (localMidnight(next.valueOf()) - localMidnight(start)) / 3600000
    const rows =
      scale === 'day'
        ? (days.get(key) ?? [])
        : dates.filter((value) => value.startsWith(key)).flatMap((date) => days.get(date) ?? [])
    const recorded = rows.filter((row) => row.total !== null)
    const values = Object.fromEntries(
      sourceIds.map((id) => [
        id,
        recorded.length
          ? recorded.reduce((sum, row) => sum + Number(row.values[id]), 0) / 1000
          : null,
      ]),
    ) as Hour['values']
    const parts = Object.values(values)
    return {
      key,
      local: first,
      values,
      total: parts.every((value) => value !== null) ? parts.reduce((a, b) => a + b, 0) : null,
      instants: recorded.map((row) => row.instant),
      observed: recorded.length,
      expected: count,
    }
  })
}

export async function loadProduction() {
  const national = await readAsset(
    new URL('../../../../data/2025_production_by_source.csv', import.meta.url),
  )
  const nationalHours = csvParse(national, (row): Hour => {
    const values = Object.fromEntries(
      sourceIds.map((id) => [id, numeric(row[`${id}_mw`])]),
    ) as Hour['values']
    const components = Object.values(values)
    return {
      instant: Date.parse(row.cas_utc),
      local: row.cas_slovenija,
      values,
      total: components.every((value) => value !== null)
        ? components.reduce((a, b) => a + b, 0)
        : null,
    }
  }).sort((a, b) => a.instant - b.instant)
  return group(nationalHours, (row) => row.local.slice(0, 10))
}
