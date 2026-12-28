import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('General sources include national data links without site directories', async ({ page }) => {
  await page.goto('/')
  await page.locator('.sources').click()
  await expect(page.locator('[data-group=locations], [data-group=history]')).toHaveCount(0)
  await page.locator('[data-group=production-mix] summary').click()
  await expect(
    page.locator('[data-group=production-mix] a[href*="transparency.entsoe.eu"]'),
  ).toBeVisible()
  await expect(page.locator('.source-directory')).not.toContainText('nekScope')
})

test('Plant guide opens at the correct topic and restores the profile', async ({ page }) => {
  await page.goto('/')
  const chart = page.locator('.mix-plot svg')
  const original = await chart.elementHandle()
  await page.locator('[data-plant=se_siska]').press('Enter')
  await page.locator('.read-more').click()
  await expect(page.locator('.production-guide section h2')).toHaveText('Solar')
  expect(await original?.evaluate((node) => node.isConnected)).toBe(true)
  await page.locator('dialog .languages button').last().click()
  await page.locator('.return-plant').click()
  await expect(page.locator('dialog h1')).toContainText('Šiška')
  await expect(page.locator('.read-more')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.locator('[data-plant=nek]').press('Enter')
  await page.locator('dialog .resolution-tabs button').nth(1).click()
  await page.locator('[data-key="2025-10"]').click()
  await page.locator('.read-more').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.datum')).toHaveCount(31)
})

test('Dismissing a plant clears its hover styling and tooltip', async ({ page }) => {
  await page.goto('/')
  const label = page.locator('[data-label=nek]')
  const pin = page.locator('[data-plant=nek]')
  const fill = await label.locator('rect').evaluate((node) => getComputedStyle(node).fill)
  for (const action of ['button', 'backdrop', 'keyboard']) {
    if (action === 'keyboard') await pin.press('Enter')
    else if (action === 'button') await pin.locator('circle').click()
    else await label.click()

    await expect(page.locator('dialog')).toBeVisible()
    if (action === 'keyboard') await page.keyboard.press('Escape')
    else if (action === 'button') await page.locator('dialog .dismiss').click()
    else await page.mouse.click(10, 300)

    await expect(page.locator('dialog')).toBeHidden()
    await expect(label.locator('rect')).toHaveCSS('fill', fill)
    await expect(page.locator('main .tooltip')).toBeHidden()
  }
  await label.hover()
  await expect(label.locator('rect')).not.toHaveCSS('fill', fill)
})

test('Plant facts highlight the site and type help is available on hover or focus', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('[data-plant=vrhovo]').press('Enter')
  const help = page.locator('dialog .type-help')
  const tip = page.locator('dialog .type-description')
  const context = page.locator('dialog .context')
  await expect(context.locator('strong')).toContainText('Vrhovo')
  await expect(context.locator('p')).toContainText('Boštanj')
  await expect(context).not.toContainText('River flow')
  await expect(tip).toBeHidden()
  await help.hover()
  await expect(tip).toBeVisible()
  await expect(help).toHaveAccessibleDescription(/River flow/)
  await context.hover()
  await expect(tip).toBeHidden()
  await page.locator('dialog .dismiss').press('Tab')
  await expect(help).toBeFocused()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
  await expect(page.locator('dialog')).toBeVisible()
  await page.locator('dialog .languages button').last().click()
  await help.hover()
  await expect(tip).toContainText('Na proizvodnjo hidroelektrarne')
  await expect(context.locator('strong')).toContainText('Vrhovo vpliva')
})

test.describe('Mobile plant help', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } })

  test('Tap toggles the technology description and tapping outside dismisses it', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('[data-plant=nek]').press('Enter')
    const help = page.locator('.type-help')
    const tip = page.locator('.type-description')
    await help.tap()
    await expect(tip).toBeInViewport({ ratio: 1 })
    await help.tap()
    await expect(tip).toBeHidden()
    await help.tap()
    await page.locator('.plant-details dt').last().tap()
    await expect(tip).toBeHidden()
  })
})

