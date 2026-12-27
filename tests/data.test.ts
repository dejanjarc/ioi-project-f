import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, cpSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { csvParse, csvFormat, geoContains } from 'd3'
import { normalize, numeric } from '../web/src/data.ts'
import { supported, heatmap } from '../web/src/charts/series.ts'
import { ChartState } from '../web/src/charts/model.ts'
import { annualOutput, exchanges, periodReading } from '../web/src/map/layers.ts'
import { State } from '../web/src/state.ts'
import { seasons } from '../web/src/charts/comparison.ts'
import { connector, nearestSpace, overlaps, place } from '../web/src/map/labels.ts'

const read = (file: string) => readFileSync(`data/${file}`, 'utf8')
const register = csvParse(read('plants.csv'))
const data = normalize(
  JSON.parse(read('plants.geojson')),
  JSON.parse(read('regions.geojson')),
  read('monthly.csv'),
  read('daily.csv'),
  read('hourly.csv'),
  JSON.parse(read('neighbors.geojson')),
  read('reported_annual.csv'),
)

test('Every registered plant has localized details in both languages', () => {
  const dictionary = JSON.parse(read('localization.json'))
  for (const { plant_id } of register) {
    for (const field of ['fuel_or_resource', 'milestone', 'fact', 'context']) {
      for (const language of ['en', 'sl']) {
        const value = dictionary[language].plants[plant_id]?.[field]
        assert.ok(value?.trim(), `${language}: ${plant_id}.${field}`)
      }
    }
  }
})

// These regression examples refer to the supplied reporting year.
const snapshot = (id: string) => data.seriesFor(id, 2025)

test('The snapshot joins by string IDs and projects each site inside its statistical region', () => {
  assert.deepEqual(
    data.plants.map((p) => p.plant_id),
    register.map((p) => p.plant_id),
  )
  const ids = data.regions.features.flatMap((f) => f.properties.municipalities)
  const original = JSON.parse(read('municipalities.geojson')).features
  assert.deepEqual(ids.sort(), original.map((f) => f.properties.municipality_id).sort())
  for (const p of data.plants) {
    const matches = data.regions.features.filter((f) => geoContains(f, p.coordinates))
    assert.equal(matches.length, 1)
    assert.ok(matches[0].properties.municipalities.includes(p.municipality_id))
    assert.ok(data.byRegion.get(matches[0].properties.region_id)?.includes(p))
  }
  assert.deepEqual(
    data.byRegion.get('SI036')?.map((p) => p.plant_id),
    ['nek', 'teb', 'vrhovo', 'bostanj', 'arto_blanca', 'he_krsko', 'he_brezice'],
  )
})

test('Monthly data excludes the audit series and retains signed values and zeros', () => {
  for (const plant of data.plants) {
    const series = snapshot(plant.plant_id)
    assert.equal(series.months.length, 12)
    assert.equal(new Set(series.months.map((d) => d.key)).size, 12)
  }

  const teb = snapshot('teb').months
  assert.equal(teb[2].value, -0.1)
  assert.equal(teb[3].value, 0)
  assert.equal(seasons(teb)[0].value, 5.8 + 4 + 1.6)
  assert.equal(snapshot('nek').months[9].value, 29.6195)
  assert.equal(data.annualFor('bostanj', 2025)?.value, 100.57)
  assert.equal(data.annualFor('bostanj', 2025)?.source, 'HESS')
  assert.equal(data.annualFor('bostanj', 2024)?.value, 110.8)
  assert.equal(data.annualFor('bostanj', 2021), undefined)
  assert.ok(snapshot('bostanj').months.every((d) => d.value === null))
  assert.equal(data.annualFor('te_tol', 2025)?.value, 592.526)
  assert.equal(numeric(''), null)
  assert.equal(numeric('0'), 0)
  assert.throws(() => numeric('NaN'))
})

