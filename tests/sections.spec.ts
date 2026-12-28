import { expect, test } from '@playwright/test'

test('Exchange arrows follow the production year and survive translation', async ({ page }) => {
  await page.goto('/')
  const production = page.locator('.national-time')
  await expect(production).toContainText('2025')
  await page.locator('#show-flows').check()
  await expect(page.locator('.flow-key')).toBeVisible()
  await expect(page.locator('.flow-key select')).toHaveCount(0)
  const year = page.locator('#national .reporting-year select')
  await expect(year).toHaveValue('2025')
  for (const [value, country, reading] of [
    ['2024', 'austria', /2024.*7,700\.0 GWh.*614\.0 GWh/],
    ['2023', 'italy', /2023.*1,226\.0 GWh.*4,293\.0 GWh/],
    ['2022', 'hungary', /2022.*1,138\.0 GWh.*459\.0 GWh/],
  ] as const) {
    await year.selectOption(value)
    await expect(page.locator('.flow')).toHaveCount(4)
    const arrow = page.locator(`[data-country=${country}]`)
    await expect(arrow).toHaveAccessibleName(reading)
    await arrow.focus()
    const tooltip = page.locator('.map-page > .tooltip')
    await expect(tooltip).toBeVisible()
    await expect(tooltip).toHaveText(reading)
    await expect(production).toContainText(value)
  }
  await page.locator('header').getByText('SL', { exact: true }).click()
  await expect(year).toHaveValue('2022')
  await expect(page.locator('[data-country=croatia]')).toHaveAccessibleName(
    /2022.*3253,0 GWh.*3903,0 GWh/,
  )
  await page.locator('header').getByText('EN', { exact: true }).click()
  await page.locator('.sources').click()
  const directory = page.locator('.source-directory')
  await directory.getByText('Operating reports', { exact: true }).click()
  for (const [reportYear, pdfPage] of [
    [2022, 8],
    [2023, 9],
    [2024, 7],
  ]) {
    const report = directory.locator(`[data-group="reports-${reportYear}"]`)
    await report.locator('summary').click()
    const annualReport = report.getByRole('link', { name: 'ELES annual report', exact: true })
    await expect(annualReport).toHaveAttribute(
      'href',
      `https://www.eles.si/Portals/0/Documents/porocila/letna-porocila/Porocilo%20o%20obratovanju%20${reportYear}.pdf#page=${pdfPage}`,
    )
  }
})

test('Sections, dialogs and regional layers share the same selection', async ({ page }, info) => {
  await page.goto('/')
  await expect(page.locator('#filters select')).toHaveCount(1)
  await expect(
    page.locator('#national').getByRole('heading', { name: 'Production by source' }),
  ).toBeVisible()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Guide').click()
  await expect(page.locator('dialog ol li')).toHaveCount(5)
  await page.keyboard.press('Escape')
  const layers = page.getByRole('group', { name: 'Map layers' })
  const filters = await page.locator('#filters').boundingBox()
  const switches = await layers.boundingBox()
  if (!filters || !switches) throw Error('Missing map filters or switches')
  expect(switches.x).toBeGreaterThan(filters.x + filters.width)
  expect(switches.y).toBeCloseTo(filters.y, -1)
  await layers.getByRole('checkbox', { name: 'Production heatmap' }).check()
  await layers.getByRole('checkbox', { name: 'Imports and exports' }).check()
  await expect(layers.getByRole('checkbox')).toHaveCount(3)
  const flows = page.locator('.flow')
  await expect(flows).toHaveCount(4)
  await page.locator('[data-country=austria]').hover()
  await expect(page.locator('main .tooltip')).toContainText('7,049.0 GWh')
  await expect(page.locator('main .tooltip')).toContainText('961.0 GWh')
  if (process.env.IOI_SCREENSHOTS) await page.screenshot({ path: info.outputPath('layers.png') })
  await expect(page.locator('.heat-scale span').first()).toHaveText('0.0')
  const area = page.locator('[data-id=SI036]')
  const color = await area.evaluate((node) => getComputedStyle(node).fill)
  await page.locator('#national-chart-source').selectOption('veter')
  expect(await area.evaluate((node) => getComputedStyle(node).fill)).not.toBe(color)
  await page.locator('#national-chart-source').selectOption('')
  await page.locator('.region-picker summary').click()
  await page.locator('.region-menu input[value=SI036]').check()
  await button('Focus selection').click()
  await expect(page.locator('.pin:visible')).toHaveCount(7)
  await expect(button('Expand map')).toHaveCount(0)
  await expect(page.locator('header .theme')).toBeVisible()
  await expect(page.locator('.region-picker summary')).toHaveText('Posavska')
  await expect(page.locator('.region-picker summary')).toHaveClass(/filtered/)
  expect(Number(await page.locator('.zoom input').inputValue())).toBeGreaterThan(1)
  await page.locator('header').getByText('SL', { exact: true }).click()
  await expect(page.locator('[data-country=austria]')).toHaveAttribute(
    'aria-label',
    /Uvoz.*961,0 GWh/,
  )
  await page.setViewportSize({ width: 360, height: 740 })
  await button('Ponastavi zemljevid').click()
  await page.locator('[data-country=hungary]').click()
  await expect(page.locator('main .tooltip')).toContainText('Madžarska')
  await page.mouse.move(1, 1)
  if (process.env.IOI_SCREENSHOTS)
    await page.screenshot({ path: info.outputPath('mobile-layers.png') })
})

