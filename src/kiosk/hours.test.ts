import { describe, expect, it } from 'vitest'
import { isOpen } from './hours'

const at = (h: number, m = 0) => new Date(2026, 0, 1, h, m)

describe('business hours', () => {
  it('same-day hours', () => {
    expect(isOpen('10:00', '23:00', at(9, 59))).toBe(false)
    expect(isOpen('10:00', '23:00', at(10))).toBe(true)
    expect(isOpen('10:00', '23:00', at(22, 59))).toBe(true)
    expect(isOpen('10:00', '23:00', at(23))).toBe(false)
  })
  it('closing after midnight', () => {
    expect(isOpen('18:00', '02:00', at(17))).toBe(false)
    expect(isOpen('18:00', '02:00', at(23))).toBe(true)
    expect(isOpen('18:00', '02:00', at(1, 30))).toBe(true)
    expect(isOpen('18:00', '02:00', at(2))).toBe(false)
  })
  it('same open and close time means open all day', () => {
    expect(isOpen('00:00', '00:00', at(4))).toBe(true)
  })
})
