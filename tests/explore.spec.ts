import { readFileSync } from 'node:fs'
import { csvParse } from 'd3'
import { test, expect, type Page } from '@playwright/test'

const plants = csvParse(readFileSync('data/plants.csv', 'utf8'))
const measuredPlants = plants.filter((plant) => plant.finest_resolution)
const catalogue = JSON.parse(readFileSync('data/references.json', 'utf8'))
const regions = JSON.parse(readFileSync('data/regions.geojson', 'utf8')).features
const annual = csvParse(readFileSync('data/reported_annual.csv', 'utf8'))

async function showMonthly(page: Page) {
  await page.getByRole('button', { name: 'Monthly', exact: true }).click()
}

async function representedPlants(page: Page) {
  const counts = await page.locator('.cluster:visible text').allTextContents()
  return counts.reduce(
    (total, count) => total + Number(count),
    await page.locator('.pin:visible').count(),
  )
}

async function pointIn(page: Page, id: string) {
  return page.locator(`.region[data-id="${id}"]`).evaluate((region) => {
    const rect = region.getBoundingClientRect()
    for (let y = rect.top + 5; y < rect.bottom; y += 4) {
      for (let x = rect.left + 5; x < rect.right; x += 4) {
        if (document.elementFromPoint(x, y) === region) return { x, y }
      }
    }
    throw new Error('Municipality is covered')
  })
}

async function inspect(page: Page, name: string) {
  if (process.env.IOI_SCREENSHOTS)
    await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

test('Map, temporal drill-down, localization and return to the same selection', async ({
  page,
}) => {
  const failures: string[] = []
  page.on('pageerror', (err) => failures.push(err.message))
  page.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) failures.push(`${r.status()} ${r.url()}`)
  })
  await page.goto('/')
  const pins = page.locator('.pin:visible')
  await expect(pins).toHaveCount(measuredPlants.length)
  await expect(page.locator('.region')).toHaveCount(regions.length)
  await expect(page.locator('[data-label="nek"]')).toBeVisible()
  await inspect(page, 'map')
  const point = await pointIn(page, 'SI036')
  await page.mouse.move(point.x, point.y)
  await expect(page.locator('main .tooltip')).toContainText('Posavska')
  await page.mouse.wheel(0, -850)
  await expect.poll(() => page.locator('.zoom input').inputValue()).not.toBe('1')
  const newPoint = await pointIn(page, 'SI036')
  await page.mouse.click(newPoint.x, newPoint.y)
  await expect(page.locator('.keyboard-select')).toHaveValue('SI036')
  await expect(page.locator('.keyboard-select')).toHaveClass(/filtered/)
  await expect(page.locator('.pin:visible')).toHaveCount(7)
  await expect(page.locator('#selection')).toHaveCount(0)
  await expect(page.locator('[data-label="teb"] text')).toContainText('Brestanica')
  await inspect(page, 'krsko')
  const transform = await page
    .locator('.country')
    .evaluate((el) => el.parentElement?.getAttribute('transform'))
  await page.locator('[data-label="nek"] text').click()
  const modal = page.locator('dialog')
  await expect(modal).toBeVisible()
  await expect(modal.locator('.annual-output')).toHaveText(/^[\d,]+\.\d GWh$/)
  await showMonthly(page)
  await expect(page.locator('.datum')).toHaveCount(12)
  await expect(page.locator('.annotation')).toHaveText('Outage')
  const october = page.locator('[data-key="2025-10"]')
  await expect(october).toHaveAttribute('aria-label', /29\.6 GWh.*743 of 745/)
  await inspect(page, 'nek')
  await october.click()
  await expect(page.locator('.datum')).toHaveCount(31)
  await expect(page.locator('.axis-title')).toContainText('MWh')
  await expect(page.locator('.grid .tick text').first()).toHaveText(/\.\d$/)
  await expect(page.locator('.plot g:not(.grid) > .tick text').first()).toHaveText(/^\d+$/)
  const incompleteDay = modal.locator('[data-key="2025-10-26"]')
  await incompleteDay.focus()
  await expect(modal.getByRole('tooltip')).toContainText('Daily total unavailable')
  await incompleteDay.click()
  await expect(page.locator('.datum')).toHaveCount(25)
  await expect(page.locator('.missing')).toHaveCount(2)
  await expect(modal.locator('.production .notes')).toBeHidden()
  await modal.locator('.datum').filter({ has: page.locator('.missing') }).first().focus()
  await expect(modal.getByRole('tooltip')).toContainText('Missing measurement')
  await expect(page.locator('.axis-title')).toContainText('MW')
  await inspect(page, 'hourly')
  await modal.getByText('SL', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'sl')
  await expect(page.locator('.datum')).toHaveCount(25)
  await expect(page.locator('.axis-title')).toContainText('Urno')
  await expect(page.locator('.datum').nth(2)).toHaveAttribute('aria-label', /UTC\+02:00.*manjka/)
  await modal.getByRole('button', { name: 'Mesečna', exact: true }).click()
  await expect(modal.locator('.production h2')).toHaveText('Mesečna proizvodnja')
  await expect(modal.locator('.controls .reporting-year select')).toHaveValue('2025')
  await expect(modal.locator('.facts')).toContainText('letna, mesečna, dnevna, urna')
  await expect(modal.locator('.facts')).toContainText('700,0 MW')
  await expect(modal.getByText('Kliknite mesec za dnevni pregled.')).toBeVisible()
  await expect(october.locator('.bar.maintenance')).toBeVisible()
  await expect(october.locator('.annotation')).toHaveText('Remont')
  await inspect(page, 'nek-sl')
  await page.keyboard.press('Escape')
  await expect(modal).not.toBeVisible()
  await expect(page.locator('.keyboard-select')).toHaveValue('SI036')
  await expect(page.locator('.keyboard-select')).toHaveClass(/filtered/)
  expect(
    await page.locator('.country').evaluate((el) => el.parentElement?.getAttribute('transform')),
  ).toBe(transform)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'sl')
  await page.locator('header').getByText('EN', { exact: true }).click()
  expect(failures).toEqual([])
})