test('Technology illustrations switch to night colours and keep storage arrows unfilled', async ({
  page,
}) => {
  await page.goto('/')
  for (const dark of [false, true]) {
    if (dark) await page.locator('header .theme').click()
    await page.getByRole('button', { name: 'Electricity generation', exact: true }).click()
    const solar = page.locator('[data-topic=solar] .daylight')
    await expect(solar).toHaveCount(2)
    for (const item of await solar.all()) {
      if (dark) await expect(item).toBeHidden()
      else await expect(item).toBeVisible()
    }
    await expect(page.locator('[data-topic=pumped_storage] .station path').last()).toHaveCSS(
      'fill',
      'none',
    )
    await page.keyboard.press('Escape')
    await page.locator('[data-plant=se_siska]').press('Enter')
    await expect(page.locator('.plant-details .daylight:visible')).toHaveCount(dark ? 0 : 2)
    await page.keyboard.press('Escape')
  }
})

test('Keyboard focus follows map shapes without rectangular outlines', async ({ page }) => {
  await page.goto('/')
  await page.locator('#show-flows').check()
  for (const selector of ['.region', '.flow', '.pin:visible']) {
    const target = page.locator(selector).first()
    await target.focus()
    await expect(target).toHaveCSS('outline-style', 'none')
  }
})

test('Exchange arrows follow the visible border and retain country-wide readings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  await page.locator('#show-flows').check()
  const croatia = page.locator('.flow[data-country=croatia]')
  const austria = page.locator('.flow[data-country=austria]')
  await expect(croatia).toBeVisible()
  const start = await croatia.getAttribute('transform')
  const label = await croatia.getAttribute('aria-label')
  if (!start || !label) throw new Error('Missing exchange arrow')

  await page.selectOption('.keyboard-select', 'SI036')
  await expect(austria).toBeHidden()
  await expect(croatia).toBeInViewport()
  await expect(croatia).not.toHaveAttribute('transform', start)
  await expect(croatia).toHaveAttribute('aria-label', label)
  await page.getByRole('button', { name: 'Reset map' }).click()
  await expect(austria).toBeVisible()
  await expect(croatia).toHaveAttribute('transform', start)
})

test('The exchange layer is unavailable for years without exchange data', async ({ page }) => {
  const csv = readFileSync('data/exchanges.csv', 'utf8')
  await page.route('**/data/exchanges.csv', (route) =>
    route.fulfill({ body: csv.replace(/^2024,.*\r?\n/gm, '') }),
  )
  await page.goto('/')
  const toggle = page.locator('#show-flows')
  const year = page.locator('#national .reporting-year select')
  const legend = page.locator('.flow-key')
  await toggle.check()
  await expect(legend).toBeVisible()

  await year.selectOption('2024')
  await expect(toggle).toBeDisabled()
  await expect(toggle).not.toBeChecked()
  await expect(legend).toBeHidden()
  await expect(page.locator('.flow')).toHaveCount(0)

  await year.selectOption('2023')
  await expect(toggle).toBeChecked()
  await expect(legend).toBeVisible()
  await expect(page.locator('.flow')).toHaveCount(4)
})

test('The map and annual profile explain the two measurement boundaries', async ({ page }) => {
  await page.goto('/')
  await page.locator('#show-heat').check()
  const region = page.locator('.region[data-id=SI041]')
  await region.dispatchEvent('pointerenter', { pointerType: 'mouse' })
  await expect(page.locator('main .tooltip')).toContainText('Net energy delivered to the grid')
  await page.locator('[data-plant=te_tol]').press('Enter')
  await expect(page.locator('dialog')).toContainText('including electricity used on site')
  await expect(page.locator('dialog')).toContainText('Net energy delivered to the grid')
})

test('Collapsed panel keeps filtering and linked periods accessible at desktop widths', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#show-heat').check()
  await page.locator('.heat-follow input').check()
  const map = page.locator('#map')
  const mapBox = await map.boundingBox()
  const panelBox = await page.locator('#national').boundingBox()
  const layersBox = await page.getByRole('group', { name: 'Map layers' }).boundingBox()
  if (!mapBox || !panelBox || !layersBox) throw new Error('Missing map layout')
  expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(mapBox.x)
  expect(layersBox.x).toBeGreaterThanOrEqual(mapBox.x)
  expect(layersBox.y + layersBox.height).toBeLessThanOrEqual(mapBox.y)
  await page.locator('.national-toggle').click()
  await expect.poll(async () => (await map.boundingBox())?.width ?? 0).toBeGreaterThan(mapBox.width)
  const mapSource = page.locator('.map-source')
  await mapSource.selectOption('jedrska')
  await expect(page.locator('.pin:visible')).toHaveCount(1)
  await expect(page.locator('.linked .heat-time')).toBeVisible()
  await page.locator('header .languages button').last().click()
  for (const width of [1366, 1024, 900, 899, 390]) {
    await page.setViewportSize({ width, height: 720 })
    await expect(mapSource).toBeVisible()
    await expect(mapSource).toHaveValue('jedrska')
    expect(
      await page
        .locator('.map-filter-bar')
        .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    ).toBe(true)
  }
  await page.setViewportSize({ width: 900, height: 720 })
  await mapSource.selectOption('veter')
  await expect(page.locator('.heat-info')).toContainText('Za izbrano obdobje ni ustreznih meritev.')
  await page.locator('.national-toggle').click()
  await expect(page.locator('#national-chart-source')).toHaveValue('veter')
})

