/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ReportPage from './ReportPage'
import { CAMPUS_BUILDINGS, CAMPUS_LOCATIONS, CAMPUS_OTHER_LOCATIONS } from '../data/campusLocations'

const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submitButton = () => screen.getByRole('button', { name: /Submit report/i })

function fillFoundReport() {
  set(/^Report type/, 'found')
  set(/^Category/, 'Electronics')
  set(/^Item name/, 'Black game controller')
  set(/^Description/, 'Wavy line design')
  set(/^Date found/, '2026-10-11')
  set(/^Approximate time/, '09:15')
  fireEvent.click(screen.getByLabelText(/I acknowledge the notice above/))
}

function mockFetch(status, body) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function mockGps(coords, accuracy = 7) {
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition: success => success({ coords: { ...coords, accuracy } }) },
    configurable: true,
  })
}

describe('ReportPage campus map and locations', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete navigator.geolocation
  })

  it('offers every campus location, grouped', () => {
    render(<ReportPage />)
    const select = screen.getByLabelText(/^Campus location/)
    const values = within(select).getAllByRole('option').map(option => option.value).filter(Boolean)
    expect(values).toEqual([...CAMPUS_LOCATIONS])
    const [buildings, other] = select.querySelectorAll('optgroup')
    expect(buildings.querySelectorAll('option')).toHaveLength(CAMPUS_BUILDINGS.length)
    expect(other.querySelectorAll('option')).toHaveLength(CAMPUS_OTHER_LOCATIONS.length)
  })

  it('shows the campus map (no API key needed) with a GPS button', async () => {
    render(<ReportPage />)
    expect(screen.getByTestId('campus-map-canvas')).toBeInTheDocument()
    // Real Leaflet loads in the test browser too.
    await waitFor(() => expect(screen.getByTestId('campus-map-canvas')).toHaveClass('leaflet-container'))
    expect(screen.getByRole('button', { name: /Use my current location/i })).toBeInTheDocument()
  })

  it('sends no pin when none is set', async () => {
    const fetchMock = mockFetch(201, { formId: 'F#923356063', reportType: 'found' })
    render(<ReportPage onNavigate={vi.fn()} />)
    fillFoundReport()
    fireEvent.click(submitButton())
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const sent = fetchMock.mock.calls[0][1].body
    for (const key of ['mapLatitude', 'mapLongitude', 'mapSource', 'mapAccuracy']) expect(sent.get(key)).toBe('')
  })

  it('sends the GPS pin with the report', async () => {
    mockGps({ latitude: 40.752114, longitude: -73.427983 }, 7.2)
    const fetchMock = mockFetch(201, { formId: 'F#923356063', reportType: 'found' })
    const onNavigate = vi.fn()
    render(<ReportPage onNavigate={onNavigate} />)
    fillFoundReport()
    set(/^Campus location/, 'Greenley Library')
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }))
    expect(screen.getByTestId('campus-map-readout')).toHaveTextContent('40.752114, -73.427983 · Device GPS (±7 m)')

    fireEvent.click(submitButton())
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('report-confirmation'))
    const sent = fetchMock.mock.calls[0][1].body
    expect(sent.get('mapLatitude')).toBe('40.752114')
    expect(sent.get('mapLongitude')).toBe('-73.427983')
    expect(sent.get('mapSource')).toBe('gps')
    expect(sent.get('mapAccuracy')).toBe('7')
    expect(sent.get('campusLocation')).toBe('Greenley Library')
  })

  it('removes the pin before sending', async () => {
    mockGps({ latitude: 40.752114, longitude: -73.427983 })
    const fetchMock = mockFetch(201, { formId: 'F#923356063', reportType: 'found' })
    render(<ReportPage onNavigate={vi.fn()} />)
    fillFoundReport()
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove pin' }))
    fireEvent.click(submitButton())
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][1].body.get('mapLatitude')).toBe('')
  })

  it('shows a map pin error from the server', async () => {
    mockGps({ latitude: 40.752114, longitude: -73.427983 })
    mockFetch(400, { mapLatitude: ['The map pin must be on the Farmingdale State College campus.'] })
    render(<ReportPage onNavigate={vi.fn()} />)
    fillFoundReport()
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }))
    fireEvent.click(submitButton())
    expect(await screen.findByText(/The map pin must be on the Farmingdale State College campus/, { selector: '#mapLatitude-error' }))
      .toBeInTheDocument()
  })

  it('shows a campus location error from the server', async () => {
    mockFetch(400, { campusLocation: ['Choose a campus location from the list, or Other / Unsure.'] })
    render(<ReportPage onNavigate={vi.fn()} />)
    fillFoundReport()
    fireEvent.click(submitButton())
    expect(await screen.findByText(/Choose a campus location from the list/)).toBeInTheDocument()
  })
})