test('Direct plant access, signed monthly bars, heatmap, filters and phone layout', async ({
  page,
}) => {
  await page.goto('/')
  const open = async (id: string) => page.locator(`[data-plant="${id}"] .plant-dot`).click()
  const close = async () => page.locator('dialog .dismiss').click()
  await open('nek')
  await close()
  await open('tes')
  await showMonthly(page)
  const unavailableHour = page.getByRole('button', { name: 'Hourly', exact: true })
  await expect(unavailableHour).toBeDisabled()
  await expect(unavailableHour.getByText('No data')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Daily', exact: true })).toBeDisabled()
  await expect(page.locator('.season')).toHaveCount(4)
  await expect(page.locator('[data-view=hours]')).toBeDisabled()
  await close()
  await open('teb')
  await showMonthly(page)
  const march = page.locator('[data-key="2025-03"] .bar')
  expect(Number(await march.getAttribute('height'))).toBeGreaterThan(0)
  expect(await march.getAttribute('y')).toBe(await page.locator('.baseline').getAttribute('y1'))
  await close()
  await open('avce')
  await showMonthly(page)
  const cells = page.locator('.comparison rect')
  await expect(cells).toHaveCount(288)
  await cells.nth(270).hover()
  await expect(page.locator('dialog .tooltip')).toContainText('Observation count')
  await expect(page.locator('dialog .tooltip')).toBeVisible()
  await inspect(page, 'heatmap')
  await close()
  const empty = await pointIn(page, 'SI037')
  await page.mouse.click(empty.x, empty.y)
  await expect(page.locator('.lifted')).toHaveAttribute(
    'd',
    (await page.locator('[data-id=SI037]').getAttribute('d')) ?? '',
  )
  await expect(page.locator('.pin:visible')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.locator('#national-chart-source').selectOption('jedrska')
  await expect(page.locator('.pin:visible')).toHaveCount(
    measuredPlants.filter((p) => p.source_type === 'nuclear').length,
  )
  await expect(page.locator('[data-label="bostanj"]')).toBeHidden()
  await page.locator('#national-chart-source').selectOption('')
  await expect.poll(() => representedPlants(page)).toBe(measuredPlants.length)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.locator('.zoom input')).toHaveValue('1.5')
  await page.getByRole('button', { name: 'Reset map' }).click()
  await expect(page.locator('.zoom input')).toHaveValue('1')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => representedPlants(page)).toBe(measuredPlants.length)
  const showUnmeasured = page.getByRole('checkbox', { name: 'Show plants without data' })
  const filters = await page.locator('#filters').boundingBox()
  const layers = await page.locator('.map-options').boundingBox()
  if (!filters || !layers) throw Error('Missing map filters')
  expect(layers.y).toBeGreaterThan(filters.y + filters.height)
  await showUnmeasured.check()
  await expect.poll(() => representedPlants(page)).toBe(plants.length)
  await showUnmeasured.uncheck()
  await inspect(page, 'phone')
  await open('avce')
  await showMonthly(page)
  await expect(page.locator('.datum')).toHaveCount(12)
  await inspect(page, 'mobile-details')
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('Keyboard selection, pan, slider, resizing and bilingual controls', async ({ page }) => {
  await page.goto('/')
  await page.locator('.keyboard-select').selectOption('SI036')
  await expect(page.locator('.pin:visible')).toHaveCount(7)
  const zoom = Number(await page.locator('.zoom input').inputValue())
  await page.locator('.zoom input').focus()
  await page.keyboard.press('ArrowUp')
  expect(Number(await page.locator('.zoom input').inputValue())).toBeCloseTo(zoom + 0.01, 2)
  const transform = () =>
    page.locator('.country').evaluate((el) => el.parentElement?.getAttribute('transform'))
  const before = await transform()
  await page.mouse.move(640, 350)
  await page.mouse.down()
  await page.mouse.move(725, 380, { steps: 5 })
  await page.mouse.up()
  await expect.poll(transform).not.toBe(before)
  await page.locator('#national-chart-source').selectOption('jedrska')
  await expect(page.locator('.pin:visible')).toHaveCount(1)
  await page.locator('header').getByText('SL', { exact: true }).click()
  await expect(page.locator('#national-chart-source')).toHaveValue('jedrska')
  await page.locator('[data-plant="nek"]').press('Enter')
  await expect(page.locator('dialog')).toBeVisible()
  await expect(page.locator('.annual-output')).toHaveText(/,\d GWh$/)
  await page.getByRole('button', { name: 'Mesečna', exact: true }).click()
  await expect(page.locator('.axis-title')).toContainText('Mesečna')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-plant="nek"]')).toBeFocused()
  await page.locator('#national-chart-source').selectOption('')
  await page.getByRole('button', { name: 'Ponastavi zemljevid' }).click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await expect.poll(() => representedPlants(page)).toBe(measuredPlants.length)
  await inspect(page, 'tablet')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#filters select:visible')).toHaveCount(1)
  await inspect(page, 'phone-sl')
})

test('Every plant opens with the correct measurement coverage and links', async ({ page }) => {
  await page.goto('/')
  const dialog = page.locator('dialog')
  const showUnmeasured = page.getByRole('checkbox', { name: 'Show plants without data' })
  await expect(showUnmeasured).not.toBeChecked()
  await expect(page.locator('[data-plant="dravograd"]')).toBeHidden()
  await showUnmeasured.press('Space')
  await expect(showUnmeasured).toBeChecked()
  await expect.poll(() => representedPlants(page)).toBe(plants.length)
  for (const plant of plants) {
    const region = regions.find((r: { properties: { municipalities: string[] } }) =>
      r.properties.municipalities.includes(plant.municipality_id),
    )
    await page.locator('.keyboard-select').selectOption(region.properties.region_id)
    const id = plant.plant_id
    const marker = page.locator(`[data-plant="${id}"]`)
    const cluster = page.locator(`.cluster[data-members~="${id}"]:visible`)
    await page.evaluate(() => new Promise(requestAnimationFrame))
    for (let step = 0; step < 4 && (await cluster.isVisible()); step++) {
      await cluster.press('Enter')
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    await expect(marker).toBeVisible()
    await marker.press('Enter')
    await expect(dialog.locator('.illustration svg g > *').first()).toBeVisible()
    const hasMonthly = ['month', 'hour'].includes(plant.finest_resolution)
    await expect(dialog.locator('.datum')).toHaveCount(0)
    const report = annual.find((row) => row.plant_id === id && row.year === '2025')
    if (report || hasMonthly) {
      await expect(dialog.locator('.resolution-tabs [aria-pressed=true]')).toHaveText('Yearly')
      await expect(dialog.locator('.annual-output')).toBeVisible()
    }
    if (report) {
      const output = Number(report.energy_gwh).toLocaleString('en-GB', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })
      await expect(dialog.locator('.annual-output')).toHaveText(`${output} GWh`)
    } else if (!hasMonthly) {
      await expect(dialog).toContainText('No measurements for 2025.')
    }
    if (hasMonthly) {
      await showMonthly(page)
      await expect(dialog.locator('.datum')).toHaveCount(12)
    }
    await expect(dialog.locator('a')).toHaveCount(2)
    await expect(dialog.getByRole('link', { name: 'Plant profile' })).toHaveAttribute(
      'href',
      plant.profile_source,
    )
    await expect(dialog.getByRole('link', { name: 'Location' })).toHaveAttribute(
      'href',
      plant.location_source,
    )
    await expect(dialog.locator('.read-more')).toBeVisible()
    await expect(dialog.locator('.source-directory')).toHaveCount(0)
    await expect(dialog.locator(`a[href="${catalogue.publications.GURS.url}"]`)).toHaveCount(0)
    await expect(dialog).not.toContainText(/(?:chart|details|resolution|plants|sources)\.[a-z]/)
    await page.keyboard.press('Escape')
    await expect(dialog.locator('article')).toHaveCount(0)
  }
  await showUnmeasured.uncheck()
  await expect(page.locator('[data-plant="dravograd"]')).toBeHidden()
})

test('Sliders keep yearly scales and comparison choices survive translation', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-plant="nek"] .plant-dot').click()
  await showMonthly(page)
  await expect(page.locator('.season')).toHaveCount(4)
  await expect(page.locator('.comparison')).toContainText('Autumn *')
  await page.locator('[data-key="2025-10"]').click()
  const ticks = () => page.locator('.grid text').allTextContents()
  const daily = await ticks()
  const slider = page.locator('.timeline input')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', 'November 2025')
  expect(await ticks()).toEqual(daily)
  await page.locator('[data-key="2025-11-01"]').click()
  const hourly = await ticks()
  const noon = () => page.locator('.datum[data-key*="T12:00"]').getAttribute('transform')
  const noonPosition = await noon()
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuetext', '31 October 2025')
  await slider.fill('298')
  await expect(page.locator('.datum')).toHaveCount(25)
  expect(await ticks()).toEqual(hourly)
  expect(await noon()).toBe(noonPosition)
  await slider.fill('88')
  await expect(page.locator('.datum')).toHaveCount(23)
  expect(await noon()).toBe(noonPosition)
  await slider.fill('298')
  await inspect(page, 'slider')
  await page.locator('[data-view=hours]').click()
  await expect(page.locator('.comparison rect')).toHaveCount(288)
  await page.locator('dialog .languages').getByText('SL').click()
  await expect(page.locator('[data-view=hours]')).toHaveAttribute('aria-pressed', 'true')
  await expect(slider).toHaveValue('298')
  await page.locator('[data-view=seasons]').click()
  await expect(page.locator('.season')).toHaveCount(4)
})