test('Both local calendars preserve gaps, DST transitions, offsets and partial coverage', () => {
  for (const id of ['nek', 'avce']) {
    const series = snapshot(id)
    assert.equal(series.hours.get('2025-03-30').length, 23)
    const fall = series.hours.get('2025-10-26')
    assert.equal(fall.length, 25)
    assert.equal(fall.filter((h) => h.value === null).length, 2)
    assert.equal(fall[2].key, '2025-10-26T02:00:00+02:00')
    assert.equal(fall[3].key, '2025-10-26T02:00:00+01:00')
    assert.equal(fall[2].value, null)
    assert.notEqual(fall[3].value, null)
    assert.equal(series.days.get('2025-10')[25].value, null)
    assert.equal(series.months[9].observed, 743)
    assert.equal(series.months[9].expected, 745)
    assert.equal(series.heat.length, 288)
    assert.equal(
      series.heat.reduce((n, h) => n + h.count, 0),
      8758,
    )
    assert.equal(series.heat.find((d) => d.month === 10 && d.hour === 2).count, 31)
    assert.equal(series.heat.find((d) => d.month === 3 && d.hour === 2).count, 30)
    assert.equal(heatmap([fall[2]])[9 * 24 + 2].value, null)
  }
})

test('Historical coverage follows the 2025 plant set and keeps annual-only plants annual', () => {
  const measured = data.plants.filter((plant) => data.hasProduction(plant.plant_id, 2025))
  const annualOnly = measured.filter((plant) => !supported(snapshot(plant.plant_id), 'month'))
  assert.equal(annualOnly.length, 6)
  for (const year of [2022, 2023, 2024]) {
    data.addHours(read(`${year}_plant_hourly.csv`))
    for (const plant of measured) assert.ok(data.hasProduction(plant.plant_id, year))
    for (const plant of annualOnly) {
      const id = plant.plant_id
      assert.ok(data.annualFor(id, year))
      assert.ok(!supported(data.seriesFor(id, year), 'month'))
    }
    assert.ok(supported(data.seriesFor('nek', year), 'hour'))
    assert.ok(supported(data.seriesFor('avce', year), 'hour'))
  }
})

test('Each series has independent chart selections and leaves geographic state unchanged', () => {
  const state = new State(data, 2025)
  state.regions.add('SI036')
  state.transform = state.transform.translate(-20, 17).scale(3)
  const before = state.transform
  state.sources.delete('hydro')
  assert.equal(
    data.plants.filter((p) => state.visible(p)).length,
    register.filter((p) => p.source_type !== 'hydro' && p.finest_resolution).length,
  )
  for (const p of data.plants) {
    const series = snapshot(p.plant_id)
    const hourly = series.hours.size > 0
    assert.equal(supported(series, 'hour'), hourly)
    assert.equal(supported(series, 'day'), series.days.size > 0)
    assert.equal(
      supported(series, 'month'),
      series.months.some((d) => d.value !== null) || series.days.size > 0,
    )
    assert.deepEqual(data.monthsFor(p.plant_id, 2025), series.months)
    const selection = new ChartState(series, 'hours')
    assert.equal(selection.resolution, 'month')
    assert.equal(selection.comparison, hourly ? 'hours' : 'seasons')
    if (hourly) selection.resolution = 'hour'
    assert.equal(new ChartState(series).resolution, 'month')
    assert.deepEqual([...state.regions], ['SI036'])
    assert.equal(state.transform, before)
    assert.equal(state.sources.has('hydro'), false)
  }
})

test('Each waterway is continuous and both Drava canals connect at both ends', () => {
  const waterways: Record<string, number[][][]> = {
    ...JSON.parse(read('rivers.json')),
    ...JSON.parse(read('waterways.json')),
  }
  for (const [name, lines] of Object.entries(waterways)) {
    const links = new Map<string, Set<string>>()
    for (const line of lines) {
      assert.ok(line.length >= 2, name)
      const start = line[0].join(',')
      const end = line[line.length - 1].join(',')
      for (const [a, b] of [
        [start, end],
        [end, start],
      ]) {
        if (!links.has(a)) links.set(a, new Set())
        links.get(a)?.add(b)
      }
    }
    const visited = new Set([lines[0][0].join(',')])
    for (const node of visited) {
      for (const next of links.get(node) ?? []) visited.add(next)
    }
    assert.equal(visited.size, links.size, `Disconnected reaches on ${name}`)
  }

  const drava = new Set(waterways.Drava.flat().map((p) => p.join(',')))
  for (const name of ['Kanal hidroelektrarne Zlatoličje', 'Kanal Hidroelektrarne Formin']) {
    const points = waterways[name].flat()
    assert.ok(drava.has(points[0].join(',')), name)
    assert.ok(drava.has(points[points.length - 1].join(',')), name)
  }
})

