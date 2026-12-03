/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CampusMapPicker from './CampusMapPicker'
import { CAMPUS_BOUNDS, CAMPUS_CENTER, MAP_MESSAGES } from '../data/campusLocations'

const ON_CAMPUS = { latitude: 40.752114, longitude: -73.427983 }
const OFF_CAMPUS = { latitude: 40.7288, longitude: -73.4134 } // Republic Airport

function mockGeolocation(handler) {
  const getCurrentPosition = vi.fn(handler)
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}
const gpsReading = (coords, accuracy = 12) => success => success({ coords: { ...coords, accuracy } })
const gpsButton = () => screen.getByRole('button', { name: /Use my current location/i })

/** Small stand-in for the parts of Leaflet the picker uses. */
function fakeLeaflet() {
  const state = { mapOptions: null, mapListeners: {}, markerListeners: {}, marker: null, map: null, tileUrl: null, onMap: false }
  const latLng = ([lat, lng]) => ({ lat, lng })
  const L = {
    latLngBounds: (southWest, northEast) => ({ southWest, northEast, pad: () => ({ southWest, northEast, padded: true }) }),
    map: vi.fn((element, options) => {
      state.mapOptions = options
      state.map = {
        on: (name, listener) => { state.mapListeners[name] = listener },
        panTo: vi.fn(),
        hasLayer: () => state.onMap,
        remove: vi.fn(),
      }
      return state.map
    }),
    tileLayer: (url, options) => { state.tileUrl = url; state.tileOptions = options; return { addTo: vi.fn() } },
    divIcon: options => ({ divIcon: options }),
    marker: (position, options) => {
      let current = latLng(position)
      state.marker = {
        options,
        on: (name, listener) => { state.markerListeners[name] = listener },
        getLatLng: () => current,
        setLatLng: next => { current = Array.isArray(next) ? latLng(next) : next },
        addTo: () => { state.onMap = true },
        remove: () => { state.onMap = false },
      }
      return state.marker
    },
  }
  const click = ({ latitude, longitude }) => act(() => {
    state.mapListeners.click({ latlng: { lat: latitude, lng: longitude } })
  })
  return { state, click, loader: vi.fn().mockResolvedValue(L) }
}

const neverLoads = () => new Promise(() => {})

function renderPicker(props = {}) {
  const onChange = vi.fn()
  const utils = render(<CampusMapPicker latitude="" longitude="" source="" accuracy="" onChange={onChange} loader={neverLoads} {...props} />)
  return { onChange, ...utils }
}

