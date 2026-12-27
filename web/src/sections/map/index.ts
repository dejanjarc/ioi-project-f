import './map.css'
import './plant.css'
import { productionGuide } from './production-guide.ts'
import { loadRegister, readAsset } from '../../app/assets.ts'
import type { Section } from '../../app/sections.ts'
import type { DialogView } from '../../app/dialog.ts'
import { t, type Language } from '../../i18n.ts'
import { createThemeSwitch } from '../../app/header.ts'
import type { ReportingYears } from '../../app/reporting-year.ts'
import { button, el, get, icon, languages } from '../../ui.ts'
import { exchanges, type HeatPeriod } from '../../map/layers.ts'
import { normalize } from '../../data.ts'
import { plantDetails } from '../../details.ts'
import { createMap } from '../../map/map.ts'
import { State } from '../../state.ts'
import template from './view.html?raw'

export interface MapSection extends Section {
  state: State
  container: HTMLElement
  setPeriod: (period?: HeatPeriod) => void
  loadYear: (year: number) => Promise<void>
}

const historicalHours = import.meta.glob<string>('../../../../data/*_plant_hourly.csv', {
  eager: true,
  import: 'default',
  query: '?url',
})

export default async function prepareMap(
  changeLanguage: (language: Language) => void,
  reportingYears: () => ReportingYears,
): Promise<MapSection> {
  let incomplete = false
  function unavailable(error: unknown) {
    incomplete = true
    console.warn('Plant measurements unavailable', error)
    return ''
  }

  const [points, regions, monthly, daily, neighbors, trade, annual] = await Promise.all([
    loadRegister(),
    readAsset(new URL('../../../../data/regions.geojson', import.meta.url)),
    readAsset(new URL('../../../../data/monthly.csv', import.meta.url)).catch(unavailable),
    readAsset(new URL('../../../../data/daily.csv', import.meta.url)).catch(unavailable),
    readAsset(new URL('../../../../data/neighbors.geojson', import.meta.url)),
    readAsset(new URL('../../../../data/exchanges.csv', import.meta.url))
      .then(exchanges)
      .catch((error) => {
        console.warn('Exchange data unavailable', error)
        return exchanges('')
      }),
    readAsset(new URL('../../../../data/reported_annual.csv', import.meta.url)).catch(unavailable),
  ])
  const data = normalize(
    points,
    JSON.parse(regions),
    monthly,
    daily,
    '',
    JSON.parse(neighbors),
    annual,
    unavailable,
  )
  const state = new State(data, data.years[0])
  const loaded = new Map<number, Promise<void>>()

  if (incomplete && !data.years.length) state.showUnmeasured = true
  const container = el('div', 'atlas-workspace')
  container.innerHTML = template
  let map: ReturnType<typeof createMap> | undefined
  return {
    loadYear(year) {
      const url =
        historicalHours[`../../../../data/${year}_plant_hourly.csv`] ??
        (year === 2025 ? new URL('../../../../data/hourly.csv', import.meta.url) : undefined)
      if (!url) return Promise.resolve()
      const cached = loaded.get(year)
      if (cached) return cached
      const request = readAsset(url).then(data.addHours).catch((error) => {
        loaded.delete(year)
        unavailable(error)
      })
      loaded.set(year, request)
      return request
    },
    setPeriod: (period) => map?.setPeriod(period),
    container,
    state,
    years: [...data.years, ...trade.keys()],
    mount(root, showDialog, signal) {
      const mastheadBar = el('div', 'atlas-header')
      const tools = el('header', 'map-tools')
      const navigation = el('div', 'map-tools-nav')
      const masthead = el('h1', 'atlas-title')
      const settings = el('div', 'settings')
      tools.append(navigation, settings)
      mastheadBar.append(masthead, tools)
      root.append(mastheadBar, container)
      const notice = el('div', 'muted')
      notice.role = 'status'
      mastheadBar.after(notice)
      map = createMap(container, signal, data, state, trade, (plant) => {
        showDialog(plantDetails(data, plant, reportingYears()))
      })
      const refresh = map.translate
      function mapGuide(): DialogView {
        return {
          compact: true,
          title: () => t('map.guide'),
          render(article) {
            const list = el('ol', 'instructions')
            for (const topic of ['first', 'second', 'third', 'fourth', 'fifth'])
              list.append(el('li', '', t(`map.guideText.${topic}`)))
            article.append(list)
          },
        }
      }
      const options = get('.map-options', container)
      const heat = get<HTMLInputElement>('#show-heat', options)
      const flows = get<HTMLInputElement>('#show-flows', options)
      const key = get('.flow-key', container)
      const exchangeYear = el('select')
      const years = [...trade.keys()].sort((a, b) => b - a)
      exchangeYear.append(...years.map((year) => new Option(String(year))))
      exchangeYear.onchange = () => {
        state.exchangeYear = Number(exchangeYear.value)
        refresh()
      }
      heat.onchange = () => {
        state.heat = heat.checked
        refresh()
      }
      flows.onchange = () => {
        state.flows = flows.checked
        key.hidden = !state.flows
        refresh()
      }
      const guide = button('', () => showDialog(mapGuide()))
      const book = button('', () => showDialog(productionGuide()))
      const theme = createThemeSwitch()
      navigation.append(guide, book)

      function update(year: number) {
        notice.hidden = !incomplete
        if (incomplete) notice.textContent = t('map.missingData')
        state.year = year
        root.setAttribute('aria-label', t('map.title'))
        masthead.textContent = t('ui.title')
        theme.translate()
        settings.replaceChildren(theme.theme, languages(changeLanguage))
        for (const [control, name] of [
          [guide, 'guide'],
          [book, 'book'],
        ] as const) {
          control.title = t(`map.${name}`)
          control.setAttribute('aria-label', control.title)
          control.replaceChildren(icon(name), el('span', '', control.title))
        }
        options.setAttribute('aria-label', t('map.layers'))
        get('label[for="show-heat"] span', options).textContent = t('map.heat')
        get('label[for="show-flows"] span', options).textContent = t('map.flows')
        state.exchangeYear ??= trade.has(year) ? year : years[0]
        exchangeYear.value = String(state.exchangeYear)
        exchangeYear.setAttribute('aria-label', [t('map.flows'), t('ui.year')].join(', '))
        flows.disabled = !trade.size
        flows.title = flows.disabled ? t('map.noTrade') : ''
        heat.checked = state.heat
        flows.checked = state.flows && !flows.disabled
        key.hidden = !state.flows || flows.disabled
        key.replaceChildren(
          el('span', 'imports', t('map.imports')),
          el('span', 'exports', t('map.exports')),
          exchangeYear,
        )
        refresh()
      }
      return update
    },
  }
}