test('Regions support arrow navigation, selection and escape', async ({ page }) => {
  await page.goto('/')
  const regions = page.locator('.region')
  await regions.first().press('ArrowRight')
  await expect(regions.nth(1)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(regions.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(regions.nth(1)).toHaveAttribute('aria-pressed', 'false')
})

test('Failed optional files keep geography and plant profiles usable', async ({ page }) => {
  for (const asset of [
    'references.json',
    '*_production_by_source.csv',
    'exchanges.csv',
    'daily.csv',
    'monthly.csv',
    'hourly.csv',
    'reported_annual.csv',
  ]) {
    await page.route(`**/data/${asset}`, (r) => r.fulfill({ status: 503 }))
  }
  await page.goto('/')
  await expect(page.locator('#national')).toContainText('could not be loaded')
  await expect(page.locator('#show-flows')).toBeDisabled()
  await expect(page.locator('#show-unmeasured')).toBeChecked()
  await page.locator('[data-plant=nek]').press('Enter')
  await expect(page.locator('dialog h1')).toContainText('Krško')
  await page.keyboard.press('Escape')
  await page.locator('.sources').click()
  await expect(page.locator('dialog')).toContainText('Some references are unavailable')
})

test('A malformed national series leaves the map available', async ({ page }) => {
  await page.route('**/data/*_production_by_source.csv', (r) =>
    r.fulfill({ body: 'broken,header' }),
  )
  await page.goto('/')
  await expect(page.locator('#national')).toContainText('could not be loaded')
  await page.locator('#show-heat').check()
  await expect(page.locator('.heat-follow input')).toBeDisabled()
  await expect(page.locator('.heat-scale')).toBeVisible()
})

test('The map can retry after essential geography fails', async ({ page }) => {
  await page.route('**/data/regions.geojson', (r) => r.fulfill({ status: 503 }), { times: 1 })
  await page.goto('/')
  await page.locator('main button').click()
  await expect(page.locator('.region').first()).toBeVisible()
})

test('Signed national production stays on the chart and suppresses misleading shares', async ({
  page,
}) => {
  const csv = readFileSync('data/2025_production_by_source.csv', 'utf8').trim().split(/\r?\n/)
  const last = csv[csv.length - 1].split(',')
  last[2] = '-200'
  await page.route('**/data/*_production_by_source.csv', (r) =>
    r.fulfill({ body: [csv[0], last.join(',')].join('\n') }),
  )
  await page.goto('/')
  await page.locator('.mix-scale').selectOption('hour')
  await page.locator('.mix-slider').press('End')
  await expect(page.locator('.mix-units button').first()).toBeDisabled()
  await expect(page.locator('.national-values li').first()).toContainText('-200.0 MW')
  await expect(page.locator('.national-grid')).toContainText('-200.0')
})

test('Zero and negative annual output are distinct from missing measurements', async ({ page }) => {
  for (const value of [0, -5]) {
    const body = `plant_id,year,energy_gwh,source\nnek,2026,${value},ELES\n`
    await page.route('**/data/reported_annual.csv', (route) => route.fulfill({ body }), {
      times: 1,
    })
    await page.goto('/')
    await page.locator('#show-heat').check()
    await expect(page.locator('.heat-scale')).toBeHidden()
    const info = page.locator('.heat-info')
    await expect(
      info.getByText(value ? 'Blue indicates net withdrawals.' : 'Yellow indicates 0.0 GWh.'),
    ).toBeVisible()
    await page.locator('[data-id=SI036]').dispatchEvent('pointerenter', { pointerType: 'mouse' })
    await expect(page.locator('main .tooltip')).toContainText(`${value.toFixed(1)} GWh`)
  }
})
