import { t, type Language } from '../i18n.ts'
import { button, el, get, languages } from '../ui.ts'

export interface DialogView {
  title(): string
  render(article: HTMLElement, signal: AbortSignal): void
  compact?: boolean
}

export type ShowDialog = (view: DialogView) => void

export function createDialog(change: (language: Language) => void) {
  const modal = get<HTMLDialogElement>('#modal')
  let current: DialogView | undefined
  let content: AbortController | undefined
  let opener: HTMLElement | SVGElement | null = null

  function clear() {
    content?.abort()
    current = undefined
    modal.replaceChildren()
  }

  modal.addEventListener('close', () => {
    // A previous close event may still be queued after a different view opens.
    if (modal.open || !current) return
    clear()
    if (opener?.isConnected) opener.focus({ preventScroll: true })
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
    view.render(article, content.signal)
  }

  return {
    show(view: DialogView) {
      if (current) clear()
      opener = document.activeElement as HTMLElement | SVGElement | null
      current = view
      render(view)
      modal.showModal()
      modal.scrollTop = 0
    },
    translate() {
      if (!modal.open || !current) return
      const scroll = modal.scrollTop
      render(current)
      modal.scrollTop = scroll
      modal
        .querySelector<HTMLButtonElement>('.languages [aria-pressed=true]')
        ?.focus({ preventScroll: true })
    },
    get open() {
      return modal.open
    },
  }
}