test('Plant period arrows step months and days without a full-year button', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-plant="nek"] .plant-dot').click()
  await showMonthly(page)
  const production = page.locator('dialog .production')
  await page.locator('[data-key="2025-10"]').click()
  await expect(production.getByRole('button', { name: 'Full year' })).toHaveCount(0)
  await expect(production.getByRole('button', { name: 'Previous month' })).toBeEnabled()
  await expect(production.getByRole('button', { name: 'Next month' })).toBeEnabled()
  await production.getByRole('button', { name: 'Next month' }).click()
  await expect(production.locator('.year')).toHaveText('November 2025')
  await expect(production.locator('.datum')).toHaveCount(30)
  await production.getByRole('button', { name: 'Previous month' }).click()
  await expect(production.locator('.year')).toHaveText('October 2025')
  await production.locator('[data-key="2025-10-26"]').click()
  await expect(production.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  await expect(production.getByRole('button', { name: 'Next day' })).toBeEnabled()
  await production.getByRole('button', { name: 'Next day' }).click()
  await expect(production.locator('.year')).toHaveText('27 October 2025')
  await expect(production.locator('.datum')).toHaveCount(24)
})

test('Map context, region outlines and mobile theme', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.surroundings path')).toHaveCount(5)
  for (const name of ['Jugovzhodna Slovenija', 'Posavska']) {
    const region = page.locator(`.region[aria-label="${name}"]`)
    const pos = await pointIn(page, (await region.getAttribute('data-id')) ?? '')
    await page.mouse.move(pos.x, pos.y)
    expect(await page.locator('.hover-outline').getAttribute('d')).toBe(
      await region.getAttribute('d'),
    )
    await page.mouse.click(pos.x, pos.y)
    await expect(page.locator('.lifted')).toHaveAttribute(
      'd',
      (await region.getAttribute('d')) ?? '',
    )
  }
  await page.keyboard.press('Escape')
  await page.locator('.theme').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.pin')).toHaveCount(plants.length)
  await inspect(page, 'dark')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(page.locator('header .theme')).toBeVisible()
  await expect(page.locator('header .languages')).toBeVisible()
  await inspect(page, 'menu')
  await page.locator('[data-plant=avce] .plant-dot').click()
  await page.locator('dialog').getByText('Hourly', { exact: true }).first().click()
  await page.locator('.timeline input').scrollIntoViewIfNeeded()
  await expect(page.locator('.mobile-date')).toHaveText('1 January 2025')
  await inspect(page, 'dark-chart')
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('Additional sites, incomplete years and changing resolutions use the selected year', async ({
  page,
}) => {
  const points = JSON.parse(readFileSync('data/plants.geojson', 'utf8'))
  const extra = Array.from({ length: 10 }, (_, i) => ({
    ...points.features[0],
    properties: {
      ...points.features[0].properties,
      plant_id: `extra_${i}`,
      label: `Site ${i}`,
      name: `Site ${i}`,
    },
    geometry: { type: 'Point', coordinates: [14 + (i % 5) * 0.3, 45.85 + Math.floor(i / 5) * 0.4] },
  }))
  points.features.push(...extra)
  await page.route('**/data/plants.geojson', (route) => route.fulfill({ json: points }))
  const rows = {
    monthly: 'extra_0,2026-04,0.12,test,24,720',
    daily: 'extra_0,2026-04-04,5,120,24,24',
  }
  for (const [name, row] of Object.entries(rows)) {
    const body = `${readFileSync(`data/${name}.csv`, 'utf8').trimEnd()}\n${row}\n`
    await page.route(`**/data/${name}.csv`, (route) => route.fulfill({ body }))
  }

  await page.goto('/')
  await expect(page.locator('.pin')).toHaveCount(points.features.length)
  await expect(page.locator('header select')).toHaveCount(0)
  await expect(page.locator('#national')).toContainText('2026')
  const site = page.locator('[data-plant="extra_0"]')
  await site.press('Enter')
  await expect(page.locator('dialog h1')).toHaveText('Site 0')
  await expect(page.locator('.missing')).toHaveCount(11)
  await expect(page.locator('[data-key="2026-03"]')).toHaveAttribute('role', 'img')
  await page.locator('[data-key="2026-04"]').click()
  await expect(page.locator('.datum')).toHaveCount(1)
  await expect(page.locator('.timeline input')).toHaveAttribute('aria-valuetext', 'April 2026')
  await expect(page.getByRole('button', { name: 'Hourly', exact: true })).toBeDisabled()
  // Reopen in the same task so the previous dialog's close event is still queued.
  await site.evaluate((pin) => {
    document.querySelector('dialog')?.close()
    pin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  })
  await expect(page.locator('dialog h1')).toHaveText('Site 0')
  await expect(page.locator('.datum')).toHaveCount(12)
})

test('Zoom controls stay next to the compass and resizing reuses projected paths', async ({ page }) => {
  await page.goto('/')
  const region = page.locator('.region[aria-label="Obalno-kraška"]')
  await expect(region).toBeVisible()
  const path = await region.getAttribute('d')
  for (const [width, height] of [
    [1920, 1080],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    const compass = await page.locator('#compass').boundingBox()
    const nav = await page.locator('#navigation').boundingBox()
    if (!nav || !compass) throw Error('Missing map navigation')
    if (width < 900 && height <= 540) expect(nav.x).toBeGreaterThan(compass.x + compass.width)
    else expect(nav.y).toBeGreaterThan(compass.y + compass.height)
    expect(nav.y + nav.height).toBeLessThanOrEqual(height)
    expect(await region.getAttribute('d')).toBe(path)
  }
  await page.setViewportSize({ width: 980, height: 780 })
  await expect(page.locator('.keyboard-select option')).not.toContainText(['Obalno-kraška'])
  await region.dispatchEvent('click')
  await expect(page.locator('.lifted')).toHaveAttribute('d', path ?? '')
  await inspect(page, 'coast')
})

test('Data sources groups the local catalogue and retains open sections across languages', async ({
  page,
}) => {
  const directory = page.locator('.source-directory')
  const dialog = page.locator('dialog')
  await page.goto('/')
  const year = '2025'
  await page.locator('.sources').click()
  await expect(directory.locator('h2')).toHaveText([
    'Electricity and plant information',
    'Geography and attribution',
  ])
  await inspect(page, 'sources')
  const urls = await directory
    .locator('a')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  for (const entry of Object.values(catalogue.publications) as {
    group: string
    year?: number
    url: string
  }[]) {
    if (entry.group === 'history') continue
    if (!entry.year || entry.year === Number(year)) expect(urls).toContain(entry.url)
  }
  for (const plant of plants) {
    if (plant.location_source) expect(urls).not.toContain(plant.location_source)
  }
  const reports = directory.locator('[data-group="reports"]')
  await reports.getByText('Operating reports', { exact: true }).press('Enter')
  await reports.getByText(year, { exact: true }).press('Enter')
  const monthly = catalogue.provenance[year].ELES.monthlyReports
  const sorted = Object.keys(monthly)
    .sort()
    .map((key) => monthly[key])
  const actual = await reports
    .locator('a')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  expect(actual.filter((url) => sorted.includes(url))).toEqual(sorted)
  await expect(reports.getByRole('link', { name: 'ELES January' })).toBeVisible()
  await inspect(page, 'source-reports')
  await dialog.getByText('SL', { exact: true }).click()
  await expect(directory.locator('h2')).toHaveText([
    'Električna energija in elektrarne',
    'Geografski podatki in avtorstvo',
  ])
  await expect(reports.getByRole('link', { name: 'ELES jan.', exact: true })).toBeVisible()
  await expect(directory).not.toContainText(/\.(csv|geojson|json)\b/i)
  await expect(directory).not.toContainText('ui.references.')
  await expect(directory.locator('a:not([rel="noopener noreferrer"])')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.locator('.theme').click()
  await page.setViewportSize({ width: 360, height: 740 })
  await page.locator('.sources').click()
  await expect(directory).toBeVisible()
  await inspect(page, 'sources-mobile')
  for (const row of await directory.locator('details').all()) {
    if (!(await row.evaluate((el) => el.hasAttribute('open')))) {
      await row.locator(':scope > summary').click()
    }
  }
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('Data sources follows new publications, category order and reporting years at runtime', async ({
  page,
}) => {
  const modified = structuredClone(catalogue)
  modified.categories = Object.fromEntries(Object.entries(modified.categories).reverse())
  modified.publications['Test publisher'] = {
    group: 'operators',
    url: 'https://example.org/report',
  }
  modified.publications['Outdated report'] = {
    group: 'operators',
    url: 'https://example.org/older',
    year: 1990,
  }
  modified.provenance['2024'] = {
    ELES: { annual: 'https://example.org/2024-report' },
  }
  let requests = 0
  await page.route('**/data/references.json', (route) => {
    requests++
    return route.fulfill({ json: modified })
  })
  await page.goto('/')
  await page.locator('.sources').click()
  const directory = page.locator('.source-directory')
  await expect(directory.locator('h2').first()).toHaveText('Geography and attribution')
  await directory.locator('[data-group=operators] summary').click()
  await expect(directory.getByRole('link', { name: 'Test publisher' })).toHaveAttribute(
    'href',
    'https://example.org/report',
  )
  await expect(directory.locator('a[href="https://example.org/older"]')).toHaveCount(0)
  await directory.getByText('Operating reports', { exact: true }).click()
  const years = directory.locator('.source-year > summary')
  await expect(years).toHaveText(['2025', '2024', '2023', '2022'])
  await directory.locator('[data-group="reports-2024"] > summary').click()
  await expect(directory.getByRole('link', { name: 'ELES annual report' })).toHaveAttribute(
    'href',
    'https://example.org/2024-report',
  )
  await page.keyboard.press('Escape')
  await page.locator('.sources').click()
  await expect(directory).toBeVisible()
  expect(requests).toBe(1)
})

test('Double-click focuses a region and keeps the heatmap comparison', async ({ page }) => {
  await page.goto('/')
  await page.locator('#show-heat').check()
  await page.locator('[data-id=SI043]').dispatchEvent('click')
  const point = await pointIn(page, 'SI036')
  await page.mouse.dblclick(point.x, point.y)
  await expect(page.locator('dialog')).not.toBeVisible()
  await expect(page.locator('.region-picker summary')).toHaveText('Regions (2)')
  await expect
    .poll(async () => Number(await page.locator('.zoom input').inputValue()))
    .toBeGreaterThan(2)
  await expect(page.locator('[data-plant="nek"]')).toBeVisible()
  await page.getByRole('button', { name: 'Reset map' }).click()
  await expect(page.locator('.region-picker summary')).toHaveText('All regions')
})
