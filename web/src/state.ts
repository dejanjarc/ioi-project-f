import { zoomIdentity } from 'd3'
import type { Plant, Source } from './data.ts'

export class State {
  year: number
  region: string | null = null
  transform = zoomIdentity
  heat = false
  flows = false
  sources: Set<Source>

  constructor(plants: Plant[], year: number) {
    this.year = year
    this.sources = new Set(plants.map((p) => p.source_type))
  }

  visible(plant: Plant) {
    return this.sources.has(plant.source_type)
  }
}
