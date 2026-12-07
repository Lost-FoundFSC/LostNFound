/** @vitest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ItemDetailsPage from './ItemDetailsPage'

const report = {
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

describe('ItemDetailsPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows limited item information to users without Campus Security access', async () => {
    fetch.mockResolvedValue(response({ detail: 'Campus Security access only.' }, 403))

    render(<ItemDetailsPage report={report} onNavigate={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Black wallet' })).toBeInTheDocument()
    expect(screen.getByText('Wallets & IDs')).toBeInTheDocument()
    expect(screen.getByText('October 12, 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Reported')).toHaveLength(2)
    expect(screen.getByText(/public item information only/i)).toBeInTheDocument()
    expect(screen.queryByText('Owner Name')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/reports/F123456789/',
      expect.objectContaining({ credentials: 'include', signal: expect.any(AbortSignal) }),
    )
  })

  it('shows claimant details and photos only when the protected report endpoint authorizes access', async () => {
    const createObjectURL = vi.fn(() => 'blob:security-photo')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    fetch.mockImplementation(url => url.endsWith('/images/7/')
      ? Promise.resolve(response(null))
      : Promise.resolve(response({
        ...report,
        fullName: 'Owner Name',
        email: 'owner@farmingdale.edu',
        phone: '(516) 555-1234',
        studentId: 'R01234567',
        description: 'Distinctive silver keychain.',
        locationDetails: 'Near the north entrance.',
        images: [{ id: 7, url: 'http://localhost:8000/api/reports/F123456789/images/7/' }],
      })))

    const { unmount } = render(
      <ItemDetailsPage report={report} session={{ authenticated: true, role: 'campusSecurity' }} />,
    )

    expect(await screen.findByText('Owner Name')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Claim Item' })).not.toBeInTheDocument()
    expect(screen.getByText('owner@farmingdale.edu')).toBeInTheDocument()
    expect(screen.getByText('Distinctive silver keychain.')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Authorized report photo 1 of Black wallet' }))
      .toHaveAttribute('src', 'blob:security-photo')
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:8000/api/reports/F123456789/images/7/',
      { credentials: 'include' },
    )

    unmount()
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:security-photo'))
  })
})