test('The chart filter distinguishes plants of the same type and resets the map', async ({
  page,
}) => {
  await page.goto('/')
  const chartSource = page.locator('#national-chart-source')
  await chartSource.selectOption('plin')
  await expect(page.locator('.pin:visible')).toHaveCount(4)
  await page.locator('[data-plant=te_tol]').press('Enter')
  await expect(page.locator('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await chartSource.selectOption('nafta')
  await expect(page.locator('#national aside')).toHaveCount(0)
  await expect(page.locator('.pin:visible')).toHaveCount(1)
  await expect(page.locator('[data-plant=teb]')).toBeVisible()
  await chartSource.selectOption('odpadki')
  await expect(page.locator('.pin:visible')).toHaveCount(0)
  await chartSource.selectOption('')
  await expect(page.locator('[data-plant=nek]')).toBeVisible()
})

test('Clicking a source band filters the power plants on the map', async ({ page }) => {
  await page.goto('/')
  const band = page.locator('.mix-layer[data-source=rjavi_premog_lignit]')
  await expect(band).toBeVisible()
  const point = await band.evaluate((layer) => {
    const box = layer.getBoundingClientRect()
    for (let x = box.left + 4; x < box.right; x += 4) {
      for (let y = box.top + 2; y < box.bottom; y += 2) {
        if (document.elementFromPoint(x, y) === layer) return { x, y }
      }
    }
    throw new Error('Coal generation band has no clickable area')
  })
  await page.mouse.click(point.x, point.y)
  await expect(page.locator('#national-chart-source')).toHaveValue('rjavi_premog_lignit')
  await expect(page.locator('.pin:visible')).toHaveCount(2)
  await expect(page.locator('[data-plant=tes]')).toBeVisible()
  await expect(page.locator('[data-plant=te_tol]')).toBeVisible()
  await page.locator('#national-chart-source').selectOption('')
  await page.getByRole('button', { name: 'Wind', exact: true }).press('Enter')
  await expect(page.locator('#national-chart-source')).toHaveValue('veter')
  await expect(page.locator('.pin:visible')).toHaveCount(2)
})

test('Opening plant profiles preserves the national source and local hour', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  const national = page.locator('#national')
  const chart = national.locator('.national-chart')
  const calendar = national.getByLabel('Date in Slovenia')
  const hour = national.getByRole('slider', { name: 'Hour in Slovenia' })
  const chartSource = national.getByLabel('Generation source', { exact: true })
  await expect(page.locator('#map')).toHaveCount(1)
  await expect(national.locator('.mix-overview svg')).toHaveCount(1)
  await page.locator('.chart-link').click()
  await expect(national.locator('h2')).toBeInViewport()
  await national.locator('.map-link').click()
  await expect(page.locator('.keyboard-select')).toBeInViewport()
  await national.getByLabel('Time scale').selectOption('hour')
  await calendar.fill('2025-07-14')
  await hour.focus()
  await hour.press('Home')
  for (let i = 0; i < 14; i++) await hour.press('ArrowRight')
  await expect(hour).toHaveAttribute('aria-valuetext', '14:00 UTC+02:00')
  await chartSource.selectOption('jedrska')
  await expect(chart.getByRole('heading')).toHaveText('Nuclear generation in Slovenia')
  await expect(page.locator('.pin:visible')).toHaveCount(1)
  await page.locator('[data-plant=nek]').press('Enter')
  await expect(page.locator('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-plant=nek]')).toBeFocused()
  await expect(page.locator('[data-label=nek]')).not.toHaveClass(/active|chosen/)
  await expect(chart.getByRole('heading')).toHaveText('Nuclear generation in Slovenia')
  await expect(chart.locator('.national-values li')).toHaveCount(1)
  await expect(hour).toHaveAttribute('aria-valuetext', '14:00 UTC+02:00')

  await chartSource.selectOption('veter')
  const wind = chart.locator('.national-values li')
  const windValue = await wind.textContent()
  await expect(page.locator('.pin:visible')).toHaveCount(2)
  await page.locator('[data-plant=razdrto]').press('Enter')
  await expect(page.locator('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-plant=razdrto]')).toBeFocused()
  await expect(page.locator('[data-label=razdrto]')).not.toHaveClass(/active|chosen/)
  await expect(national.locator('aside')).toHaveCount(0)
  await expect(chart.getByRole('heading')).toHaveText('Wind generation in Slovenia')
  await expect(wind).toHaveText(windValue ?? '')
  await expect(calendar).toHaveValue('2025-07-14')
  await expect(hour).toHaveAttribute('aria-valuetext', '14:00 UTC+02:00')
  expect(await national.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  )

  await calendar.fill('2025-10-26')
  await hour.press('Home')
  await hour.press('ArrowRight')
  await hour.press('ArrowRight')
  await expect(hour).toHaveAttribute('aria-valuetext', '02:00 UTC+02:00')
  await hour.press('ArrowRight')
  await expect(hour).toHaveAttribute('aria-valuetext', '02:00 UTC+01:00')
})

test('Electricity generation guide has navigable articles in both languages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await page.goto('/')
  const opener = page.getByRole('button', { name: 'Electricity generation', exact: true })
  await opener.click()

  const dialog = page.getByRole('dialog', { name: 'Electricity generation' })
  const articles = dialog.locator('.production-guide section')
  await expect(articles).toHaveCount(0)
  await expect(dialog.locator('.topic-cards button')).toHaveCount(6)
  await dialog.getByRole('button', { name: 'Pumped storage', exact: true }).click()
  const topic = page.getByRole('heading', { name: 'Pumped storage', exact: true })
  const heading = dialog.locator(topic)
  await expect(articles).toHaveCount(1)
  await expect(articles.locator('p')).toHaveCount(3)
  await expect(articles.locator('a').first()).toHaveAttribute('href', /^https:/)
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport()
  await expect(articles.filter({ has: topic })).toContainText('Avče')

  await dialog.getByRole('button', { name: 'SL', exact: true }).click()
  const translated = page.getByRole('dialog', { name: 'Proizvodnja elektrike' })
  await expect(translated.locator('section')).toContainText('Avče')
  await translated.locator('.all-topics').click()
  await expect(translated.getByRole('heading', { name: 'Vrste elektrarn' })).toBeVisible()
  expect(await translated.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: 'Proizvodnja elektrike', exact: true }),
  ).toBeFocused()
})

