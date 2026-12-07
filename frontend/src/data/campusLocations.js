/**
 * Farmingdale State College locations for the report form.
 *
 * Building names come from the official FSC campus map legend
 * (2350 Broadhollow Road, Farmingdale, NY 11735). Conklin Hall is listed
 * under its current name, Quintyne Hall.
 *
 * Must match backend/reports/locations.py exactly (same names, same order);
 * a backend test checks this. Keep the names in double quotes.
 */
export const CAMPUS_BUILDINGS = Object.freeze([
  "Alumni Hall",
  "Campus Center",
  "Campus Commons",
  "Children's Center",
  "Cutler Hall",
  "Dewey Hall",
  "Gleeson Hall",
  "Greenhouse",
  "Greenley Library",
  "Hale Hall",
  "Health & Wellness Center",
  "Heating Plant",
  "Hicks Hall",
  "Hooper Hall",
  "Horton Hall",
  "Knapp Hall",
  "Laffin Hall",
  "Lehman Hall",
  "Lupton Hall",
  "Memorial Hall",
  "Nold Athletic Complex",
  "Orchard Hall",
  "Quintyne Hall (formerly Conklin Hall)",
  "Roosevelt Hall",
  "School of Business",
  "Service Building",
  "Sinclair Hall",
  "Smart Energy House",
  "The Cottage",
  "Thompson Hall",
  "University Police Headquarters",
  "Ward Hall",
  "Whitman Hall",
])

/** Places that are not a single building. */
export const CAMPUS_OTHER_LOCATIONS = Object.freeze([
  "Bunche Plaza",
  "Great Lawn",
  "Parking lot",
  "Campus shuttle / bus stop",
  "Outdoors / walkway",
  "Aviation Center (Republic Airport)",
  "Other / Unsure",
])

export const CAMPUS_LOCATIONS = Object.freeze([...CAMPUS_BUILDINGS, ...CAMPUS_OTHER_LOCATIONS])

/** Center of the main campus, used to open the map. */
export const CAMPUS_CENTER = Object.freeze({ lat: 40.7529, lng: -73.4266 })

/**
 * Area a map pin must fall inside (main campus with some margin).
 * Same numbers as CAMPUS_BOUNDS in backend/reports/locations.py.
 * The Aviation Center at Republic Airport is outside this area.
 */
export const CAMPUS_BOUNDS = Object.freeze({ south: 40.744, north: 40.762, west: -73.44, east: -73.415 })

export function isOnCampus(lat, lng) {
  const latitude = Number(lat)
  const longitude = Number(lng)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false
  return latitude >= CAMPUS_BOUNDS.south && latitude <= CAMPUS_BOUNDS.north
    && longitude >= CAMPUS_BOUNDS.west && longitude <= CAMPUS_BOUNDS.east
}

// Same limit as MAX_GPS_ACCURACY_METERS in backend/reports/locations.py.
export const MAX_GPS_ACCURACY_METERS = 5000

/** Messages shown under the campus map (CampusMapPicker). */
export const MAP_MESSAGES = Object.freeze({
  offCampusClick: 'That spot is off campus. Place the pin on the Farmingdale State College campus.',
  locating: 'Finding your location…',
  noGeolocation: 'This browser cannot share its location. Place the pin on the map or describe the location below.',
  gpsDenied: 'Location access was blocked. Allow location for this site in your browser settings, or place the pin on the map.',
  gpsFailed: 'Could not get your location. Try again, place the pin on the map, or describe the location below.',
  gpsOffCampus: 'Your device appears to be off campus, so its location was not used. Place the pin on the map instead.',
  gpsTooRough: 'Your device could only find a rough location, so it was not used. Place the pin on the map instead.',
  cleared: 'Pin removed.',
})
