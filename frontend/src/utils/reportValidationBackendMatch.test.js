import { describe, expect, it } from 'vitest'
import { validateReport } from './reportValidation'

// The page should never let through something the backend will refuse.
const base = {
  reportType: 'lost', fullName: 'Jane Doe', email: 'doej@farmingdale.edu', studentId: '', phone: '5165551234',
  category: 'Electronics', itemName: 'Phone', description: 'Black case', estimatedValue: '',
  incidentDate: '2026-10-11', incidentTime: '09:15', campusLocation: '', locationDetails: '', liabilityAccepted: true,
}
const emailError = email => validateReport({ ...base, email }).email
const valueError = estimatedValue => validateReport({ ...base, estimatedValue }).estimatedValue

describe('email check matches the backend', () => {
  it('accepts normal addresses', () => {
    for (const email of ['quinma1@farmingdale.edu', 'first.last+tag@farmingdale.edu', 'a@mail.farmingdale.edu', 'x@123.com']) {
      expect(emailError(email)).toBeUndefined()
    }
  })

  it('rejects addresses the backend would refuse', () => {
    for (const email of ['a..b@farmingdale.edu', '.a@x.com', 'a.@x.com', 'a@b.c', 'a@-x.com', 'a@x-.com',
      'a@x..com', 'a@x.com.', 'a,b@x.com', 'a(b)@x.com', 'a<b>@x.com', 'a@x_y.com', 'a@x.c0m', 'ü@x.com']) {
      expect(emailError(email)).toBeDefined()
    }
  })
})

describe('estimated value matches the backend', () => {
  it('accepts up to 2 decimal places and up to 1,000,000', () => {
    for (const value of ['0', '10', '10.5', '10.55', '.5', '1000000']) expect(valueError(value)).toBeUndefined()
  })

  it('rejects values the backend would refuse', () => {
    for (const value of ['10.555', '1000000.01', '-1', '1e3', 'abc']) expect(valueError(value)).toBeDefined()
  })
})
