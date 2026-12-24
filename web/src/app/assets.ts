import type { FeatureCollection, Point } from 'geojson'
import type { Plant } from '../data.ts'

export async function readAsset(url: URL | string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.url || url}: ${response.status}`)
  return response.text()
}

type Register = FeatureCollection<Point, Omit<Plant, 'coordinates'>>
let register: Promise<Register> | undefined

/** The map and location credits share the small site register, independently of measurements. */
export function loadRegister() {
  register ??= readAsset(new URL('../../../data/plants.geojson', import.meta.url))
    .then((text) => JSON.parse(text) as Register)
    .catch((error) => {
      register = undefined
      throw error
    })
  return register
}