test('Panning past the map edge hides western plants and their clusters until they return', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#show-unmeasured').check()
  const west = page.locator('.cluster[data-members~=marof]:visible, .pin[data-plant=marof]:visible')
  const moste = page.locator('[data-label=moste]')
  await page.locator('.zoom input').fill('1.55')
  await expect(west).toHaveCount(1)
  await expect(moste).toBeVisible()

  const mapBox = await page.locator('#map').boundingBox()
  const plantBox = await page.locator('[data-plant=moste]').boundingBox()
  if (!mapBox || !plantBox) throw new Error('Missing map or western plant')
  const start = mapBox.x + mapBox.width / 2
  const distance = plantBox.x + plantBox.width - mapBox.x + 22
  const y = mapBox.y + mapBox.height * 0.58
  async function pan(from: number, to: number) {
    await page.mouse.move(from, y)
    await page.mouse.down()
    await page.mouse.move(to, y, { steps: 8 })
    await page.mouse.up()
  }

  await pan(start, start - distance)
  await expect(west).toHaveCount(0)
  await expect(moste).toBeHidden()
  await expect(page.locator('[data-plant=moste]')).toBeHidden()
  await expect(page.locator('[data-label=nek]')).toBeVisible()
  const lengths = await page
    .locator('.label:visible line, .cluster:visible line')
    .evaluateAll((lines) => lines.map((line) => (line as SVGLineElement).getTotalLength()))
  expect(Math.max(...lengths)).toBeLessThan(70)
  await pan(start - distance, start)
  await expect(west).toHaveCount(1)
  await expect(moste).toBeVisible()
})

test('River lines persist while nearby names make room for plants and each other', async ({
  page,
}) => {
  await page.goto('/')
  const names = page.locator('.river-labels text:visible')
  const tolminka = page.locator('.river-labels text', { hasText: /^Tolminka$/ })
  const stream = page.locator('.rivers path[data-river=Tolminka]')
  await expect(stream).toBeVisible()
  await expect(tolminka).toBeHidden()
  await expect(page.locator('.rivers path[data-river*=Zlatoličje]')).toBeVisible()
  await expect(page.locator('.rivers path[data-river*=Formin]')).toBeVisible()
  const path = await stream.getAttribute('d')

  async function checkSpacing() {
    const labels = await names.allTextContents()
    expect(new Set(labels).size).toBe(labels.length)
    const overlaps = await names.evaluateAll((elements) => {
      const obstacles = [...document.querySelectorAll('.pin circle, .label rect, .cluster rect')]
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.width)
      const boxes = elements.map((el) => el.getBoundingClientRect())
      const collides = (a: DOMRect, b: DOMRect, gap: number) =>
        a.left < b.right + gap &&
        a.right + gap > b.left &&
        a.top < b.bottom + gap &&
        a.bottom + gap > b.top
      return boxes.some(
        (box, i) =>
          boxes.slice(i + 1).some((other) => collides(box, other, 14)) ||
          obstacles.some((other) => collides(box, other, 0)),
      )
    })
    expect(overlaps).toBe(false)
  }

  await checkSpacing()
  await page.locator('#show-unmeasured').check()
  await page.selectOption('.keyboard-select', 'SI043')
  const cluster = page.locator('.cluster[data-members~=tolmin]:visible')
  await cluster.press('Enter')
  await page.locator('.zoom input').fill('7')
  await expect(tolminka).toBeVisible()
  await expect(names).toContainText(['Tolminka', 'Zadlaščica'])
  await checkSpacing()
  await page.getByRole('button', { name: 'Reset map' }).click()
  await expect(tolminka).toBeHidden()
  await expect(stream).toHaveAttribute('d', path ?? '')
  await expect(stream).toBeVisible()
  await checkSpacing()
  await page.setViewportSize({ width: 390, height: 780 })
  await page.selectOption('.keyboard-select', 'SI043')
  await expect(names).toContainText(['Soča'])
  await checkSpacing()
})

test('The map labels rivers and lists regions matching the active filters', async ({ page }) => {
  await page.goto('/')
  const regions = page.locator('.keyboard-select')
  await expect(regions.locator('option:not([hidden])')).toHaveText([
    'All regions',
    'Gorenjska',
    'Goriška',
    'Osrednjeslovenska',
    'Posavska',
    'Savinjska',
  ])
  await page.locator('#show-unmeasured').check()
  await expect(regions.locator('option[value=SI032]')).toHaveText('Podravska')
  await expect(page.locator('.river-labels text:visible')).toContainText(['Soča', 'Sava', 'Drava'])
  await expect(page.locator('#map image')).toHaveCount(0)
  await regions.selectOption('SI036')
  await page.locator('#national-chart-source').selectOption('jedrska')
  await expect(page.locator('.pin:visible')).toHaveCount(1)
  await expect(regions).toHaveValue('SI036')
  const posavska = page.locator('.region[data-id=SI036]')
  await posavska.dispatchEvent('click')
  await expect(regions).toHaveValue('')
  await expect(page.locator('.lifted')).not.toHaveAttribute('d')
  await expect(page.locator('.zoom input')).toHaveValue('1')
  await regions.selectOption('SI036')
  await regions.selectOption('')
  await expect(page.locator('.lifted')).not.toHaveAttribute('d')
  await expect(page.locator('.zoom input')).toHaveValue('1')
  await page.locator('.region[data-id=SI037]').dispatchEvent('click')
  await expect(page.locator('.lifted')).toHaveAttribute('d', /.+/)
  await regions.selectOption('')
  await expect(page.locator('.lifted')).not.toHaveAttribute('d')
})

