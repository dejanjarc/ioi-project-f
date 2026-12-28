import { csvParse } from 'd3'
import { readAsset } from '../../app/assets.ts'
import { numeric } from '../../data.ts'
import { parseProduction } from './data.ts'

const files = import.meta.glob<string>('../../../../data/*_production_by_source.csv', {
  eager: true,
  import: 'default',
  query: '?url',
})
const yearFiles = new Map(
  Object.entries(files).map(([path, url]) => [Number(path.split('/').at(-1)?.slice(0, 4)), url]),
)
export const productionYears = [...yearFiles.keys()]

export async function loadMonthlyOil() {
  const csv = await readAsset(new URL('../../../../data/national_monthly_oil.csv', import.meta.url))
  return new Map(csvParse(csv, (row) => [row.month, numeric(row.energy_gwh)] as const))
}

export async function loadProduction(year: number) {
  const url = yearFiles.get(year)
  return parseProduction(url ? [await readAsset(url)] : [])
}
