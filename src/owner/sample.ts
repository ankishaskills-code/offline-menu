import { MenuDataSchema } from '../data/menuData'
import { DEMO_MENU } from '../data/seed/demoMenu'
import { guestSiteUrl } from '../lib/cloud'
import type { DraftMenu } from './draft'

/**
 * The sample restaurant's dishes (photos + 3D models served with the site), to try the
 * dashboard or start from. The owner's own name and details are kept.
 */
export function sampleMenu(current: DraftMenu): DraftMenu {
  const abs = (p?: string) => (p ? new URL(p, guestSiteUrl()).href : p)
  const m = structuredClone(DEMO_MENU)
  for (const c of m.categories) c.image = abs(c.image)
  for (const i of m.items) {
    i.images = (i.images ?? []).map((p) => abs(p)!)
    i.model = abs(i.model)
  }
  const parsed = MenuDataSchema.parse(m)
  return { ...parsed, restaurant: current.restaurant }
}