describe('CampusMapPicker pin and GPS', () => {
  afterEach(() => { delete navigator.geolocation })

  it('shows the map area while loading and keeps the GPS button', () => {
    renderPicker()
    expect(screen.getByTestId('campus-map-canvas')).toBeInTheDocument()
    expect(screen.getByText('Loading campus map…')).toBeInTheDocument()
    expect(gpsButton()).toBeEnabled()
    expect(screen.getByTestId('campus-map-readout')).toHaveTextContent('No pin (optional)')
  })

  it('sets a GPS pin with accuracy when the device is on campus', () => {
    const getCurrentPosition = mockGeolocation(gpsReading(ON_CAMPUS, 11.6))
    const { onChange } = renderPicker()
    fireEvent.click(gpsButton())
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true })
    expect(onChange).toHaveBeenCalledWith({ latitude: '40.752114', longitude: '-73.427983', source: 'gps', accuracy: '12' })
    expect(screen.getByRole('status')).toHaveTextContent(/accurate to about 12 m/)
  })

  it('ignores a GPS reading from off campus', () => {
    mockGeolocation(gpsReading(OFF_CAMPUS))
    const { onChange } = renderPicker()
    fireEvent.click(gpsButton())
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.gpsOffCampus)
  })

  it('ignores a GPS reading that is too rough', () => {
    mockGeolocation(gpsReading(ON_CAMPUS, 9000))
    const { onChange } = renderPicker()
    fireEvent.click(gpsButton())
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.gpsTooRough)
  })

  it('explains when location permission is denied', () => {
    mockGeolocation((success, failure) => failure({ code: 1 }))
    const { onChange } = renderPicker()
    fireEvent.click(gpsButton())
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.gpsDenied)
    expect(gpsButton()).toBeEnabled()
  })

  it('explains other GPS failures', () => {
    mockGeolocation((success, failure) => failure({ code: 3 }))
    renderPicker()
    fireEvent.click(gpsButton())
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.gpsFailed)
  })

  it('handles browsers without geolocation', () => {
    renderPicker()
    fireEvent.click(gpsButton())
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.noGeolocation)
  })

  it('shows the current pin and removes it', () => {
    const { onChange } = renderPicker({ latitude: '40.752114', longitude: '-73.427983', source: 'gps', accuracy: '9' })
    expect(screen.getByTestId('campus-map-readout')).toHaveTextContent('40.752114, -73.427983 · Device GPS (±9 m)')
    fireEvent.click(screen.getByRole('button', { name: 'Remove pin' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('shows an error from the form', () => {
    renderPicker({ error: 'The map pin must be on the Farmingdale State College campus.' })
    expect(screen.getByRole('alert')).toHaveTextContent(/must be on the Farmingdale/)
  })
})

describe('CampusMapPicker map (Leaflet + OpenStreetMap)', () => {
  let leaflet
  beforeEach(() => { leaflet = fakeLeaflet() })

  it('opens an OpenStreetMap map on campus, kept near campus, with no API key', async () => {
    renderPicker({ loader: leaflet.loader })
    await waitFor(() => expect(leaflet.state.mapOptions).not.toBeNull())
    expect(leaflet.state.mapOptions.center).toEqual([CAMPUS_CENTER.lat, CAMPUS_CENTER.lng])
    expect(leaflet.state.mapOptions.maxBounds.southWest).toEqual([CAMPUS_BOUNDS.south, CAMPUS_BOUNDS.west])
    expect(leaflet.state.tileUrl).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(leaflet.state.tileUrl).not.toMatch(/key=/)
    expect(leaflet.state.tileOptions.attribution).toMatch(/OpenStreetMap/)
    expect(leaflet.state.marker.options.draggable).toBe(true)
    expect(screen.queryByText('Loading campus map…')).not.toBeInTheDocument()
  })

  it('places a pin where the map is clicked', async () => {
    const { onChange } = renderPicker({ loader: leaflet.loader })
    await waitFor(() => expect(leaflet.state.mapListeners.click).toBeDefined())
    leaflet.click({ latitude: 40.7531234567, longitude: -73.4261234567 })
    expect(onChange).toHaveBeenCalledWith({ latitude: '40.753123', longitude: '-73.426123', source: 'map', accuracy: '' })
  })

  it('refuses a click off campus', async () => {
    const { onChange } = renderPicker({ loader: leaflet.loader })
    await waitFor(() => expect(leaflet.state.mapListeners.click).toBeDefined())
    leaflet.click(OFF_CAMPUS)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(MAP_MESSAGES.offCampusClick)
  })

  it('moves the pin when dragged, and snaps back if dragged off campus', async () => {
    const { onChange } = renderPicker({ loader: leaflet.loader, latitude: '40.752114', longitude: '-73.427983', source: 'map' })
    await waitFor(() => expect(leaflet.state.onMap).toBe(true))
    const marker = leaflet.state.marker
    const drag = position => act(() => {
      leaflet.state.markerListeners.dragstart()
      marker.setLatLng(position)
      leaflet.state.markerListeners.dragend()
    })

    drag([40.751, -73.428])
    expect(onChange).toHaveBeenLastCalledWith({ latitude: '40.751000', longitude: '-73.428000', source: 'map', accuracy: '' })

    const before = marker.getLatLng()
    drag([40.7288, -73.4134])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(marker.getLatLng()).toEqual(before)
  })

  it('shows the pin from the form values and hides it when removed', async () => {
    const { rerender, onChange } = renderPicker({ loader: leaflet.loader })
    await waitFor(() => expect(leaflet.state.marker).not.toBeNull())
    expect(leaflet.state.onMap).toBe(false)

    rerender(<CampusMapPicker latitude="40.752114" longitude="-73.427983" source="gps" accuracy="8" onChange={onChange} loader={leaflet.loader} />)
    await waitFor(() => expect(leaflet.state.onMap).toBe(true))
    expect(leaflet.state.marker.getLatLng()).toEqual({ lat: 40.752114, lng: -73.427983 })
    expect(leaflet.state.map.panTo).toHaveBeenCalled()

    rerender(<CampusMapPicker latitude="" longitude="" source="" accuracy="" onChange={onChange} loader={leaflet.loader} />)
    await waitFor(() => expect(leaflet.state.onMap).toBe(false))
  })

  it('only shows the pin when read-only', async () => {
    const { onChange } = renderPicker({ loader: leaflet.loader, readOnly: true, latitude: '40.752114', longitude: '-73.427983', source: 'map' })
    await waitFor(() => expect(leaflet.state.onMap).toBe(true))
    expect(leaflet.state.marker.options.draggable).toBe(false)
    expect(leaflet.state.mapListeners.click).toBeUndefined()
    expect(leaflet.state.markerListeners.dragend).toBeUndefined()
    expect(screen.queryByRole('button', { name: /Use my current location/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove pin' })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('removes the map when the form closes', async () => {
    const { unmount } = renderPicker({ loader: leaflet.loader })
    await waitFor(() => expect(leaflet.state.map).not.toBeNull())
    unmount()
    expect(leaflet.state.map.remove).toHaveBeenCalled()
  })

  it('falls back when the map fails to load', async () => {
    renderPicker({ loader: vi.fn().mockRejectedValue(new Error('offline')) })
    expect(await screen.findByTestId('campus-map-fallback')).toHaveTextContent(/could not be loaded/)
    expect(gpsButton()).toBeEnabled()
  })
})
