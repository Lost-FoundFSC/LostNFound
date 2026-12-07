/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import MyReportPage from './MyReportPage'
import { ApiError, SignedOutError } from '../utils/accountApi'

const lostReport = {
  formId: 'L#910000004', reportType: 'lost', itemName: 'TI-84 Plus CE calculator (blue)', category: 'Electronics',
  description: 'Blue calculator with a black cover.', estimatedValue: '120.00', incidentDate: '2026-12-02',
  incidentTime: '10:15:00', campusLocation: 'Whitman Hall', locationDetails: 'Math tutoring center',
  status: 'possible_match', isActive: true, createdAt: '2026-12-02T15:00:00Z', matchedFormId: '',
  images: [{ id: 1, url: 'http://localhost:8000/api/reports/L910000004/images/1/' }],
  canCancel: true,
  cancelReasons: [
    { value: 'found_it', label: 'I found it myself' },
    { value: 'no_longer_searching', label: "I'm no longer looking for it" },
    { value: 'other', label: 'Other' },
  ],
}
const matches = {
  available: true, source: 'claude', aiModel: 'claude-sonnet-4-6', promptVersion: 'v3', confirmedMatchFormId: null,
  matches: [{ formId: 'F#910000004', itemName: 'Blue graphing calculator', category: 'Electronics',
    campusLocation: 'Whitman Hall', incidentDate: '2026-12-03', score: 92,
    reason: 'Same blue TI calculator with letters scratched into the cover.' }],
}

function renderPage(overrides = {}) {
  const props = {
    report: { formId: 'L#910000004' },
    onNavigate: vi.fn(),
    onViewForm: vi.fn(),
    reportLoader: vi.fn().mockResolvedValue(lostReport),
    matchLoader: vi.fn().mockResolvedValue(matches),
    cancel: vi.fn(),
    ...overrides,
  }
  render(<MyReportPage {...props} />)
  return props
}

describe('MyReportPage', () => {
  it('shows the item details and status', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'TI-84 Plus CE calculator (blue)' })).toBeInTheDocument()
    expect(screen.getByText('Blue calculator with a black cover.')).toBeInTheDocument()
    expect(screen.getByText('Math tutoring center')).toBeInTheDocument()
    expect(screen.getByText('$120.00')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: /Status: Possible match/ })).toBeInTheDocument()
    expect(screen.getByAltText(/Photo 1 of/)).toHaveAttribute('src', lostReport.images[0].url)
  })

  it('shows possible matches with the AI explanation and which AI scored them', async () => {
    renderPage()
    expect(await screen.findByText('Blue graphing calculator')).toBeInTheDocument()
    expect(screen.getByText('92%')).toBeInTheDocument()
    expect(screen.getByText(/letters scratched into the cover/)).toBeInTheDocument()
    expect(screen.getByText(/Scored by Claude AI \(claude-sonnet-4-6, prompt v3\)/)).toBeInTheDocument()
  })

  it('cancels with a reason and shows the report as archived', async () => {
    const cancel = vi.fn().mockResolvedValue({
      ...lostReport, status: 'cancelled', isActive: false, canCancel: false, cancelReasons: [],
      completedAt: '2026-12-06T20:00:00Z', archiveSemester: 'Fall 2026',
      cancelReasonLabel: 'I found it myself', cancelNote: 'In my car',
    })
    renderPage({ cancel })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel this report' }))
    fireEvent.click(screen.getByLabelText('I found it myself'))
    fireEvent.change(screen.getByLabelText(/Anything else/), { target: { value: ' In my car ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel report' }))
    expect(await screen.findByText(/Reason: I found it myself/)).toBeInTheDocument()
    expect(cancel).toHaveBeenCalledWith('L#910000004', 'found_it', 'In my car')
    expect(screen.getByText(/archived Fall 2026/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel this report' })).not.toBeInTheDocument()
  })

  it('needs a reason, and a note for "Other"', async () => {
    const props = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel this report' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel report' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a reason.')
    fireEvent.click(screen.getByLabelText('Other'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel report' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/Tell us why/)
    expect(props.cancel).not.toHaveBeenCalled()
  })

  it('shows the backend message when cancelling is refused', async () => {
    renderPage({ cancel: vi.fn().mockRejectedValue(new ApiError('Campus Security is already working on this report.', 400)) })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel this report' }))
    fireEvent.click(screen.getByLabelText('I found it myself'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Campus Security is already working')
  })

  it('explains why a report being verified cannot be cancelled', async () => {
    renderPage({ reportLoader: vi.fn().mockResolvedValue({ ...lostReport, status: 'under_verification', canCancel: false, cancelReasons: [] }) })
    expect(await screen.findByText(/already working on this report/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel this report' })).not.toBeInTheDocument()
  })

  it('does not show matches for found reports', async () => {
    renderPage({ reportLoader: vi.fn().mockResolvedValue({ ...lostReport, reportType: 'found' }) })
    expect(await screen.findByText(/matched to their owners by Campus Security/)).toBeInTheDocument()
    expect(screen.queryByText('Blue graphing calculator')).not.toBeInTheDocument()
  })

  it('opens the submitted form', async () => {
    const props = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'View the submitted form' }))
    expect(props.onViewForm).toHaveBeenCalledWith(expect.objectContaining({ formId: 'L#910000004' }))
  })

  it('asks to sign in when signed out', async () => {
    renderPage({ reportLoader: vi.fn().mockRejectedValue(new SignedOutError()) })
    expect(await screen.findByRole('button', { name: 'Go to Sign In' })).toBeInTheDocument()
  })

  it('asks to pick a report when none was chosen', () => {
    renderPage({ report: null })
    expect(screen.getByText(/Choose a report on My Account/)).toBeInTheDocument()
  })
})