test('Dragging stops at the fitted country bounds', async ({ page }) => {
  await page.goto('/')
  const country = page.locator('#map .country')
  await expect(country).toBeVisible()
  const fitted = await country.boundingBox()
  const viewport = await page.locator('#map').boundingBox()
  if (!fitted || !viewport) throw new Error('Missing map bounds')

  async function drag() {
    await page.mouse.move(viewport.width - 80, viewport.y + viewport.height - 70)
    await page.mouse.down()
    await page.mouse.move(480, viewport.y + 120, { steps: 4 })
    await page.mouse.up()
  }

  await drag()
  await expect.poll(async () => (await country.boundingBox())?.x).toBeCloseTo(fitted.x)

  await page.locator('.zoom input').fill('3')
  for (let i = 0; i < 4; i++) await drag()
  await expect
    .poll(async () => {
      const box = await country.boundingBox()
      return box && box.x + box.width
    })
    .toBeCloseTo(fitted.x + fitted.width)
  await expect
    .poll(async () => {
      const box = await country.boundingBox()
      return box && box.y + box.height
    })
    .toBeCloseTo(fitted.y + fitted.height)
})

test('The menu bar and plain sources link fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  const menu = page.locator('header')
  await expect(page.locator('.atlas-title')).toBeInViewport()
  await expect(menu.locator('h1, select')).toHaveCount(0)
  for (const name of ['Dark mode', 'Guide', 'Electricity generation', 'SL']) {
    await expect(menu.getByRole('button', { name, exact: true })).toBeInViewport()
  }
  const layers = page.getByRole('group', { name: 'Map layers' })
  await expect(layers).toBeInViewport()
  await expect(layers.getByRole('checkbox')).toHaveCount(3)
  const source = page.getByRole('contentinfo').getByRole('button', { name: 'Data sources' })
  await expect(source).toBeInViewport()
  await expect(source).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await source.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(source).toBeFocused()
})

test('Slovenian month selection follows the chart and slider in stacked view', async ({ page }) => {
  await page.setViewportSize({ width: 680, height: 860 })
  await page.goto('/')
  await page.locator('header').getByText('SL', { exact: true }).click()
  await page.locator('.chart-link').click()
  const mix = page.locator('#national')
  await mix.locator('.reporting-year select').selectOption('2024')
  await expect(mix.locator('.mix-range')).toHaveText('Slovenija, jan.–dec. 2024')
  const cursor = mix.locator('.national-cursor')
  const december = await cursor.getAttribute('transform')
  await mix.locator('.mix-slider').press('ArrowLeft')
  await expect(mix.locator('.national-time')).toHaveText('nov. 2024')
  await expect(mix.locator('.mix-slider')).toHaveCSS('--progress', /^90\.90.*%$/)
  await expect(mix.locator('.mix-ticks .selected')).toHaveText('N')
  expect(await cursor.getAttribute('transform')).not.toBe(december)
  await expect(mix.locator('.mix-current')).toHaveText(/[0-9],[0-9] GWh/)
  await mix.locator('#national-chart-source').selectOption('jedrska')
  await expect(mix.locator('#national-chart-source')).toHaveClass(/filtered/)
  await expect(mix.locator('.mix-ticks .selected')).toHaveText('N')
  if (process.env.IOI_SCREENSHOTS)
    await page.screenshot({ path: test.info().outputPath('stacked-sl.png') })
  await mix.locator('.mix-plot').hover({ position: { x: 38, y: 50 } })
  await expect(mix.locator('.national-time')).toHaveText('jan. 2024')
  await expect(mix.locator('.mix-slider')).toHaveCSS('--progress', '0%')
  await expect(mix.locator('.mix-ticks span').first()).toHaveClass(/selected/)
})

