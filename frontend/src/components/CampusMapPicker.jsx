import { useEffect, useRef, useState } from 'react'
import { CAMPUS_BOUNDS, CAMPUS_CENTER, MAP_MESSAGES, MAX_GPS_ACCURACY_METERS, isOnCampus } from '../data/campusLocations'
import 'leaflet/dist/leaflet.css'
import './CampusMapPicker.css'

// OpenStreetMap tiles: free, no API key or account. Attribution is required.
// Usage policy: https://operations.osmfoundation.org/policies/tiles/
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

// Loaded only when the form opens, so the rest of the site stays small.
const loadLeaflet = () => import('leaflet').then(module => module.default ?? module)

const coordinate = value => Number(value).toFixed(6)

/**
 * Campus map for the report form (Leaflet + OpenStreetMap, no API key needed).
 *
 * The person can click/tap the map or drag the pin, or use their device's GPS.
 * Calls onChange({ latitude, longitude, source: 'map' | 'gps', accuracy }) with
 * strings ready for the form, or onChange(null) when the pin is removed.
 * Pins must be on campus (CAMPUS_BOUNDS), the same rule as the backend.
 * With readOnly, the saved pin is only shown (no clicking, dragging, or GPS).
 */
export default function CampusMapPicker({
  latitude, longitude, source, accuracy, onChange, error,
  loader = loadLeaflet, readOnly = false,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)        // { map, marker } once the Leaflet map is ready
  const onChangeRef = useRef(onChange)
  const mountedRef = useRef(true)
  const [mapState, setMapState] = useState('loading') // loading | ready | error
  const [status, setStatus] = useState('')
  const [locating, setLocating] = useState(false)

  useEffect(() => { onChangeRef.current = onChange }, [onChange])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const hasPin = latitude !== '' && latitude != null && longitude !== '' && longitude != null

  // Load Leaflet and create the map and its draggable pin.
  useEffect(() => {
    let cancelled = false

    function placeFromMap(lat, lng) {
      if (!isOnCampus(lat, lng)) {
        setStatus(MAP_MESSAGES.offCampusClick)
        return false
      }
      setStatus('')
      onChangeRef.current?.({ latitude: coordinate(lat), longitude: coordinate(lng), source: 'map', accuracy: '' })
      return true
    }

    loader()
      .then(L => {
        if (cancelled || !containerRef.current) return
        const bounds = L.latLngBounds(
          [CAMPUS_BOUNDS.south, CAMPUS_BOUNDS.west], [CAMPUS_BOUNDS.north, CAMPUS_BOUNDS.east],
        )
        const map = L.map(containerRef.current, {
          center: [CAMPUS_CENTER.lat, CAMPUS_CENTER.lng],
          zoom: 16,
          minZoom: 15,
          maxZoom: 19,
          maxBounds: bounds.pad(0.1),
          maxBoundsViscosity: 0.8,
        })
        L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map)
        // CSS pin instead of Leaflet's image icon (image paths break in Vite builds).
        const icon = L.divIcon({ className: 'campus-map-pin', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 26] })
        const marker = L.marker([CAMPUS_CENTER.lat, CAMPUS_CENTER.lng], {
          draggable: !readOnly, keyboard: !readOnly, icon,
          title: readOnly ? 'Item location' : 'Item location (drag to adjust)', alt: 'Item location pin',
        })
        if (!readOnly) {
          let lastGood = null
          map.on('click', event => placeFromMap(event.latlng.lat, event.latlng.lng))
          marker.on('dragstart', () => { lastGood = marker.getLatLng() })
          marker.on('dragend', () => {
            const { lat, lng } = marker.getLatLng()
            if (!placeFromMap(lat, lng) && lastGood) marker.setLatLng(lastGood) // snap back
          })
        }
        mapRef.current = { map, marker }
        setMapState('ready')
      })
      .catch(() => { if (!cancelled) setMapState('error') })

    return () => {
      cancelled = true
      mapRef.current?.map.remove()
      mapRef.current = null
    }
  }, [loader, readOnly])

  // Keep the pin on the map in step with the form values.
  useEffect(() => {
    const current = mapRef.current
    if (mapState !== 'ready' || !current) return
    if (hasPin) {
      const position = [Number(latitude), Number(longitude)]
      current.marker.setLatLng(position)
      if (!current.map.hasLayer(current.marker)) current.marker.addTo(current.map)
      if (source === 'gps' || readOnly) current.map.panTo(position)
    } else if (current.map.hasLayer(current.marker)) {
      current.marker.remove()
    }
  }, [mapState, hasPin, latitude, longitude, source, readOnly])

  function locateDevice() {
    if (!('geolocation' in navigator)) {
      setStatus(MAP_MESSAGES.noGeolocation)
      return
    }
    setLocating(true)
    setStatus(MAP_MESSAGES.locating)
    navigator.geolocation.getCurrentPosition(
      position => {
        if (!mountedRef.current) return
        setLocating(false)
        const { latitude: lat, longitude: lng, accuracy: meters } = position.coords
        const rounded = Math.max(0, Math.round(meters ?? 0))
        if (!isOnCampus(lat, lng)) return setStatus(MAP_MESSAGES.gpsOffCampus)
        if (rounded > MAX_GPS_ACCURACY_METERS) return setStatus(MAP_MESSAGES.gpsTooRough)
        onChangeRef.current?.({ latitude: coordinate(lat), longitude: coordinate(lng), source: 'gps', accuracy: String(rounded) })
        const adjust = mapRef.current ? ' Drag the pin or tap the map to adjust it.' : ''
        setStatus(`Pin set from your device's GPS (accurate to about ${rounded} m).${adjust}`)
      },
      problem => {
        if (!mountedRef.current) return
        setLocating(false)
        setStatus(problem?.code === 1 ? MAP_MESSAGES.gpsDenied : MAP_MESSAGES.gpsFailed)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  function clearPin() {
    onChangeRef.current?.(null)
    setStatus(MAP_MESSAGES.cleared)
  }

  const sourceLabel = source === 'gps'
    ? `Device GPS${accuracy !== '' && accuracy != null ? ` (±${accuracy} m)` : ''}`
    : 'Placed on map'

  return <div className={`campus-map ${error ? 'campus-map--invalid' : ''}`}>
    {mapState === 'error'
      ? <div className="campus-map-fallback" data-testid="campus-map-fallback">
        <div className="campus-map-fallback-mark" aria-hidden="true">⌖</div>
        <strong>Farmingdale State College</strong>
        <span>The campus map could not be loaded.</span>
        <small>You can still pin the spot with your device's location, choose the building, and describe where the item was.</small>
      </div>
      : <div className="campus-map-canvas-wrap">
        <div ref={containerRef} className="campus-map-canvas" data-testid="campus-map-canvas" role="application"
          aria-label={readOnly ? 'Campus map showing where the item was lost or found.' : 'Campus map. Click or tap where the item was lost or found to place a pin.'} />
        {mapState === 'loading' && <div className="campus-map-loading" aria-hidden="true">Loading campus map…</div>}
      </div>}

    {!readOnly && <div className="campus-map-actions">
      <button type="button" className="campus-map-button" onClick={locateDevice} disabled={locating}>
        <span aria-hidden="true">◎</span> {locating ? 'Finding your location…' : 'Use my current location (GPS)'}
      </button>
      {hasPin && <button type="button" className="campus-map-button campus-map-button--quiet" onClick={clearPin}>Remove pin</button>}
    </div>}

    <div className="campus-map-readout" data-testid="campus-map-readout">
      <strong>Map pin</strong>
      <span>{hasPin ? `${latitude}, ${longitude} · ${sourceLabel}` : readOnly ? 'No pin' : 'No pin (optional)'}</span>
    </div>
    <p className="campus-map-status" role="status" aria-live="polite">{status}</p>
    {error && <span className="report-error" id="mapLatitude-error" role="alert">{error}</span>}
  </div>
}