test('Plant leaders reject intervening dots, callouts and previously routed lines', () => {
  const dot = { x: 3, y: 33, w: 14, h: 14 }
  const label = { x: 70, y: 29, w: 60, h: 22 }
  const route = connector(dot, label, [dot])
  assert.ok(route)
  assert.deepEqual([route.x, route.y], [10, 40])
  for (const obstacle of [
    { x: 34, y: 33, w: 14, h: 14 },
    { x: 24, y: 19, w: 40, h: 22 },
  ]) assert.equal(connector(dot, label, [dot, obstacle]), undefined)
  const above = { x: 33, y: 0, w: 14, h: 14 }
  const below = { x: 21, y: 65, w: 50, h: 22 }
  assert.equal(connector(above, below, route.sections), undefined)
  assert.ok(connector(above, { ...below, y: 14 }, route.sections))
})

test('Bounded placement rejects distant gaps behind an obstruction', () => {
  const panel = [{ x: 0, y: 0, w: 300, h: 400 }]
  assert.equal(nearestSpace(100, 200, 56, 36, 700, 400, panel, 36), undefined)
  assert.ok(nearestSpace(290, 200, 56, 36, 700, 400, panel, 36))
  assert.equal(place(210, 200, 90, 700, 400, panel, false, 64), undefined)
})

test('Label candidates avoid nearby pins and previously placed labels', () => {
  const pin = { x: 200, y: 90, w: 25, h: 40 }
  const a = place(210, 100, 120, 500, 300, [pin], true)
  const b = place(219, 118, 120, 500, 300, [pin, a], true)
  assert.ok(a && b)
  assert.ok(!overlaps(a, b) && !overlaps(a, pin) && !overlaps(b, pin))
})

test('Python preparation works from a different directory and preserves the snapshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ioi-'))
  try {
    cpSync('data', join(dir, 'data'), { recursive: true })
    for (const script of ['aggregate', 'validate_localization']) {
      execFileSync('python3', [join(dir, 'data/scripts', `${script}.py`)], { cwd: tmpdir() })
    }
    for (const file of [
      'plants.geojson',
      'hourly.csv',
      'reported_monthly.csv',
      'monthly.csv',
      'daily.csv',
      'localization.json',
    ]) {
      assert.ok(
        readFileSync(join(dir, 'data', file), 'utf8').replaceAll('\r\n', '\n') ===
          read(file).replaceAll('\r\n', '\n'),
        file,
      )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Only the Adriatic coast is unshared along the dissolved municipality boundary', () => {
  const edges = new Set<string>()
  const outline = data.neighbors.features.find((f) => f.properties.key === 'slovenia')
  assert.ok(outline && outline.geometry.type === 'Polygon')
  const segment = (a: number[], b: number[]) => [a.join(','), b.join(',')].sort().join('|')
  for (const f of data.neighbors.features) {
    if (f === outline) continue
    const rings =
      f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat()
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) edges.add(segment(ring[i - 1], ring[i]))
    }
  }

  const boundary = outline.geometry.coordinates[0]
  const coast = boundary.slice(1).filter((end, i) => !edges.has(segment(boundary[i], end)))
  assert.ok(coast.length > 0)
  assert.ok(coast.every(([lon, lat]) => lon < 13.75 && lat < 45.6))
})

