/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ItemPage from './ItemPage'

const publicReport = {
  formId: 'F#123456789',
  reportType: 'found',
  itemName: 'Black wallet',
  category: 'Wallets & IDs',
  campusLocation: 'Campus Center',
  incidentDate: '2026-10-12',
  status: 'reported',
}

const response = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
  blob: async () => new Blob(['photo'], { type: 'image/png' }),
})

describe('ItemPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows limited public information and opens the claim guidance', async () => {
    fetch.mockImplementation(url => url.endsWith('/search/')
      ? Promise.resolve(response({ semester: 'Fall 2026', results: [publicReport] }))
      : Promise.resolve(response({ detail: 'Only Campus Security can view reports.' }, 403)))

    render(<ItemPage formId="F#123456789" onNavigate={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'Black wallet' })).toBeInTheDocument()
    expect(screen.getByText('Campus Center')).toBeInTheDocument()
    expect(screen.getByText('October 12, 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Reported')).toHaveLength(2)
    expect(screen.getByText(/limited report information/i)).toBeInTheDocument()
    expect(screen.queryByText('Owner Name')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /report photo/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Claim this item' }))
    expect(screen.getByText(/does not submit claim requests online/i)).toBeInTheDocument()
  })

  it('shows claimant details and protected photos only after Campus Security authorization', async () => {
    const createObjectURL = vi.fn(() => 'blob:security-photo')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    fetch.mockImplementation(url => {
      if (url.endsWith('/search/')) {
        return Promise.resolve(response({ results: [publicReport] }))
      }
      if (url.endsWith('/images/5/')) return Promise.resolve(response(null))
      return Promise.resolve(response({
        ...publicReport,
        fullName: 'Owner Name',
        email: 'owner@farmingdale.edu',
        phone: '(516) 555-1234',
        studentId: 'R01234567',
        description: 'Distinctive silver keychain.',
        locationDetails: 'Near the north entrance.',
        matchedFormId: '',
        images: [{ id: 5, url: 'http://localhost:8000/api/reports/F123456789/images/5/' }],
      }))
    })

    const { unmount } = render(<ItemPage formId="F123456789" />)

    expect(await screen.findByText('Owner Name')).toBeInTheDocument()
    expect(screen.getByText('owner@farmingdale.edu')).toBeInTheDocument()
    expect(screen.getByText('Distinctive silver keychain.')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Authorized report photo 1 of Black wallet' })).toHaveAttribute('src', 'blob:security-photo')
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/reports/F123456789/images/5/',
      { credentials: 'include' },
    )

    unmount()
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:security-photo'))
  })

  it('does not show old-semester reports absent from the public listing', async () => {
    fetch.mockResolvedValue(response({ results: [] }))
    render(<ItemPage formId="L#123456789" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/only open reports from the current semester/i)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
