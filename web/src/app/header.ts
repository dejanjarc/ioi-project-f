import { t } from '../i18n.ts'
import { button, icon } from '../ui.ts'

export function createThemeSwitch() {
  const root = document.documentElement
  const theme = button(
    '',
    () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem('theme', root.dataset.theme)
      } catch {}
      translate()
    },
    'theme',
  )
  function translate() {
    const dark = root.dataset.theme === 'dark'
    theme.title = t(dark ? 'ui.light' : 'ui.dark')
    theme.setAttribute('aria-label', theme.title)
    theme.replaceChildren(icon(dark ? 'sun' : 'moon'))
  }
  return { theme, translate }
}