test('The mix switches time scales and units and reports incomplete local days', async ({
  page,
}) => {
  await page.goto('/')
  const mix = page.locator('#national')
  const scale = mix.getByLabel('Time scale')
  const date = mix.getByLabel('Date in Slovenia')
  const slider = mix.getByRole('slider')
  await expect(scale).toHaveValue('month')
  await expect(mix.getByRole('heading', { name: 'Monthly electricity mix' })).toBeVisible()
  await expect(mix.locator('.mix-ticks span')).toHaveText('J F M A M J J A S O N D'.split(' '))
  await expect(slider).toHaveAttribute('aria-valuetext', 'December 2025')
  await expect(mix.getByLabel('Generation source', { exact: true })).toHaveValue('')
  await expect(mix.getByRole('button', { name: 'GWh', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.keyboard-select')).toHaveValue('')
  await expect(page.locator('.map-options input:checked')).toHaveCount(0)
  await scale.selectOption('day')
  await expect(scale).toHaveValue('day')
  await expect(mix.getByRole('heading', { name: 'Daily electricity mix' })).toBeVisible()
  await expect(slider).toHaveAttribute('aria-valuetext', '31 December 2025')
  await expect(mix.locator('.national-values li')).toHaveCount(10)
  await expect(mix.locator('.national-values li').first()).toContainText('16.9 GWh')
  await expect(mix.locator('.national-grid text').first()).toHaveText('0.0')
  await mix.getByRole('button', { name: 'Share of national generation' }).click()
  await expect(mix.locator('.national-values li').first()).toContainText('%')
  await date.fill('2025-10-26')
  await expect(mix.locator('.national-chart > .national-note')).toBeHidden()
  await expect(mix.locator('.mix-plot pattern')).toHaveCount(0)
  await mix.getByRole('button', { name: 'GWh', exact: true }).click()
  await expect(
    mix.locator('.national-values li').filter({ hasText: 'Run-of-river hydro' }),
  ).toContainText('12.3 GWh')
  await scale.selectOption('month')
  await expect(mix.getByRole('heading', { name: 'Monthly electricity mix' })).toBeVisible()
  const monthTicks = mix.locator('.mix-ticks span')
  await expect(monthTicks).toHaveText('J F M A M J J A S O N D'.split(' '))
  await page.locator('header').getByText('SL', { exact: true }).click()
  await expect(monthTicks).toHaveText('J F M A M J J A S O N D'.split(' '))
  await page.locator('header').getByText('EN', { exact: true }).click()
  await expect(slider).toHaveAttribute('aria-valuetext', 'October 2025')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuetext', 'September 2025')
  await mix.getByRole('button', { name: 'Go to latest period' }).click()
  await expect(slider).toHaveAttribute('aria-valuetext', 'December 2025')
  await expect(mix).not.toContainText('2025_production_by_source.csv')
  await page.getByRole('button', { name: 'Data sources' }).click()
  const methods = page.locator('[data-group=production-mix]')
  await methods.locator('summary').click()
  await expect(methods.getByText('labels an incomplete mix as a partial total', { exact: false })).toBeVisible()
  await expect(methods.getByText('Domestic generation only.', { exact: false })).toBeVisible()
  await expect(methods.getByText('monthly totals from ENTSO-E', { exact: false })).toBeVisible()
})

test('Reporting year keeps the date and source and loads only the selected hourly files', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const requests: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await page.goto('/')
  const mix = page.locator('#national')
  const timeline = mix.locator('.mix-timeline')
  const year = timeline.getByRole('combobox', { name: 'Year', exact: true })
  const scale = timeline.getByLabel('Time scale')
  const date = mix.getByLabel('Date in Slovenia')
  const source = mix.getByLabel('Generation source', { exact: true })
  await expect(year).toHaveValue('2025')
  await expect(page.locator('.map-tools').getByRole('combobox', { name: 'Year' })).toHaveCount(0)
  expect(requests.some((url) => url.includes('/2024_'))).toBe(false)
  await scale.selectOption('day')
  await date.fill('2025-03-16')
  await source.selectOption('nafta')
  await year.focus()
  await year.press('ArrowDown')
  await expect(year).toHaveValue('2024')
  await expect(date).toHaveValue('2024-03-16')
  await expect(source).toHaveValue('nafta')
  await expect(mix.locator('.national-chart > .national-note')).toBeHidden()
  expect(requests).toContain('/data/2024_production_by_source.csv')
  expect(requests).toContain('/data/2024_plant_hourly.csv')
  expect(requests.some((url) => url.includes('/2023_'))).toBe(false)

  await source.selectOption('')
  await expect(mix).toContainText('Partial total')
  await expect(mix.locator('.national-values li').first()).toContainText('GWh')
  await scale.selectOption('month')
  await expect(mix.locator('.national-chart > .national-note')).toBeHidden()
  await expect(mix).not.toContainText('Partial total')

  await page.locator('[data-plant="se_siska"]').press('Enter')
  const dialog = page.locator('dialog')
  await expect(dialog).toContainText('Only the annual total is available for 2024.')
  const plantYear = dialog.locator('.chart-tools').getByRole('combobox', { name: 'Year', exact: true })
  await expect(plantYear).toHaveValue('2024')
  await plantYear.selectOption('2022')
  await expect(dialog).toContainText('Only the annual total is available for 2022.')
  await expect(plantYear).toBeFocused()
  await plantYear.selectOption('2024')
  await expect(dialog).toContainText('Only the annual total is available for 2024.')
  await page.keyboard.press('Escape')
  await expect(year).toHaveValue('2024')
  await page.getByRole('button', { name: 'Data sources' }).click()
  await dialog.locator('[data-group="operators"] > summary').click()
  await expect(dialog.locator('a[href$="letno_porocilo_enlj_2024.pdf#page=48"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await scale.selectOption('day')
  await date.fill('2024-02-29')
  await year.selectOption('2023')
  await expect(date).toHaveValue('2023-02-28')
  await page.locator('[data-plant="nek"]').press('Enter')
  await dialog.getByRole('button', { name: 'Monthly', exact: true }).click()
  await dialog.locator('[data-key="2023-10"]').click()
  await dialog.locator('[data-key="2023-10-26"]').click()
  await plantYear.selectOption('2024')
  await expect(dialog.getByRole('button', { name: 'Hourly', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(dialog.getByRole('slider', { name: 'Day' })).toHaveAttribute(
    'aria-valuetext',
    '26 October 2024',
  )
  await page.keyboard.press('Escape')
  await expect(year).toHaveValue('2024')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('Solar output keeps its vertical scale across winter and summer periods', async ({ page }) => {
  await page.goto('/')
  const mix = page.locator('#national')
  const scale = mix.getByLabel('Time scale')
  const date = mix.getByLabel('Date in Slovenia')
  const axis = mix.locator('.national-grid .tick text')
  const peak = () =>
    mix.locator('.national-line').first().evaluate((line: SVGPathElement) => line.getBBox().y)
  await mix.getByLabel('Generation source', { exact: true }).selectOption('sonce')
  const fill = mix.locator('.national-area')
  await expect(fill).toBeVisible()
  expect(await fill.getAttribute('fill')).toBe(await mix.locator('.national-line').getAttribute('stroke'))

  await scale.selectOption('hour')
  await date.fill('2025-01-15')
  const hourlyTicks = await axis.allTextContents()
  expect(hourlyTicks.length).toBeGreaterThan(1)
  const winterPeak = await peak()
  await date.fill('2025-07-15')
  await expect(axis).toHaveText(hourlyTicks)
  expect(await peak()).toBeLessThan(winterPeak)

  await scale.selectOption('day')
  const dailyTicks = await axis.allTextContents()
  expect(dailyTicks.length).toBeGreaterThan(1)
  await date.fill('2025-01-15')
  await expect(axis).toHaveText(dailyTicks)
})

test('Source groups expand and region output follows the same filters as the dots', async ({
  page,
}) => {
  await page.goto('/')
  const region = page.locator('[data-id=SI032]')
  const tooltip = page.locator('main .tooltip')
  const hover = () => region.dispatchEvent('pointerenter', { pointerType: 'mouse' })
  await hover()
  await expect(tooltip).toContainText('No plants match')
  await page.locator('#show-unmeasured').check()
  await hover()
  await expect(tooltip).toContainText('Mapped plants 5')
  const cluster = page.locator('.cluster:visible').first()
  await expect(cluster).toHaveAccessibleName(/plants: \d+/)
  await expect(cluster.locator('svg')).toBeVisible()
  await cluster.press('Enter')
  await expect(page.locator('.zoom input')).toHaveValue('2.5')
  await page.getByRole('button', { name: 'Reset map' }).click()
  await page.locator('#show-heat').check()
  await page.locator('#national-chart-source').selectOption('jedrska')
  await expect(page.locator('.cluster')).toHaveCount(0)
  await expect(page.locator('.region[style*="fill"]')).toHaveCount(1)
  await page.locator('[data-id=SI036]').dispatchEvent('pointerenter', { pointerType: 'mouse' })
  await expect(tooltip).toContainText('Mapped plants 1')
  await expect(tooltip).toContainText('NEK')
  await page.locator('[data-id=SI037]').dispatchEvent('click')
  await expect(page.locator('.heat-scale')).toBeHidden()
})

test('Zoomed layouts keep controls separate and leave browser zoom available', async ({ page }) => {
  await page.goto('/')
  await page.locator('#show-heat').check()
  await page.locator('#show-flows').check()
  await page.locator('#show-unmeasured').check()
  await page.locator('header').getByText('SL', { exact: true }).click()
  for (const [width, height] of [
    [1920, 1080],
    [1024, 576],
    [900, 500],
    [768, 432],
    [610, 380],
    [390, 740],
    [320, 520],
  ]) {
    await page.setViewportSize({ width, height })
    const title = await page.locator('.atlas-title').boundingBox()
    const nav = await page.locator('.map-tools-nav').boundingBox()
    const settings = await page.locator('.settings').boundingBox()
    if (!title || !nav || !settings) throw Error('Missing header controls')
    expect(title.x).toBeLessThanOrEqual(36)
    await expect(page.locator('.atlas-title')).toHaveCSS('text-align', 'left')
    if (width >= 610) expect(title.x + title.width).toBeLessThan(nav.x)
    expect(nav.x + nav.width).toBeLessThan(settings.x)
    const collisions = await page.evaluate(() => {
      const controls = [
        ...document.querySelectorAll(
          '.map-options, #filters, .map-source, #navigation, #compass, .heat-legend, .flow-key, .chart-link, .sources, .map-credit',
        ),
      ]
      const boxes = controls.map((el) => el.getBoundingClientRect())
      return controls
        .filter((_, i) => {
          const a = boxes[i]
          if (!a.width) return false
          return (
            a.left < 0 ||
            a.right > innerWidth ||
            boxes.some(
              (b, j) =>
                i !== j &&
                b.width &&
                a.left < b.right &&
                b.left < a.right &&
                a.top < b.bottom &&
                b.top < a.bottom,
            )
          )
        })
        .map((el) => el.id || el.className)
    })
    expect(collisions, String(width)).toEqual([])
    expect(
      await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth),
      String(width),
    ).toBe(true)
  }
  const allowed = await page
    .locator('#map')
    .evaluate((el) =>
      el.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -120, cancelable: true })),
    )
  expect(allowed).toBe(true)
})

test.describe('Phone exploration', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('Every individual marker has a label and both wind plants have Slovenian details', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('#show-unmeasured').check()
    for (const width of [320, 375, 768, 1366]) {
      await page.setViewportSize({ width, height: 812 })
      await expect
        .poll(async () =>
          page.locator('#map').evaluate((map) => {
            const ids = (selector: string, key: string) =>
              Array.from(map.querySelectorAll(selector))
                .filter((node) => node.getClientRects().length)
                .map((node) => node.getAttribute(key))
            const labels = new Set(ids('.label', 'data-label'))
            return ids('.pin', 'data-plant').filter((id) => !labels.has(id))
          }),
        )
        .toEqual([])
    }
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('header').getByText('SL', { exact: true }).tap()
    await page.locator('.map-source').selectOption('veter')
    await expect(page.locator('#national-chart-source')).toHaveValue('veter')
    for (const id of ['razdrto', 'dolenja_vas']) {
      await page.locator(`[data-label="${id}"] text`).tap()
      await expect(page.locator('dialog dd').getByText('Veter', { exact: true })).toBeVisible()
      await expect(page.locator('dialog')).not.toContainText(/Wind|First operation|The marker/)
      await page.locator('dialog .dismiss').tap()
    }
  })

  test('One finger scrolls the overview and a pinch zooms the map', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.pin:visible').first()).toBeVisible()
    const client = await page.context().newCDPSession(page)
    for (const y of [500, 460, 420, 380, 340]) {
      await client.send('Input.dispatchTouchEvent', {
        type: y === 500 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x: 180, y }],
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.locator('main').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await page.locator('main').evaluate((el) => (el.scrollTop = 0))
    for (const span of [40, 60, 80, 100]) {
      await client.send('Input.dispatchTouchEvent', {
        type: span === 40 ? 'touchStart' : 'touchMove',
        touchPoints: [
          { x: 180 - span, y: 380 },
          { x: 180 + span, y: 380 },
        ],
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect
      .poll(async () => Number(await page.locator('.zoom input').inputValue()))
      .toBeGreaterThan(1)
  })

  test('Scrubbing and stepping change the period without filtering the source', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('.chart-link').tap()
    const slider = page.locator('.mix-slider')
    const last = Number(await slider.inputValue())
    await page.getByRole('button', { name: 'Previous period' }).tap()
    await expect(slider).toHaveValue(String(last - 1))
    const chart = page.locator('.mix-plot svg')
    const box = await chart.boundingBox()
    if (!box) throw Error('Missing chart')
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + x, y: box.y + 120 }],
      })
    await touch('touchStart', 40)
    const start = await page.locator('.national-time').textContent()
    for (let x = 50; x <= 180; x += 10) await touch('touchMove', x)
    await touch('touchEnd', 180)
    await expect(page.locator('.national-time')).not.toHaveText(start ?? '')
    await expect(page.locator('#national-chart-source')).toHaveValue('')
  })

  test('Tapping a source value filters the chart and map', async ({ page }) => {
    await page.goto('/')
    await page.locator('.chart-link').tap()
    await page.getByLabel('Time scale').selectOption('day')
    const chart = page.locator('.mix-plot svg')
    const row = page.locator('.national-values li').filter({ hasText: 'Wind' })
    await row.tap({ position: { x: 240, y: 24 } })
    await expect(page.locator('.map-source')).toHaveValue('veter')
    await expect(chart).toBeInViewport()
    await expect(page.locator('.mix-current')).toContainText('MWh')
    await page.locator('.map-link').tap()
    await expect(page.locator('.map-source')).toBeInViewport()
  })

  test('Day buttons cross chart windows and preserve the local hour', async ({ page }) => {
    await page.goto('/')
    await page.locator('.chart-link').tap()
    const scale = page.locator('.mix-scale')
    const calendar = page.locator('.mix-date input')
    const slider = page.locator('.mix-slider')
    const previous = page.getByRole('button', { name: 'Previous period' })
    const next = page.getByRole('button', { name: 'Next period' })
    await scale.selectOption('hour')
    await calendar.fill('2025-03-29')
    await slider.press('Home')
    for (let i = 0; i < 14; i += 1) await slider.press('ArrowRight')
    await scale.selectOption('day')
    await next.tap()
    await expect(calendar).toHaveValue('2025-03-30')
    await scale.selectOption('hour')
    await expect(slider).toHaveAttribute('aria-valuetext', '14:00 UTC+02:00')
    await scale.selectOption('day')
    await next.tap()
    await expect(calendar).toHaveValue('2025-03-31')
    await next.tap()
    await expect(calendar).toHaveValue('2025-04-01')
    await previous.tap()
    await expect(calendar).toHaveValue('2025-03-31')
  })

  test('Labels and dots stay separate on a narrow phone with all layers enabled', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    for (const id of ['show-unmeasured', 'show-heat', 'show-flows']) {
      await page.locator(`#${id}`).check()
    }
    const labelsAndDots = page.locator(
      '.label:visible rect, .pin:visible circle, .cluster:visible rect',
    )
    await expect
      .poll(() =>
        labelsAndDots.evaluateAll((elements) => {
          const boxes = elements.map((node) => node.getBoundingClientRect())
          return boxes.some((a, i) =>
            boxes
              .slice(i + 1)
              .some(
                (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
              ),
          )
        }),
      )
      .toBe(false)
  })

  test('Mobile heatmap legend opens on demand and shows intermediate values', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    await page.locator('#show-heat').check()
    const toggle = page.getByRole('button', { name: 'Legend', exact: true })
    const panel = page.locator('#heatmap-legend')
    const slider = page.getByRole('slider', { name: 'Map zoom' })
    const zoomBox = await slider.boundingBox()
    const compass = await page.locator('#compass').boundingBox()
    if (!zoomBox || !compass) throw Error('Missing map navigation')
    expect(zoomBox.height).toBeGreaterThan(zoomBox.width)
    expect(zoomBox.y).toBeGreaterThan(compass.y + compass.height)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(panel).toBeHidden()
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(panel).toBeVisible()
    const labels = await panel.locator('.heat-tick:visible').allTextContents()
    expect(labels).toHaveLength(5)
    const values = labels.map((label) => Number(label.replaceAll(',', '')))
    // Both the maximum and its intermediate ticks are rounded for display.
    for (const [i, value] of values.entries()) {
      expect(Math.abs(value - (i * values[4]) / 4)).toBeLessThan(0.1)
    }
    expect(values[1]).toBeGreaterThan(0)
    expect(values[3]).toBeLessThan(values[4])
    await panel.getByLabel('Follow chart').check()
    await expect(panel).toContainText('GWh')
    await toggle.tap()
    await expect(panel).toBeHidden()
    await toggle.tap()
    await expect(panel.getByLabel('Follow chart')).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(toggle).toBeFocused()
  })
})

