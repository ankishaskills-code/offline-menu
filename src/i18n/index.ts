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
