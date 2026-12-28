import type { Category } from './types'

/** Plain titles for each category (shared by screens and the case report). */
export const CATEGORY_TITLE: Record<Category, string> = {
  CRITICAL: 'Very high risk message',
  HIGH: 'High risk message',
  ELEVATED: 'Check this message before you act',
  CAUTION: 'Small warning sign',
  INSUFFICIENT: 'No warning signs found by the rules',
}
