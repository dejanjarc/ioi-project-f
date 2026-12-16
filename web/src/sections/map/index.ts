import './map.css'
import './plant.css'
import { productionGuide } from './production-guide.ts'
import { loadRegister, readAsset } from '../../app/assets.ts'
import type { Section } from '../../app/sections.ts'
import type { DialogView } from '../../app/dialog.ts'
import { t } from '../../i18n.ts'
import { button, el, icon } from '../../ui.ts'
import { exchanges } from '../../map/layers.ts'
import { normalize } from '../../data.ts'
import { plantDetails } from '../../details.ts'
import { createMap } from '../../map/map.ts'
import { State } from '../../state.ts'
import template from './view.html?raw'

export default async function prepareMap(): Promise<Section> {
  const [points, regions, monthly, daily, hourly, neighbors, csv, annual] = await Promise.all([
    loadRegister(),
    readAsset(new URL('../../../../data/regions.geojson', import.meta.url)),
    readAsset(new URL('../../../../data/monthly.csv', import.meta.url)),
    readAsset(new URL('../../../../data/daily.csv', import.meta.url)),
    readAsset(new URL('../../../../data/hourly.csv', import.meta.url)),
    readAsset(new URL('../../../../data/neighbors.geojson', import.meta.url)),
    readAsset(new URL('../../../../data/exchanges.csv', import.meta.url)),
    readAsset(new URL('../../../../data/reported_annual.csv', import.meta.url)),
  ])
  const data = normalize(
    points,
    JSON.parse(regions),
    monthly,
    daily,
    hourly,
    JSON.parse(neighbors),
    annual,
  )
  const state = new State(data, data.years[0])

  const trade = exchanges(csv)
  return {
    years: [...data.years, ...trade.keys()],
    mount(root, showDialog, signal) {
      const tools = el('div', 'map-tools')
      const map = el('div', 'map-page')
      map.innerHTML = template
      root.append(tools, map)
      const refresh = createMap(map, signal, data, state, trade, (plant) =>
        showDialog(plantDetails(data, state.year, plant)),
      )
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
      const heat = button('', () => {
        state.heat = !state.heat
        update(state.year)
      })
      const flows = button('', () => {
        state.flows = !state.flows
        update(state.year)
      })
      const guide = button('', () => showDialog(mapGuide()))
      const book = button('', () => showDialog(productionGuide))
      const expand = button('', toggle, 'expand')
      const key = el('div', 'flow-key')
      tools.append(heat, flows, key, guide, book, expand)

      function toggle() {
        root.classList.toggle('fullscreen')
        resizeLabel()
      }
      function resizeLabel() {
        const large = root.classList.contains('fullscreen')
        expand.replaceChildren(icon(large ? 'shrink' : 'expand'))
        expand.title = t(large ? 'map.shrink' : 'map.expand')
        expand.setAttribute('aria-label', expand.title)
      }
      document.addEventListener(
        'keydown',
        (event) => {
          if (
            event.key === 'Escape' &&
            root.classList.contains('fullscreen') &&
            !document.querySelector('dialog[open]')
          ) {
            event.preventDefault()
            toggle()
            expand.focus()
          }
        },
        { capture: true, signal },
      )
      function update(year: number) {
        state.year = year
        root.setAttribute('aria-label', t('map.title'))
        for (const [control, name] of [
          [heat, 'heat'],
          [flows, 'flows'],
          [guide, 'guide'],
          [book, 'book'],
        ] as const) {
          control.title = t(`map.${name}`)
          control.setAttribute('aria-label', control.title)
          control.replaceChildren(icon(name), el('span', '', control.title))
        }
        flows.disabled = !trade.has(year)
        if (flows.disabled) flows.title = t('map.noTrade')
        heat.setAttribute('aria-pressed', String(state.heat))
        flows.setAttribute('aria-pressed', String(state.flows && !flows.disabled))
        key.hidden = !state.flows || flows.disabled
        key.replaceChildren(
          el('span', 'imports', t('map.imports')),
          el('span', 'exports', t('map.exports')),
        )
        resizeLabel()
        refresh()
      }
      return update
    },
  }
}