test('Heatmap comparisons preserve a reference scale and follow the chart on request', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#show-heat').check()
  const west = page.locator('[data-id=SI043]')
  const east = page.locator('[data-id=SI036]')
  const trigger = page.locator('.region-picker summary')
  const color = () => west.evaluate((node: SVGPathElement) => node.style.fill)
  const initial = await color()
  expect(initial).not.toBe('')
  await west.dispatchEvent('click')
  expect(await color()).toBe(initial)
  await expect(trigger).toHaveText('Goriška')
  await trigger.click()
  await page.locator('.region-menu input[value=SI036]').check()
  await expect(trigger).toHaveText('Regions (2)')
  await page.keyboard.press('Escape')
  await expect(trigger).toHaveText('Regions (2)')
  await expect(page.locator('.region[style*="fill"]')).toHaveCount(2)
  await page.getByLabel('Follow chart').check()
  await page.getByLabel('Time scale').selectOption('day')
  const legend = page.locator('.heat-legend')
  await expect(legend).toContainText('MWh')
  const date = page.locator('.heat-time')
  const latest = await date.textContent()
  await page.locator('.mix-plot svg').hover({ position: { x: 120, y: 80 } })
  await expect(date).not.toHaveText(latest ?? '')
  const day = await page.locator('.mix-date input').inputValue()
  await expect(date).toHaveText(
    new Date(day).toLocaleDateString('en-GB', {
      dateStyle: 'medium',
      timeZone: 'Europe/Ljubljana',
    }),
  )
  await page.locator('.mix-date input').fill('2025-01-01')
  await east.dispatchEvent('pointerenter', { pointerType: 'mouse' })
  await expect(page.locator('main .tooltip')).toContainText('16,848.6 MWh')
  const first = await date.textContent()
  const valueRow = await page.locator('.national-values li').first().elementHandle()
  const legendTime = await date.elementHandle()
  await page.locator('.mix-slider').press('ArrowRight')
  await expect(date).not.toHaveText(first ?? '')
  expect(await valueRow?.evaluate((node) => node.isConnected)).toBe(true)
  expect(await legendTime?.evaluate((node) => node.isConnected)).toBe(true)
  await page.locator('.mix-scale').selectOption('month')
  await expect(legend).toContainText('January 2025')
  await expect(legend).toContainText('(GWh)')
  await page.locator('.mix-scale').selectOption('hour')
  await expect(legend).toContainText('(MW)')
  await expect(legend).toContainText('UTC+01:00')
  await page.getByLabel('Follow chart').uncheck()
  await expect(date).toHaveText('2025')
  await expect(trigger).toHaveText('Regions (2)')
  const plot = await page.locator('.mix-plot svg').elementHandle()
  await west.dispatchEvent('click')
  await expect(trigger).toHaveText('Posavska')
  expect(await plot?.evaluate((node) => node.isConnected)).toBe(true)
})

