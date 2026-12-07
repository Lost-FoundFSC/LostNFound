/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AccountPage from './AccountPage'
import { SignedOutError } from '../utils/accountApi'

const account = { name: 'Matthew Quintanilla', email: 'matthew@farmingdale.edu', isCampusSecurity: false }
const reports = [
  { formId: 'L#910000004', reportType: 'lost', itemName: 'TI-84 Plus CE calculator (blue)', category: 'Electronics',
    campusLocation: 'Whitman Hall', incidentDate: '2026-12-02', status: 'reported', isActive: true, canCancel: true },
  { formId: 'F#910000009', reportType: 'found', itemName: 'Honda car key fob', category: 'Accessories',
    campusLocation: 'Parking lot', incidentDate: '2026-12-04', status: 'under_verification', isActive: true },
  { formId: 'L#910000011', reportType: 'lost', itemName: 'Black leather wallet', category: 'Wallets & IDs',
    status: 'cancelled', isActive: false, cancelReasonLabel: 'I found it myself', archiveSemester: 'Fall 2026' },
]
const claudeResult = {
  source: 'claude', aiModel: 'claude-sonnet-4-6', promptVersion: 'v3',
  matches: [{ formId: 'F#910000004', score: 88, reason: 'Same calculator' }, { formId: 'F#1', score: 40, reason: 'x' }],
}

function renderPage(overrides = {}) {
  const props = {
    onNavigate: vi.fn(),
    onOpenReport: vi.fn(),
    accountLoader: vi.fn().mockResolvedValue(account),
    reportsLoader: vi.fn().mockResolvedValue(reports),
    matchLoader: vi.fn().mockResolvedValue(claudeResult),
    ...overrides,
  }
  render(<AccountPage {...props} />)
  return props
}

describe('AccountPage', () => {
  it('shows the signed-in student and their active reports', async () => {
    renderPage()
    expect(await screen.findByText('Matthew Quintanilla')).toBeInTheDocument()
    expect(screen.getByText('matthew@farmingdale.edu')).toBeInTheDocument()
    const active = screen.getByRole('region', { name: 'Active reports' })
    expect(within(active).getByText('TI-84 Plus CE calculator (blue)')).toBeInTheDocument()
    expect(within(active).getByText('Honda car key fob')).toBeInTheDocument()
    expect(within(active).queryByText('Black leather wallet')).not.toBeInTheDocument()
  })

  it('has no sample data', async () => {
    renderPage({ reportsLoader: vi.fn().mockResolvedValue([]) })
    expect(await screen.findByText(/You have no active reports/)).toBeInTheDocument()
    expect(screen.queryByText(/demo/i)).not.toBeInTheDocument()
  })

  it('shows the best AI score and that Claude made it', async () => {
    const props = renderPage()
    expect(await screen.findByText('88% match')).toBeInTheDocument()
    expect(screen.getByText('Claude AI')).toBeInTheDocument()
    // Only active lost reports are scored (found reports are matched by Campus Security).
    expect(props.matchLoader).toHaveBeenCalledTimes(1)
    expect(props.matchLoader).toHaveBeenCalledWith('L#910000004')
  })

  it('labels the backup scorer', async () => {
    renderPage({ matchLoader: vi.fn().mockResolvedValue({ source: 'fallback', matches: [{ formId: 'F#1', score: 55 }] }) })
    expect(await screen.findByText('55% match')).toBeInTheDocument()
    expect(screen.getByText('Backup scorer')).toBeInTheDocument()
  })

  it('opens a report when it is clicked', async () => {
    const props = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Open TI-84 Plus CE calculator/ }))
    expect(props.onOpenReport).toHaveBeenCalledWith(expect.objectContaining({ formId: 'L#910000004' }))
  })

  it('keeps cancelled reports under past reports with their reason', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', { name: /Past reports/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByText('Black leather wallet')).toBeInTheDocument()
    expect(screen.getByText('Reason: I found it myself')).toBeInTheDocument()
    expect(screen.getByText(/Nothing is deleted/)).toBeInTheDocument()
  })

  it('asks the student to sign in when nobody is signed in', async () => {
    const props = renderPage({ accountLoader: vi.fn().mockRejectedValue(new SignedOutError()) })
    fireEvent.click(await screen.findByRole('button', { name: 'Go to Sign In' }))
    expect(props.onNavigate).toHaveBeenCalledWith('sign-in')
    expect(props.matchLoader).not.toHaveBeenCalled()
  })

  it('says so when the server cannot be reached', async () => {
    renderPage({ reportsLoader: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) })
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load your account/)
  })

  it('has no way to edit a submitted report', async () => {
    renderPage()
    await screen.findByText('Matthew Quintanilla')
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })
})
