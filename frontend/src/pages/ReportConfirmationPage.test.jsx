/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import ReportConfirmationPage from './ReportConfirmationPage'

const response = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
})

describe('ReportConfirmationPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ source: 'none', matches: [] })))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the real form ID returned by the backend', async () => {
    render(<ReportConfirmationPage submission={{ formId: 'L#591829326', reportType: 'lost', status: 'reported' }} />)
    expect(screen.getByTestId('confirmation-form-id')).toHaveTextContent('L#591829326')
    expect(screen.getByRole('heading', { name: 'Report submitted' })).toBeInTheDocument()
    expect(screen.getByText(/lost item report was received/i)).toBeInTheDocument()
    expect(screen.queryByText('LF-2026-001847')).not.toBeInTheDocument()
    expect(screen.queryByText('SAMPLE')).not.toBeInTheDocument()
    expect(await screen.findByText('No found-item reports are available to compare yet.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('http://localhost:8000/api/match/', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ form_id: 'L#591829326' }),
    }))
  })

  it('says found item for found reports', () => {
    render(<ReportConfirmationPage submission={{ formId: 'F#923356063', reportType: 'found' }} />)
    expect(screen.getByText(/found item report was received/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View potential matches' })).not.toBeInTheDocument()
    expect(screen.getByText(/saved with the details you submitted/i)).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows AI match scores and explanations and lets the reporter open all matches', async () => {
    fetch.mockResolvedValue(response({
      source: 'claude',
      matches: [{ form_id: 'F#123456789', score: 87, reason: 'Same category, item details, and location.' }],
    }))
    const onViewMatches = vi.fn()
    render(<ReportConfirmationPage
      submission={{ formId: 'L#591829326', reportType: 'lost' }}
      onViewMatches={onViewMatches}
    />)
    expect(await screen.findByText('Same category, item details, and location.')).toBeInTheDocument()
    expect(screen.getByText('87%')).toBeInTheDocument()
    expect(screen.getByText(/Claude AI compared this report/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'View all potential matches' }))
    expect(onViewMatches).toHaveBeenCalledWith('L#591829326')
  })

  it('reports the backup scorer and allows a manual match recheck', async () => {
    fetch.mockResolvedValue(response({ source: 'fallback', matches: [] }))
    render(<ReportConfirmationPage submission={{ formId: 'L#591829326', reportType: 'lost' }} />)

    expect(await screen.findByText(/backup scorer ran and found no likely matches/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })

  it('mentions attached photos', () => {
    render(<ReportConfirmationPage submission={{ formId: 'F#923356063', reportType: 'found', imageCount: 2 }} />)
    expect(screen.getByText(/found item report with 2 photos was received/i)).toBeInTheDocument()
  })

  it('falls back to the labeled sample preview without a submission', () => {
    render(<ReportConfirmationPage />)
    expect(screen.getByText('LF-2026-001847')).toBeInTheDocument()
    expect(screen.getByText('SAMPLE')).toBeInTheDocument()
    expect(screen.queryByTestId('confirmation-form-id')).not.toBeInTheDocument()
  })
})
