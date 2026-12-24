import { csvParse, group, index } from 'd3'
import type { FeatureCollection, Point, Polygon, MultiPolygon } from 'geojson'
import {
  calendarMonths,
  createSeries,
  type Observation,
  type Series,
  type TimeSeriesDataset,
} from './charts/series.ts'

export const colors = {
  nuclear: '#269653',
  hydro: '#2878c8',
  pumped_storage: '#8655c7',
  thermal: '#a66b42',
  solar: '#e9b824',
  wind: '#269e9a',
  biomass: '#52773a',
  biogas: '#946395',
  waste: '#5e6975',
}

export type Source = keyof typeof colors

export interface Plant {
  plant_id: string
  label: string
  name: string
  municipality_id: string
  municipality: string
  source_type: Source
  fuel_or_resource: string
  milestone: string
  context: string
  construction_start: number | null
  milestone_year: number | null
  location_source: string
  capacity_mw: number | null
  capacity_basis: 'net' | 'installed' | 'peak' | ''
  profile_source: string
  coordinates: [number, number]
  image?: string
}

export type Regions = FeatureCollection<
  Polygon | MultiPolygon,
  {
    name: string
    region_id: string
    municipalities: string[]
  }
>

export interface Dataset extends TimeSeriesDataset<Plant['plant_id']> {
  plants: Plant[]
  regions: Regions
  neighbors: FeatureCollection<Polygon | MultiPolygon, { key: string }>
  monthsFor(id: string, year: number): Observation[]
  annualFor(id: string, year: number): Observation | undefined
  hasProduction(id: string, year: number): boolean
  byRegion: Map<string, Plant[]>
}

export function numeric(s?: string) {
  if (!s?.trim()) return null
  const n = Number(s)
  if (!Number.isFinite(n)) throw new Error(`Invalid measurement: ${s}`)
  return n
}

function parse(text: string, period: string, measure: string) {
  const rows = csvParse(text, (d) => ({
    plant: d.plant_id,
    key: d[period],
    value: numeric(d[measure]),
    source: d.source,
    observed: numeric(d.observed_hours),
    expected: numeric(d.expected_hours),
  }))
  return index(
    rows,
    (d) => Number(d.key.slice(0, 4)),
    (d) => d.plant,
    (d) => d.key,
  )
}

/** Index once by year, plant and local period. Materialize chart data on first use. */
export function normalize(
  points: FeatureCollection<Point, Omit<Plant, 'coordinates'>>,
  regions: Regions,
  monthly: string,
  daily: string,
  hourly: string,
  neighbors: Dataset['neighbors'] = { type: 'FeatureCollection', features: [] },
  annual = '',
  onUnavailable?: (error: unknown) => void,
): Dataset & { addHours(text: string): void } {
  const membership = new Map<string, string>()
  for (const { properties } of regions.features) {
    for (const id of properties.municipalities) {
      if (membership.has(id)) throw new Error(`Duplicate municipality ${id}`)
      membership.set(id, properties.region_id)
    }
  }
  const plants = points.features.map((f) => ({
    ...f.properties,
    coordinates: f.geometry.coordinates as [number, number],
  }))
  function measurements(text: string, period: string, measure: string) {
    try {
      return parse(text, period, measure)
    } catch (error) {
      if (!onUnavailable) throw error
      onUnavailable(error)
      return parse('', period, measure)
    }
  }
  const months = measurements(monthly, 'month', 'energy_gwh')
  const days = measurements(daily, 'date', 'energy_mwh')
  const hours = measurements(hourly, 'start_local', 'avg_mw')
  const annualReports = measurements(annual, 'year', 'energy_gwh')
  const available = new Set([
    ...months.keys(),
    ...days.keys(),
    ...hours.keys(),
    ...annualReports.keys(),
  ])
  const years = [...available].sort((a, b) => b - a)
  const measured = new Map(years.map((year) => [year, new Set<string>()]))
  for (const reports of [months, days, hours, annualReports]) {
    for (const [year, sites] of reports) {
      for (const [id, observations] of sites) {
        if (Array.from(observations.values()).some((row) => row.value !== null))
          measured.get(year)?.add(id)
      }
    }
  }
  const cache = new Map<string, Series>()

  function seriesFor(id: string, year: number): Series {
    const key = `${year}/${id}`
    const cached = cache.get(key)
    if (cached) return cached

    const series = createSeries(year, {
      months: months.get(year)?.get(id)?.values() ?? [],
      days: days.get(year)?.get(id)?.values(),
      hours: hours.get(year)?.get(id)?.values(),
    })
    cache.set(key, series)
    return series
  }

  return {
    plants,
    regions,
    neighbors,
    years,
    addHours(text) {
      for (const [year, sites] of parse(text, 'start_local', 'avg_mw')) {
        hours.set(year, sites)
        const measuredSites = measured.get(year) ?? new Set<string>()
        measured.set(year, measuredSites)
        for (const [id, observations] of sites) {
          cache.delete(`${year}/${id}`)
          if (Array.from(observations.values()).some((row) => row.value !== null))
            measuredSites.add(id)
        }
      }
    },
    seriesFor,
    monthsFor(id, year) {
      return cache.get(`${year}/${id}`)?.months ?? calendarMonths(year, months.get(year)?.get(id))
    },
    annualFor(id, year) {
      return annualReports.get(year)?.get(id)?.get(String(year))
    },
    hasProduction(id, year) {
      return measured.get(year)?.has(id) ?? false
    },
    byRegion: group(plants, (plant) => {
      const region = membership.get(plant.municipality_id)
      if (!region) throw new Error(`Unknown municipality for ${plant.plant_id}`)
      return region
    }),
  }
}
