import { t, type Language } from '../i18n.ts'
import { button, el, get, languages } from '../ui.ts'

export interface DialogView {
  title(): string
  render(article: HTMLElement, signal: AbortSignal, navigate: ShowDialog): void
  compact?: boolean
}

export type ShowDialog = (view: DialogView) => void

export function createDialog(change: (language: Language) => void) {
  const modal = get<HTMLDialogElement>('#modal')
  let current: DialogView | undefined
  let parent: { view: DialogView; scroll: number } | undefined
  let content: AbortController | undefined
  let opener: HTMLElement | SVGElement | null = null

  function clear() {
    content?.abort()
    current = undefined
    parent = undefined
    modal.replaceChildren()
  }

  modal.addEventListener('close', () => {
    // A previous close event may still be queued after a different view opens.
    if (modal.open || !current) return
    clear()
    // Native dialogs usually restore focus before this queued event runs.
    if (document.activeElement === document.body && opener?.isConnected) {
      opener.focus({ preventScroll: true })
    }
    opener = null
  })
  modal.onclick = (event) => {
    if (event.target === modal) modal.close()
  }

  function render(view: DialogView) {
    content?.abort()
    content = new AbortController()
    const article = el('article')
    const bar = el('div', 'modal-bar')
    const close = button(t('ui.close'), () => modal.close(), 'dismiss', 'close')
    close.autofocus = true
    bar.append(el('strong', '', view.title()), languages(change), close)
    article.append(bar)
    modal.classList.toggle('compact', !!view.compact)
    modal.setAttribute('aria-label', view.title())
    modal.replaceChildren(article)
    if (parent) {
      const back = button(
        t('productionGuide.back', { plant: parent.view.title() }),
        returnToPlant,
        'return-plant',
        'back',
      )
      back.append(back.title)
      article.append(back)
    }
    view.render(article, content.signal, (next) => {
      parent = { view, scroll: modal.scrollTop }
      current = next
      render(next)
      modal.scrollTop = 0
      modal.querySelector<HTMLElement>('.return-plant')?.focus({ preventScroll: true })
    })
  }

  function returnToPlant() {
    if (!parent) return
    const { view, scroll } = parent
    parent = undefined
    current = view
    render(view)
    modal.scrollTop = scroll
    modal.querySelector<HTMLElement>('.read-more')?.focus({ preventScroll: true })
  }

  modal.addEventListener('cancel', (event) => {
    if (parent) {
      event.preventDefault()
      returnToPlant()
    }
  })

  return {
    show(view: DialogView) {
      if (current) clear()
      opener = document.activeElement as HTMLElement | SVGElement | null
      current = view
      render(view)
      modal.showModal()
      modal.scrollTop = 0
    },
    refresh(focusSelector: string) {
      if (!modal.open || !current) return
      if (!modal.querySelector(focusSelector)) return
      const scroll = modal.scrollTop
      render(current)
      modal.scrollTop = scroll
      modal.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true })
    },
    get open() {
      return modal.open
    },
  }
}
