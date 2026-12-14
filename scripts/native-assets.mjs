import { cp, rm } from 'node:fs/promises'
import { basename } from 'node:path'

const webOnly = new Set([
  '.assetsignore',
  '.well-known',
  '_headers',
  'social-card.png',
  'stats.html',
  'wrangler.json',
])
await rm('native-dist', { recursive: true, force: true })
await cp('dist', 'native-dist', { recursive: true, filter: (src) => !webOnly.has(basename(src)) })
