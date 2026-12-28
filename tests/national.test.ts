import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localDay, localTimestamp } from '../web/src/charts/calendar.ts'
import { mixPeriods, parseProduction, sourceIds } from '../web/src/sections/national/data.ts'
import { timelineFor } from '../web/src/sections/national/timeline.ts'
import { groupPlants } from '../web/src/map/clusters.ts'
import type { Plant } from '../web/src/data.ts'

const header = ['cas_utc', 'cas_slovenija', ...sourceIds.map((id) => `${id}_mw`)].join(',')
function row(hour: number, first: number | null = 0) {
  return [
    new Date(hour).toISOString().replace('.000Z', 'Z'),
    localTimestamp(hour),
    first,
    ...sourceIds.slice(1).map(() => 0),
  ].join(',')
}

test('National files reject duplicate hours, missing columns and inconsistent timestamps', () => {
  const csv = `${header}\n${row(localDay('2024-02-29')[0])}`
  assert.throws(() => parseProduction([csv, csv]), /Duplicate national hour/)
  assert.throws(() => parseProduction([csv.replace('jedrska_mw', 'invalid')]), /column/)
  assert.throws(() => parseProduction([csv.replace('+01:00', '+02:00')]), /Invalid national hour/)
  assert.throws(
    () => parseProduction([csv.replace('23:00:00Z', '23:30:00Z')]),
    /Invalid national hour/,
  )
})

test('Missing days and hours retain their slots and only complete hours count toward mix coverage', () => {
  const start = localDay('2024-02-28')
  const days = parseProduction([
    [header, row(localDay('2024-03-01')[1]), row(start[1], null)].join('\n'),
    [header, row(start[0], -100), row(start[3], 0)].join('\n'),
  ])
  const periods = mixPeriods(days, 2024, 'day', '')
  assert.deepEqual(
    periods.map((d) => d.observed),
    [2, 0, 1],
  )
  assert.deepEqual(
    periods.map((d) => d.total),
    [-0.1, null, 0],
  )
  assert.equal(days.get('2024-02-28')?.[2].values.jedrska, null)
  assert.equal(periods[0].coverage.jedrska, 2)
  assert.equal(periods[0].coverage.sonce, 3)
  assert.equal(mixPeriods(days, 2024, 'month', '')[0].expected, 29 * 24)
  assert.equal(timelineFor(days)(2025, 'hour', '2024-02-28', '').rows.length, 0)
})

test('The national timeline keeps both autumn offsets and skips the spring clock change', () => {
  const days = parseProduction([readFileSync('data/2025_production_by_source.csv', 'utf8')])
  const timeline = timelineFor(days)
  const autumn = timeline(2025, 'hour', '2025-10-26', '2025-10-26T02:00:00+01:00')
  assert.equal(autumn.rows.length, 25)
  assert.equal(autumn.cursor, 3)
  assert.equal(autumn.rows[2].local, '2025-10-26T02:00:00+02:00')
  const spring = timeline(2025, 'hour', '2025-03-30', autumn.rows[3].local)
  assert.equal(spring.rows.length, 23)
  assert.equal(spring.rows[spring.cursor].local, '2025-03-30T03:00:00+02:00')
})

test('Grouping is independent of plant register order and respects generation type', () => {
  const plants = ['a', 'b', 'c', 'd'].map(
    (plant_id, i) => ({ plant_id, source_type: i === 3 ? 'wind' : 'hydro' }) as Plant,
  )
  const points = new Map<string, [number, number]>([
    ['a', [0, 0]],
    ['b', [60, 0]],
    ['c', [120, 0]],
    ['d', [60, 0]],
  ])
  const groups = groupPlants(plants, points, 1)
  assert.deepEqual(groups, groupPlants([...plants].reverse(), points, 1))
  assert.deepEqual(groups[0].members, plants.slice(0, 2))
})
