import type { Lang } from '../data/types'

/** Interface text used only by the QR menu (the shared text is in src/i18n). */
const S = {
  en: {
    table: 'Table',
    seeOnTable: 'See it on your table',
    arPreparing: 'Getting AR ready…',
    arFailed: 'AR could not open on this phone',
    notFound: 'This menu is not available right now',
    notFoundHint: 'Please ask the staff for a printed menu.',
    loadFailed: 'The menu could not load. Check your internet and try again.',
    poweredBy: 'Digital 3D menu by',
    call: 'Call',
    turnHint: 'Tap a dish to see it in 3D',
    todaysOffers: 'Today’s offers',
    from: 'from',
    options: 'options',
    choose: 'Choose',
  },
  hi: {
    table: 'टेबल',
    seeOnTable: 'अपनी टेबल पर देखें',
    arPreparing: 'AR तैयार हो रहा है…',
    arFailed: 'इस फ़ोन पर AR नहीं खुल सका',
    notFound: 'यह मेन्यू अभी उपलब्ध नहीं है',
    notFoundHint: 'कृपया स्टाफ़ से छपा हुआ मेन्यू माँगें।',
    loadFailed: 'मेन्यू लोड नहीं हुआ। इंटरनेट जाँचें और फिर कोशिश करें।',
    poweredBy: 'डिजिटल 3D मेन्यू',
    call: 'कॉल करें',
    turnHint: 'किसी भी डिश को 3D में देखने के लिए टैप करें',
    todaysOffers: 'आज के ऑफ़र',
    from: 'से शुरू',
    options: 'विकल्प',
    choose: 'चुनें',
  },
} as const

export type GuestKey = keyof (typeof S)['en']
export const g = (lang: Lang, key: GuestKey): string => S[lang][key] ?? S.en[key]

/** Name of the platform shown in the footer. Change here when the product gets its final name. */
export const PLATFORM_NAME = 'Menu3D'
