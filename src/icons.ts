/**
 * Icon registration - must be imported FIRST before any UI components.
 *
 * Boot registers only the icons the app statically references
 * (`src/icons.generated.json`, produced by `scripts/build-icons.mjs`) - a few
 * hundred glyphs instead of the full Font Awesome 6 collections, which cost
 * ~1.5 MB of JSON parse on every cold start.
 *
 * The Matrx app schemas name icons at runtime (`utils/schemaIcons.ts`), so the
 * complete solid collection is still loaded - only on demand for a missing glyph - to keep those working offline.
 *
 * Icon naming convention for Nuxt UI:
 * - Use "i-fa6-solid:house" format (colon before icon name)
 * - The "i-" prefix is stripped by UIcon, resulting in "fa6-solid:house"
 */
import { addCollection, type IconifyJSON } from '@iconify/vue'

import subset from './icons.generated.json'

for (const collection of subset as unknown as IconifyJSON[]) {
  addCollection(collection)
}

let solid: Promise<void> | undefined
export function loadFullSolid() {
  return (solid ??= import('@iconify-json/fa6-solid/icons.json')
    .then((mod) => {
      addCollection(mod.default as IconifyJSON)
    })
    .catch((err) => {
      solid = undefined
      throw err
    }))
}
