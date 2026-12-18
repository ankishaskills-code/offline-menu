import type { Diet } from '../data/types'

/** Standard Indian veg / non-veg square marks. */
export function DietMark({ diet, size = 18 }: { diet: Diet; size?: number }) {
  const color = diet === 'veg' || diet === 'vegan' ? 'var(--color-veg)' : diet === 'egg' ? '#e0a100' : 'var(--color-nonveg)'
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className="shrink-0">
      <rect x="1" y="1" width="18" height="18" rx="2" fill="#fff" stroke={color} strokeWidth="2" />
      {diet === 'non_veg' ? <path d="M10 4.5 L15.5 14.5 H4.5 Z" fill={color} /> : <circle cx="10" cy="10" r="5" fill={color} />}
    </svg>
  )
}

export function SpiceLevel({ level }: { level: number }) {
  if (!level) return null
  return (
    <span className="tracking-tight" aria-label={`Spice level ${level} of 3`}>
      {'🌶️'.repeat(level)}
    </span>
  )
}
