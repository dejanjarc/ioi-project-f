import './production-guide.css'
import type { DialogView } from '../../app/dialog.ts'
import type { Source } from '../../data.ts'
import { t } from '../../i18n.ts'
import { referenceLinks } from '../../sources.ts'
import { button, el } from '../../ui.ts'

const topics = {
  nuclear: ['nekHistory', 'agenElectricity'],
  hydro: ['selProfiles', 'agenElectricity'],
  pumped_storage: ['sengProfile', 'pumpedHydro'],
  thermal: ['tesHistory', 'Energetika Ljubljana', 'tebFuels'],
  solar: ['solarCells', 'agenElectricity'],
  wind: ['windTurbines', 'agenElectricity'],
} satisfies Partial<Record<Source, string[]>>

export const productionGuide: DialogView = {
  title: () => t('map.book'),
  render(article) {
    const guide = el('div', 'production-guide')
    const contents = el('nav')
    contents.setAttribute('aria-label', t('productionGuide.contents'))
    const items = el('ul')
    contents.append(el('h2', '', t('productionGuide.contents')), items)
    guide.append(el('p', '', t('productionGuide.intro')), contents)

    for (const [source, references] of Object.entries(topics)) {
      const section = el('section')
      const title = t(`sources.${source}.name`)
      const heading = el('h2', '', title)
      heading.tabIndex = -1
      section.append(heading)
      for (const paragraph of ['works', 'slovenia', 'impact']) {
        section.append(el('p', '', t(`productionGuide.${source}.${paragraph}`)))
      }

      const links = referenceLinks(references)
      if (links.length) {
        const list = el('ul', 'source-links')
        for (const link of links) {
          const item = el('li')
          item.append(link)
          list.append(item)
        }
        section.append(el('h3', '', t('productionGuide.references')), list)
      }

      const item = el('li')
      item.append(
        button(title, () => {
          heading.scrollIntoView({ block: 'start' })
          heading.focus({ preventScroll: true })
        }),
      )
      items.append(item)
      guide.append(section)
    }
    article.append(guide)
  },
}
