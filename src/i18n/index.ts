import type { I18n, Lang } from '../data/types'

/** Interface text. Menu content translations live in the database (`i18n` columns). */
const STRINGS = {
  en: {
    all: 'All',
    search: 'Search dishes',
    bestseller: 'Bestseller',
    veg: 'Veg',
    non_veg: 'Non-veg',
    egg: 'Contains egg',
    vegan: 'Vegan',
    unavailable: 'Not available today',
    mins: 'min',
    serves: 'Serves',
    loading: 'Preparing the menu…',
    startupError: 'The menu could not start',
    retry: 'Try again',
    noResults: 'No dishes match your search',
    items: 'dishes',
    filterVeg: 'Veg only',
    filterNonVeg: 'Non-veg',
    filterBestseller: 'Bestsellers',
    filterMild: 'Mild',
    clearFilters: 'Clear filters',
    ingredients: 'Ingredients',
    allergens: 'Allergens',
    noAllergens: 'No common allergens',
    prepTime: 'Ready in',
    kcal: 'kcal',
    spice0: 'Not spicy',
    spice1: 'Mild',
    spice2: 'Medium',
    spice3: 'Hot',
    view3d: 'View in 3D',
    viewerHint: 'Drag to turn · Pinch to zoom',
    close: 'Close',
    next: 'Next',
    previous: 'Previous',
    tapToStart: 'Tap to view the menu',
    menu: 'Menu',
    allergenNote: 'Please tell your server about any allergies.',
  },
  hi: {
    all: 'सभी',
    search: 'व्यंजन खोजें',
    bestseller: 'बेस्टसेलर',
    veg: 'शाकाहारी',
    non_veg: 'मांसाहारी',
    egg: 'अंडा युक्त',
    vegan: 'वीगन',
    unavailable: 'आज उपलब्ध नहीं',
    mins: 'मिनट',
    serves: 'परोसता है',
    loading: 'मेन्यू तैयार हो रहा है…',
    startupError: 'मेन्यू शुरू नहीं हो सका',
    retry: 'फिर से कोशिश करें',
    noResults: 'कोई व्यंजन नहीं मिला',
    items: 'व्यंजन',
    filterVeg: 'सिर्फ़ शाकाहारी',
    filterNonVeg: 'मांसाहारी',
    filterBestseller: 'बेस्टसेलर',
    filterMild: 'कम तीखा',
    clearFilters: 'फ़िल्टर हटाएँ',
    ingredients: 'सामग्री',
    allergens: 'एलर्जी तत्व',
    noAllergens: 'कोई आम एलर्जी तत्व नहीं',
    prepTime: 'तैयार होने में',
    kcal: 'कैलोरी',
    spice0: 'तीखा नहीं',
    spice1: 'हल्का तीखा',
    spice2: 'मध्यम तीखा',
    spice3: 'बहुत तीखा',
    view3d: '3D में देखें',
    viewerHint: 'घुमाने के लिए खींचें · ज़ूम के लिए दो उंगलियाँ',
    close: 'बंद करें',
    next: 'अगला',
    previous: 'पिछला',
    tapToStart: 'मेन्यू देखने के लिए टैप करें',
    menu: 'मेन्यू',
    allergenNote: 'किसी भी एलर्जी के बारे में कृपया वेटर को बताएँ।',
  },
} satisfies Record<Lang, Record<string, string>>

export type StringKey = keyof (typeof STRINGS)['en']

export const t = (lang: Lang, key: StringKey): string => STRINGS[lang][key] ?? STRINGS.en[key]

/** Translated value of a content field, falling back to the base (English) value. */
export function tr<T extends { i18n: I18n }>(entity: T, field: keyof T & string, lang: Lang): string {
  const v = lang === 'en' ? undefined : entity.i18n[lang]?.[field]
  return v || String(entity[field] ?? '')
}

export const LANG_LABEL: Record<Lang, string> = { en: 'EN', hi: 'हिं' }
export const LANG_LABEL_LONG: Record<Lang, string> = { en: 'English', hi: 'हिंदी' }
