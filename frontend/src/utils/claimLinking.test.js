import { describe, expect, it } from 'vitest'
import { linkProblem } from './claimLinking'

const found = { category: 'Clothing' }
const lost = { status: 'reported', matchedFormId: '', category: 'Clothing' }

describe('linkProblem', () => {
  it('allows an open, unmatched lost report in the same category', () => {
    expect(linkProblem(lost, found)).toBe('')
    expect(linkProblem({ ...lost, status: 'possible_match' }, found)).toBe('')
  })

  it('explains a different category', () => {
    expect(linkProblem({ ...lost, category: 'Accessories' }, found))
      .toMatch(/in Accessories, but this item is in Clothing/)
  })

  it('explains a report that is already matched or being verified', () => {
    expect(linkProblem({ ...lost, matchedFormId: 'F#1' }, found)).toMatch(/already matched/)
    expect(linkProblem({ ...lost, status: 'under_verification' }, found)).toMatch(/Under verification/)
  })
})
