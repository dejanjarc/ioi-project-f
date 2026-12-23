import './production-guide.css'
import type { DialogView } from '../../app/dialog.ts'
import { colors, type Source } from '../../data.ts'
import { t } from '../../i18n.ts'
import { illustration } from '../../illustration.ts'
import { referenceLinks } from '../../sources.ts'
import { button, el, icon } from '../../ui.ts'

const topics = {
  nuclear: ['nekHistory', 'agenElectricity'],
  hydro: ['selProfiles', 'smallHydro', 'agenElectricity'],
  pumped_storage: ['sengProfile', 'pumpedHydro'],
  thermal: ['tesHistory', 'Energetika Ljubljana', 'tebFuels'],
  solar: ['solarCells', 'agenElectricity'],
  wind: ['windTurbines', 'agenElectricity'],
} satisfies Partial<Record<Source, string[]>>

type Topic = keyof typeof topics

/** Preserve the reader's topic when switching languages. */
export function productionGuide(initial?: Source): DialogView {
  let selected = initial && Object.hasOwn(topics, initial) ? (initial as Topic) : undefined
  return {
    title: () => t('map.book'),
    render(article) {
      const guide = el('div', 'production-guide')
      article.append(guide)
      function choose(source?: Topic) {
        const previous = selected
        selected = source
        draw()
        const focus = source ? 'h2' : `[data-topic="${previous}"]`
        guide.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
        const modal = article.closest('dialog')
        if (modal) modal.scrollTop = 0
      }

      function draw() {
        const contents = t('productionGuide.contents')
        guide.replaceChildren()
        const nav = el('nav')
        nav.setAttribute('aria-label', contents)
        if (!selected) {
          guide.append(el('h2', '', contents), el('p', '', t('productionGuide.intro')))
        } else {
          const all = button(contents, () => choose(), 'all-topics', 'layers')
          all.append(contents)
          nav.append(all)
        }
        nav.className = selected ? 'topic-strip' : 'topic-cards'
        for (const source of Object.keys(topics) as Topic[]) {
          const name = t(`sources.${source}.name`)
          const card = button('', () => choose(source))
          card.style.setProperty('--source', colors[source])
          card.dataset.topic = source
          if (!selected) card.append(illustration({ source_type: source, name }))
          else card.setAttribute('aria-pressed', String(selected === source))
          const caption = el('span', '', name)
          caption.prepend(icon(source))
          card.append(caption)
          if (!selected) caption.append(icon('arrow'))
          nav.append(card)
        }
        guide.append(nav)
        if (!selected) return
        const section = el('section')
        const heading = el('h2', '', t(`sources.${selected}.name`))
        heading.tabIndex = -1
        section.append(heading)
        for (const paragraph of ['works', 'slovenia', 'impact']) {
          section.append(el('p', '', t(`productionGuide.${selected}.${paragraph}`)))
        }
        const links = referenceLinks(topics[selected])
        if (links.length) {
          const list = el('ul', 'source-links')
          for (const link of links) {
            const item = el('li')
            item.append(link)
            list.append(item)
          }
          section.append(el('h3', '', t('productionGuide.references')), list)
        }
        guide.append(section)
      }
      draw()
    },
  }
}
