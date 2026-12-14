import type { Section } from '../../app/sections.ts'
import { t } from '../../i18n.ts'

/** Load national observations by source here, independently of the plant register. */
export default async function prepareNational(): Promise<Section> {
  return {
    mount(root) {
      return () => root.setAttribute('aria-label', t('details.national'))
    },
  }
}
