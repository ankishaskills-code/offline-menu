import { describe, expect, it } from 'vitest'
import { incomeByMonth, planStatus, upiLink, whatsappLink } from './plan'

const NOW = Date.parse('2027-01-10T10:00:00Z')
const day = (n: number) => new Date(NOW + n * 86400000).toISOString()

describe('plan status', () => {
  it('trial, then expired', () => {
    expect(planStatus({ plan: 'trial', is_active: true, trial_ends_at: day(5), paid_until: null }, NOW)).toMatchObject({ state: 'trial', days: 5 })
    expect(planStatus({ plan: 'trial', is_active: true, trial_ends_at: day(-1), paid_until: null }, NOW).state).toBe('expired')
  })
  it('paid, renew soon, expired after the paid period', () => {
    expect(planStatus({ plan: 'basic', is_active: true, trial_ends_at: day(-20), paid_until: day(20) }, NOW)).toMatchObject({ state: 'paid', days: 20 })
    expect(planStatus({ plan: 'basic', is_active: true, trial_ends_at: day(-20), paid_until: day(3) }, NOW).state).toBe('due_soon')
    expect(planStatus({ plan: 'basic', is_active: true, trial_ends_at: day(-40), paid_until: day(-2) }, NOW)).toMatchObject({ state: 'expired', days: -2 })
  })
  it('paused wins', () => {
    expect(planStatus({ plan: 'basic', is_active: false, trial_ends_at: day(-20), paid_until: day(20) }, NOW).state).toBe('paused')
  })
})

describe('payment links', () => {
  it('UPI link with amount and note', () => {
    const link = upiLink({ upi_id: ' me@okaxis ', payee_name: 'Menu Co', whatsapp: '' }, 15000, 'Menu3D dhaba basic')
    expect(link).toBe('upi://pay?pa=me%40okaxis&pn=Menu%20Co&am=150.00&cu=INR&tn=Menu3D%20dhaba%20basic')
  })
  it('WhatsApp adds India code to 10-digit numbers', () => {
    expect(whatsappLink('98765 43210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi')
    expect(whatsappLink('+44 7700 900123', 'Hi')).toBe('https://wa.me/447700900123?text=Hi')
  })
  it('income by month', () => {
    expect(incomeByMonth([
      { amount_minor: 15000, created_at: '2027-01-02T10:00:00Z' },
      { amount_minor: 49900, created_at: '2027-01-20T10:00:00Z' },
      { amount_minor: 15000, created_at: '2026-12-28T10:00:00Z' },
    ])).toEqual([{ month: '2027-01', total: 64900, count: 2 }, { month: '2026-12', total: 15000, count: 1 }])
  })
})
