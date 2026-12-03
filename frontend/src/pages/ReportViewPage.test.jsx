/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ReportViewPage from './ReportViewPage'
import AccountPage from './AccountPage'
import { demoReportToFormValues, loadReportForView, reportToFormValues } from '../utils/reportView'

const backendReport = {
  formId: 'L#800000001', reportType: 'lost', status: 'possible_match',
  fullName: 'Jane Doe', email: 'doej@farmingdale.edu', studentId: 'R01234567', phone: '(516) 555-1234',
  category: 'Electronics', itemName: 'Black AirPods case', description: 'Scratch on lid', estimatedValue: '25.50',
  incidentDate: '2026-11-20', incidentTime: '14:30:00', campusLocation: 'Greenley Library', locationDetails: '2nd floor',
  mapLatitude: 40.752114, mapLongitude: -73.427983, mapSource: 'gps', mapAccuracy: 9, liabilityAccepted: true,
  images: [{ id: 1, url: 'http://localhost:8000/api/reports/L800000001/images/1/' }],
}
const demoReport = {
  id: 'LF-103', title: 'Student ID wallet', category: 'Wallets & IDs', type: 'found', location: 'Campus Center',
  reportedAt: '2026-10-16', description: 'Black wallet found near the campus center.', status: 'under_verification',
  archiveSemester: null, possibleMatches: [], claimPending: true,
}
const okFetch = body => vi.fn().mockResolvedValue({ ok: true, json: async () => body })

describe('loadReportForView', () => {
  it('asks the backend for the signed-in student’s own report', async () => {
    const fetchMock = okFetch(backendReport)
    const view = await loadReportForView({ ...demoReport, formId: 'L#800000001' }, fetchMock)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/reports\/mine\/L800000001\/$/)
    expect(fetchMock.mock.calls[0][1]).toEqual({ credentials: 'include' })
    expect(view.fromBackend).toBe(true)
    expect(view.statusLabel).toBe('Possible match')
    expect(view.values).toMatchObject({ itemName: 'Black AirPods case', incidentTime: '14:30', mapLatitude: '40.752114', mapAccuracy: '9' })
    expect(view.images).toHaveLength(1)
  })

  it('falls back to the dashboard details when the backend says no', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403 })
    const view = await loadReportForView({ ...demoReport, formId: 'F#800000002' }, fetchMock)
    expect(view.fromBackend).toBe(false)
    expect(view.values.itemName).toBe('Student ID wallet')
  })

  it('does not call the backend for sample reports without a form ID', async () => {
    const fetchMock = vi.fn()
    const view = await loadReportForView(demoReport, fetchMock)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(view.formId).toBe('LF-103')
  })

  it('maps both kinds of report to form values', () => {
    expect(reportToFormValues(backendReport).reportType).toBe('lost')
    expect(demoReportToFormValues(demoReport)).toMatchObject({
      reportType: 'found', campusLocation: 'Campus Center', incidentDate: '2026-10-16',
    })
  })
})

describe('ReportViewPage', () => {
  const view = { formId: 'L#800000001', statusLabel: 'Possible match', values: reportToFormValues(backendReport), images: backendReport.images, fromBackend: true }
  const loader = vi.fn().mockResolvedValue(view)

  it('shows the submitted form filled in and read-only', async () => {
    render(<ReportViewPage report={demoReport} onNavigate={vi.fn()} loader={loader} />)
    expect(await screen.findByRole('heading', { name: 'Report L#800000001' })).toBeInTheDocument()
    expect(screen.getByText('Status: Possible match')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Item name/)).toHaveValue('Black AirPods case')
    expect(screen.getByLabelText(/^Item name/)).toBeDisabled()
    expect(screen.getByLabelText(/^Approximate time/)).toHaveValue('14:30')
    expect(screen.getByLabelText(/^Campus location/)).toHaveValue('Greenley Library')
    expect(screen.queryByRole('button', { name: /Submit report/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Use my current location/i })).not.toBeInTheDocument()
    expect(screen.getByTestId('campus-map-readout')).toHaveTextContent('40.752114, -73.427983 · Device GPS (±9 m)')
    const photos = within(screen.getByRole('list', { name: 'Photos on this report' })).getAllByRole('img')
    expect(photos[0]).toHaveAttribute('src', backendReport.images[0].url)
  })

  it('keeps saved values that are not in today’s lists', async () => {
    const old = { ...view, fromBackend: false, values: demoReportToFormValues({ ...demoReport, location: 'Student Union', category: 'Bags' }) }
    render(<ReportViewPage report={demoReport} loader={vi.fn().mockResolvedValue(old)} />)
    expect(await screen.findByLabelText(/^Campus location/)).toHaveValue('Student Union')
    expect(screen.getByLabelText(/^Category/)).toHaveValue('Bags')
    expect(screen.getByText(/sample data/)).toBeInTheDocument()
  })

  it('goes back to My Account', async () => {
    const onNavigate = vi.fn()
    render(<ReportViewPage report={demoReport} onNavigate={onNavigate} loader={loader} />)
    fireEvent.click(await screen.findByRole('button', { name: /Back to My Account/ }))
    expect(onNavigate).toHaveBeenCalledWith('my-account')
  })

  it('asks to pick a report when none was chosen', () => {
    render(<ReportViewPage report={null} onNavigate={vi.fn()} loader={loader} />)
    expect(screen.getByText(/Choose a report on your dashboard/)).toBeInTheDocument()
  })
})

describe('AccountPage', () => {
  it('has no way to edit a submitted report', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
    render(<AccountPage onNavigate={vi.fn()} onOpenReport={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0])
    expect(screen.getByText(/cannot be edited after they are submitted/)).toBeInTheDocument()
    expect(document.querySelector('.account-edit-form')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('opens the chosen report in the Forms page', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
    const onOpenReport = vi.fn()
    render(<AccountPage onNavigate={vi.fn()} onOpenReport={onOpenReport} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open form for Student ID wallet' }))
    expect(onOpenReport).toHaveBeenCalledWith(expect.objectContaining({ id: 'LF-103' }))
    vi.unstubAllGlobals()
  })
})
