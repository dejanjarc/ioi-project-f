import { t } from '../i18n.ts'
import { button, el, icon } from '../ui.ts'

/** In comparison mode, keep the menu open as regions are added or removed. */
export function regionPicker(
  parent: HTMLElement,
  signal: AbortSignal,
  names: Map<string, string>,
  selected: Set<string>,
  toggle: (id: string) => void,
  clear: () => void,
  focus: () => void,
) {
  const menu = el('details', 'region-picker')
  const trigger = el('summary')
  const caption = el('span')
  trigger.append(caption, icon('down'))
  const panel = el('div', 'region-menu')
  const list = el('div', 'region-list')
  list.role = 'group'
  const empty = el('p', 'muted')
  list.append(empty)
  const actions = el('div', 'region-actions')
  const reset = button('', () => {
    close()
    clear()
  })
  const fit = button('', () => {
    close()
    focus()
  })
  actions.append(reset, fit)
  panel.append(list, actions)
  menu.append(trigger, panel)
  parent.append(menu)

  function close() {
    menu.open = false
    trigger.focus({ preventScroll: true })
  }

  const inputs = new Map<string, HTMLInputElement>()
  for (const [id, name] of [...names].sort((a, b) => a[1].localeCompare(b[1], 'sl'))) {
    const label = el('label')
    const input = el('input')
    input.type = 'checkbox'
    input.value = id
    input.onchange = () => toggle(id)
    label.append(input, name)
    list.append(label)
    inputs.set(id, input)
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (menu.open && !menu.contains(event.target as Node)) menu.open = false
    },
    { signal },
  )
  menu.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget as Node)) menu.open = false
  })
  document.addEventListener(
    'keydown',
    (event) => {
      if (menu.open && event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    },
    { signal },
  )

  return (enabled: boolean, available: Set<string>) => {
    menu.hidden = !enabled
    if (!enabled) menu.open = false
    const ids = [...selected]
    trigger.classList.toggle('filtered', ids.length > 0)
    caption.textContent =
      ids.length === 0
        ? t('map.allRegions')
        : ids.length === 1
          ? (names.get(ids[0]) ?? '')
          : t('map.regionCount', { count: ids.length })
    trigger.title = ids.length ? ids.map((id) => names.get(id)).join(', ') : t('map.choose')
    list.setAttribute('aria-label', t('map.choose'))
    empty.hidden = available.size > 0
    empty.textContent = t('map.filtered')
    reset.textContent = t('map.allRegions')
    fit.textContent = t('map.focus')
    fit.disabled = reset.disabled = !ids.length
    for (const [id, input] of inputs) {
      input.checked = selected.has(id)
      const label = input.parentElement
      if (label) label.hidden = !available.has(id)
    }
  }
}
