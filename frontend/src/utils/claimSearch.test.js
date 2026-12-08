import { describe, expect, it } from 'vitest'
import { claimFilterOptions, filterClaims } from './claimSearch'

const claims = [
  { id: 1, item_name: 'Olive carry-on duffel', category: 'Clothing', semester: 'Fall 2026', status: 'pending', claimant_name: 'Sam Rivera', report_form_id: 'F#889760940' },
  { id: 2, item_name: 'Blue graphing calculator', category: 'Electronics', semester: 'Spring 2026', status: 'approved', claimant_name: 'Ana Lopez', report_form_id: 'F#100000001' },
  { id: 3, item_name: 'Black wallet', category: 'Wallets & IDs', semester: 'Fall 2025', status: 'rejected', claimant_name: 'Sam Rivera', report_form_id: 'F#100000002' },
]

describe('claim search', () => {
  it('searches item names, students and report IDs', () => {
    expect(filterClaims(claims, { search: 'duffel' }).map(c => c.id)).toEqual([1])
    expect(filterClaims(claims, { search: 'sam' }).map(c => c.id)).toEqual([1, 3])
    expect(filterClaims(claims, { search: 'F#100000001' }).map(c => c.id)).toEqual([2])
    expect(filterClaims(claims, { search: 'sam wallet' }).map(c => c.id)).toEqual([3])
  })

  it('filters by status, category and semester together', () => {
    expect(filterClaims(claims, { status: 'pending' }).map(c => c.id)).toEqual([1])
    expect(filterClaims(claims, { category: 'Electronics' }).map(c => c.id)).toEqual([2])
    expect(filterClaims(claims, { semester: 'Fall 2025', search: 'sam' }).map(c => c.id)).toEqual([3])
  })

  it('lists filter options, newest semester first', () => {
    expect(claimFilterOptions(claims, 'semester')).toEqual(['Fall 2026', 'Spring 2026', 'Fall 2025'])
    expect(claimFilterOptions(claims, 'category')).toEqual(['Clothing', 'Electronics', 'Wallets & IDs'])
  })
})