test('The chart stays collapsed after resizing and restores its filter when reopened', async ({
  page,
}) => {
  await page.goto('/')
  const panel = page.locator('#national')
  const sources = panel.getByLabel('Generation source', { exact: true })
  await sources.selectOption('jedrska')
  const collapse = panel.getByRole('button', { name: 'Collapse production panel' })
  const expand = panel.getByRole('button', { name: 'Expand production panel' })
  const region = page.locator('.region[data-id=SI036]')
  const initial = await region.boundingBox()
  await collapse.click()
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(sources).toBeHidden()
  await expect.poll(async () => (await region.boundingBox())?.x).toBeLessThan(initial?.x ?? 0)
  await page.setViewportSize({ width: 390, height: 760 })
  await expect(expand).toBeVisible()
  await expect(sources).toBeHidden()
  await page.locator('.chart-link').click()
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')
  await expect(sources).toHaveValue('jedrska')
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')
  await expect(sources).toHaveValue('jedrska')
  await expect(page.getByRole('link', { name: 'Project on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/dejanjarc/ioi-project-f',
  )
})

test('Hover and focus isolate the same plant, connector and marker', async ({ page }) => {
  await page.goto('/')
  const pin = page.locator('[data-plant=spte_siska]')
  const label = page.locator('[data-label=spte_siska]')
  const other = page.locator('[data-label=se_siska]')
  for (const [theme, target] of [
    ['light', label.locator('text')],
    ['dark', pin.locator('circle')],
  ] as const) {
    if (theme === 'dark') await page.locator('.theme').click()
    await target.hover()
    await expect(label.locator('.leader')).toHaveCSS('stroke-width', '2.5px')
    await expect(other).toHaveCSS('opacity', '0.35')
    await expect(pin).toHaveClass(/active/)
    await expect(page.locator('.plant-highlight use').last()).toHaveAttribute('href', '#dot-spte_siska')
    if (process.env.IOI_SCREENSHOTS)
      await page.screenshot({ path: test.info().outputPath(`map-hover-${theme}.png`) })
    await page.mouse.move(0, 0)
    await expect(other).toHaveCSS('opacity', '1')
  }
  for (const target of [label, pin]) {
    await target.focus()
    await expect(label).toHaveClass(/active/)
    await expect(other).toHaveCSS('opacity', '0.35')
    await target.blur()
    await expect(other).toHaveCSS('opacity', '1')
  }
})

test('Plant labels show their source colour in both themes and intensify on focus', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#national-chart-source').selectOption('jedrska')
  const label = page.locator('[data-label="nek"] rect')
  const pin = page.locator('[data-plant="nek"]')
  for (const theme of ['light', 'dark']) {
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const fill = await label.evaluate((node) => getComputedStyle(node).fill)
    await expect(label).toHaveCSS('stroke', 'rgb(38, 150, 83)')
    await pin.focus()
    await expect(label).not.toHaveCSS('fill', fill)
    await page.locator('header .theme').click()
  }
})
