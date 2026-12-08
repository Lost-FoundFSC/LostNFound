/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ItemDetailsPage from './ItemDetailsPage'

const found = {
  formId: 'F#889760940', reportType: 'found', itemName: 'Olive carry-on duffel',
  category: 'Clothing', campusLocation: 'Campus Center', incidentDate: '2026-12-03', status: 'reported',
}
const response = (data, status = 200) => ({ ok: status < 300, status, json: async () => data })

function mockServer(myReports, claim = vi.fn(() => response({ id: 1 }, 201))) {
  fetch.mockImplementation((url, options) => {
    if (url.endsWith('/api/reports/mine/')) return Promise.resolve(response(myReports))
    if (url.endsWith('/api/auth/csrf/')) return Promise.resolve(response({ csrfToken: 'tok123' }))
    if (url.endsWith('/claim/') && options?.method === 'POST') return Promise.resolve(claim(url, options))
    return Promise.resolve(response({ detail: 'Forbidden' }, 403))
  })
  return claim
}

function openClaimForm() {
  render(<ItemDetailsPage report={found} session={{ authenticated: true, role: 'student' }} onNavigate={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Claim Item' }))
}

describe('ItemDetailsPage claim linking', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
  afterEach(() => vi.unstubAllGlobals())

  it('explains why a lost report cannot be linked', async () => {
    mockServer([
      { formId: 'L#1', reportType: 'lost', itemName: 'Green duffel bag', category: 'Accessories', status: 'reported', isActive: true, matchedFormId: '' },
    ])
    openClaimForm()
    expect(await screen.findByText(/can't be linked to this item/)).toBeInTheDocument()
    expect(screen.getByText(/in Accessories, but this item is in Clothing/)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /L#1/ })).not.toBeInTheDocument()
  })

  it('says when there are no open lost reports', async () => {
    mockServer([])
    openClaimForm()
    expect(await screen.findByText(/submitted while signed in to this account/)).toBeInTheDocument()
  })

  it('sends the CSRF token from the backend with the claim', async () => {
    const claim = mockServer([
      { formId: 'L#2', reportType: 'lost', itemName: 'Olive duffel', category: 'Clothing', status: 'reported', isActive: true, matchedFormId: '' },
    ])
    openClaimForm()
    fireEvent.change(await screen.findByLabelText(/Link one of your lost reports/), { target: { value: 'L#2' } })
    fireEvent.change(screen.getByLabelText(/Describe identifying features/), { target: { value: 'White ram patch and a torn zipper pull' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit Claim' }))
    await waitFor(() => expect(claim).toHaveBeenCalled())
    const [, options] = claim.mock.calls[0]
    expect(options.headers['X-CSRFToken']).toBe('tok123')
    expect(JSON.parse(options.body).lost_report_form_id).toBe('L#2')
  })
})
