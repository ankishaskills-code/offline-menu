export type Lang = 'en' | 'hi'
export type Diet = 'veg' | 'non_veg' | 'egg' | 'vegan'
export type I18n = Partial<Record<Lang, Record<string, string>>>

export interface Restaurant {
  name: string
  tagline: string
  logoAssetId: string | null
  coverAssetId: string | null
  primaryColor: string
  accentColor: string
  currencyCode: string
  currencySymbol: string
  welcomeTitle: string
  welcomeMessage: string
  address: string
  phone: string
  i18n: I18n
}

export interface Asset {
  id: string
  kind: 'image' | 'thumb' | 'model' | 'logo'
  storage: 'bundled' | 'device'
  relPath: string
  mime: string
  sizeBytes: number
  /** Smaller copy of a photo, for menu cards */
  thumbAssetId: string | null
}

export interface Category {
  id: string
  name: string
  description: string
  imageAssetId: string | null
  sortOrder: number
  isActive: boolean
  i18n: I18n
}

export interface Allergen {
  id: string
  name: string
  icon: string
  i18n: I18n
}

export interface Ingredient {
  name: string
  i18n: I18n
}

export interface ModelConfig {
  scale?: number
  yOffset?: number
  cameraDistance?: number
  rotationY?: number
  /** Rising steam: 0 off, 1 light, 2 medium, 3 strong */
  steam?: 0 | 1 | 2 | 3
}

export interface Offer {
  id: string
  label: string
  scope: 'items' | 'category' | 'all'
  itemKeys: string[]
  categoryId?: string
  kind: 'price' | 'percent'
  value: number
  days: number[]
  startDate?: string
  endDate?: string
  startTime?: string
  endTime?: string
  teaser: boolean
  isActive: boolean
  i18n: I18n
}

export interface Variant {
  id: string
  name: string
  priceMinor: number
  diet: Diet
  isAvailable: boolean
  i18n: I18n
}

export interface MenuItem {
  id: string
  categoryId: string
  name: string
  shortDesc: string
  description: string
  priceMinor: number
  diet: Diet
  spiceLevel: 0 | 1 | 2 | 3
  prepTimeMin: number | null
  serves: number | null
  calories: number | null
  isBestseller: boolean
  isAvailable: boolean
  isActive: boolean
  sortOrder: number
  thumbnailAssetId: string | null
  modelAssetId: string | null
  modelConfig: ModelConfig
  /** QR menu: movement of the photo when there is no 3D model */
  photoMotion?: 'zoom' | 'turn' | 'none'
  /** QR menu: varieties or sizes, each with its own price (none for an ordinary dish) */
  variants?: Variant[]
  i18n: I18n
  imageAssetIds: string[]
  ingredients: Ingredient[]
  allergenIds: string[]
}

export interface Menu {
  restaurant: Restaurant
  categories: Category[]
  items: MenuItem[]
  allergens: Allergen[]
  /** QR menu offers (discounts by day / date / time) */
  offers?: Offer[]
  assets: Record<string, Asset>
}
