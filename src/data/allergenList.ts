import type { Allergen } from './types'

/** The 14 common allergens (same list the tablet database is seeded with in migration 1). */
export const ALLERGENS: Allergen[] = [
  { id: 'gluten', name: 'Gluten', icon: '🌾', i18n: { hi: { name: 'ग्लूटेन' } } },
  { id: 'crustaceans', name: 'Crustaceans', icon: '🦐', i18n: { hi: { name: 'क्रस्टेशियन' } } },
  { id: 'eggs', name: 'Eggs', icon: '🥚', i18n: { hi: { name: 'अंडा' } } },
  { id: 'fish', name: 'Fish', icon: '🐟', i18n: { hi: { name: 'मछली' } } },
  { id: 'peanuts', name: 'Peanuts', icon: '🥜', i18n: { hi: { name: 'मूंगफली' } } },
  { id: 'soy', name: 'Soy', icon: '🫘', i18n: { hi: { name: 'सोया' } } },
  { id: 'milk', name: 'Milk', icon: '🥛', i18n: { hi: { name: 'दूध' } } },
  { id: 'tree_nuts', name: 'Tree nuts', icon: '🌰', i18n: { hi: { name: 'मेवे' } } },
  { id: 'celery', name: 'Celery', icon: '🥬', i18n: { hi: { name: 'अजमोद' } } },
  { id: 'mustard', name: 'Mustard', icon: '🟡', i18n: { hi: { name: 'सरसों' } } },
  { id: 'sesame', name: 'Sesame', icon: '⚪', i18n: { hi: { name: 'तिल' } } },
  { id: 'sulphites', name: 'Sulphites', icon: '🧪', i18n: { hi: { name: 'सल्फाइट' } } },
  { id: 'lupin', name: 'Lupin', icon: '🌼', i18n: { hi: { name: 'ल्यूपिन' } } },
  { id: 'molluscs', name: 'Molluscs', icon: '🐚', i18n: { hi: { name: 'मोलस्क' } } },
]