test('Preparation accepts extra sites, sparse hours, daily reports and a leap year', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ioi-expanded-'))
  const file = (name: string) => join(dir, 'data', name)
  const readCopy = (name: string) => readFileSync(file(name), 'utf8')
  try {
    cpSync('data', file(''), { recursive: true })
    const extra = Array.from({ length: 10 }, (_, i) => ({
      ...register[0],
      plant_id: `test_${i}`,
      finest_resolution: 'month',
    }))
    writeFileSync(file('plants.csv'), csvFormat([...register, ...extra]))
    const dictionary = JSON.parse(readCopy('localization.json'))
    for (const { plants } of Object.values(dictionary) as (typeof dictionary.en)[]) {
      for (const plant of extra) plants[plant.plant_id] = plants[register[0].plant_id]
    }
    writeFileSync(file('localization.json'), JSON.stringify(dictionary))
    writeFileSync(
      file('reported_monthly.csv'),
      `${read('reported_monthly.csv').trimEnd()}\ntest_0,2024-06,-3,test\n`,
    )
    writeFileSync(
      file('reported_daily.csv'),
      'plant_id,date,energy_mwh,source\ntest_1,2024-02-29,230,test\n',
    )
    writeFileSync(
      file('hourly.csv'),
      `${read('hourly.csv').trimEnd()}\ntest_0,2024-03-31T04:00:00+02:00,800\ntest_0,2024-03-31T00:00:00+01:00,0\n`,
    )
    for (const script of ['aggregate', 'validate_localization']) {
      execFileSync('python3', [file(`scripts/${script}.py`)], { cwd: tmpdir() })
    }
    const expanded = normalize(
      JSON.parse(readCopy('plants.geojson')),
      JSON.parse(readCopy('regions.geojson')),
      readCopy('monthly.csv'),
      readCopy('daily.csv'),
      readCopy('hourly.csv'),
    )
    assert.equal(expanded.plants.length, register.length + extra.length)
    assert.ok(expanded.years.includes(2024))
    const site = expanded.seriesFor('test_0', 2024)
    assert.equal(site.months[0].value, null)
    assert.equal(site.months[2].value, 0.8)
    assert.equal(site.months[5].value, -3)
    const march = site.hours.get('2024-03-31')
    assert.equal(march.length, 23)
    assert.deepEqual(
      march.slice(0, 4).map((row) => row.value),
      [0, null, null, 800],
    )
    assert.equal(march[2].key, '2024-03-31T03:00:00+02:00')
    assert.equal(site.days.get('2024-03')[30].value, null)
    const daily = expanded.seriesFor('test_1', 2024)
    assert.equal(daily.days.get('2024-02').length, 29)
    assert.equal(daily.months[1].value, 0.23)
    assert.ok(supported(daily, 'day') && !supported(daily, 'hour'))
    assert.ok(!supported(expanded.seriesFor('test_0', 2025), 'month'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Annual layer values preserve coverage and contracted exchange directions', () => {
  const flows = exchanges(read('exchanges.csv')).get(2025)
  assert.equal(flows?.get('austria')?.imports, 7049)
  assert.equal(flows?.get('croatia')?.exports, 6831)
  assert.throws(() => exchanges('year,country,import_gwh,export_gwh\n2025,italy,,12'))
  const site = data.plants.find((p) => p.plant_id === 'nek')
  for (const plant of data.plants) {
    const annual = annualOutput(data, plant, 2025)
    if (!data.hasProduction(plant.plant_id, 2025)) {
      assert.equal(annual, null)
      continue
    }
    assert.ok(annual, `Missing 2025 production for ${plant.plant_id}`)
    if (plant.plant_id === 'se_siska') assert.equal(annual.value, 0.079)
    if (plant.plant_id === 'spte_siska') assert.equal(annual.value, 56.653)
    if (plant.plant_id === 'te_tol') assert.notEqual(annual.value, 592.526)
  }
  const output = annualOutput(data, site, 2025)
  assert.equal(output?.partial, true)
  assert.ok(Math.abs(output.value - 5547.0553) < 1e-6)
  assert.equal(annualOutput(data, site, 1900), null)
})

test('Heatmap periods distinguish autumn offsets, missing readings and unavailable resolutions', () => {
  const series = snapshot('nek')
  for (const offset of ['+02:00', '+01:00']) {
    const key = `2025-10-26T02:00:00${offset}`
    assert.equal(periodReading(series, { scale: 'hour', key })?.key, key)
  }
  assert.equal(
    periodReading(series, { scale: 'hour', key: '2025-10-26T02:00:00+02:00' })?.value,
    null,
  )
  assert.equal(periodReading(series, { scale: 'day', key: '2025-01-01' })?.value, 16848.6)
  assert.equal(periodReading(snapshot('tes'), { scale: 'day', key: '2025-01-01' }), undefined)
  assert.equal(periodReading(snapshot('avce'), { scale: 'month', key: '2025-01' })?.value, 24.6021)
})
