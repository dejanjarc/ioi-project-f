import { zoomIdentity } from 'd3'
import type { Dataset, Plant, Source } from './data.ts'

import { sourcesFor, type SourceId } from './sections/national/data.ts'

export type GenerationFilter = SourceId | 'thermal' | 'hydro' | ''

export class State {
  selected: Plant | undefined
  filter: GenerationFilter = ''

  get generation() {
    return this.filter === 'hydro' || this.filter === 'thermal' ? '' : this.filter
  }

  year: number
  readonly regions = new Set<string>()
  transform = zoomIdentity
  heat = false
  flows = false
  showUnmeasured = false
  sources: Set<Source>
  private readonly data: Pick<Dataset, 'plants' | 'hasProduction'>
  private readonly regionByPlant = new Map<string, string>()

  constructor(data: Pick<Dataset, 'plants' | 'hasProduction' | 'byRegion'>, year: number) {
    this.data = data
    this.year = year
    this.sources = new Set(data.plants.map((p) => p.source_type))
    for (const [region, plants] of data.byRegion) {
      for (const plant of plants) this.regionByPlant.set(plant.plant_id, region)
    }
  }

  filterGeneration(source: GenerationFilter) {
    this.filter = source
    const matches = this.data.plants.filter((p) => {
      if (source === 'thermal' || source === 'hydro') return p.source_type === source
      return !source || sourcesFor(p).includes(source)
    })
    this.sources = new Set(matches.map((p) => p.source_type))
    if (source && matches.length && !matches.some((p) => this.included(p)))
      this.showUnmeasured = true
    this.selected = undefined
  }

  included(plant: Plant) {
    return this.showUnmeasured || this.data.hasProduction(plant.plant_id, this.year)
  }

  matchesRegion(plant: Plant) {
    if (!this.visible(plant)) return false
    const region = this.regionByPlant.get(plant.plant_id)
    return this.regions.size === 0 || (region !== undefined && this.regions.has(region))
  }

  visible(plant: Plant) {
    return (
      this.included(plant) &&
      this.sources.has(plant.source_type) &&
      (!this.generation || sourcesFor(plant).includes(this.generation))
    )
  }
}
