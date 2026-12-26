import { describe, expect, it } from 'vitest'
import { isHindi, toHindiName } from './hindiName'

describe('Hindi names from English', () => {
  it('menu words are spelled the way Indian menus print them (not translated)', () => {
    const cases: [string, string][] = [
      ['Butter Chicken', 'बटर चिकन'],
      ['Paneer Butter Masala', 'पनीर बटर मसाला'],
      ['Veg Chowmein', 'वेज चाउमीन'],
      ['Masala Dosa', 'मसाला डोसा'],
      ['Gulab Jamun', 'गुलाब जामुन'],
      ['Pav Bhaji', 'पाव भाजी'],
      ['Dal Makhani', 'दाल मखनी'],
      ['Hot & Sour Soup', 'हॉट & सॉर सूप'],
      ['Cold Coffee', 'कोल्ड कॉफ़ी'],
      ['Main Course', 'मेन कोर्स'],
      ['Chicken 65', 'चिकन 65'],
      ['Kadhai Paneer (Half)', 'कड़ाही पनीर (हाफ)'],
    ]
    for (const [en, hi] of cases) expect(toHindiName(en)).toBe(hi)
  })

  it('other words are spelled by sound', () => {
    expect(toHindiName('Mohit')).toBe('मोहित')
    expect(toHindiName('Pradeep')).toBe('प्रदीप')
    expect(toHindiName('Moti Mahal')).toBe('मोती महल')
    expect(toHindiName('Rangeela')).toBe('रंगीला')
    expect(toHindiName('Sharma Ji Ki Lassi')).toBe('शर्मा जी की लस्सी')
  })

  it('handles case, spaces and empty text', () => {
    expect(toHindiName('  PANEER   tikka ')).toBe('पनीर टिक्का')
    expect(toHindiName('')).toBe('')
    expect(isHindi('पनीर')).toBe(true)
    expect(isHindi('Paneer')).toBe(false)
  })
})
