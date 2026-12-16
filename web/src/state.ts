import { zoomIdentity } from 'd3'
import type { Dataset, Plant, Source } from './data.ts'

export class State {
  year: number
  region: string | null = null
  transform = zoomIdentity
  heat = false
  flows = false
  showUnmeasured = false
  sources: Set<Source>
  private readonly hasProduction: Dataset['hasProduction']

  constructor(data: Plant[] | Pick<Dataset, 'plants' | 'hasProduction'>, year: number) {
    this.year = year
    const plants = Array.isArray(data) ? data : data.plants
    this.hasProduction = Array.isArray(data) ? () => true : data.hasProduction
    this.sources = new Set(plants.map((p) => p.source_type))
  }

  included(plant: Plant) {
    return this.showUnmeasured || this.hasProduction(plant.plant_id, this.year)
  }

  visible(plant: Plant) {
    return this.included(plant) && this.sources.has(plant.source_type)
  }
}
