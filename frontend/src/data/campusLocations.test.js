import { describe, expect, it } from 'vitest'
import { CAMPUS_BOUNDS, CAMPUS_BUILDINGS, CAMPUS_CENTER, CAMPUS_LOCATIONS, CAMPUS_OTHER_LOCATIONS, isOnCampus } from './campusLocations'
import { validateReport } from '../utils/reportValidation'

describe('campus locations', () => {
  it('lists buildings and other areas without duplicates', () => {
    expect(CAMPUS_LOCATIONS).toEqual([...CAMPUS_BUILDINGS, ...CAMPUS_OTHER_LOCATIONS])
    expect(new Set(CAMPUS_LOCATIONS.map(name => name.toLowerCase())).size).toBe(CAMPUS_LOCATIONS.length)
  })

  it('includes the main campus buildings', () => {
    for (const building of ['Campus Center', 'Greenley Library', 'Hale Hall', 'Laffin Hall', 'Lupton Hall',
      'Nold Athletic Complex', 'Roosevelt Hall', 'School of Business', 'Thompson Hall', 'Whitman Hall']) {
      expect(CAMPUS_BUILDINGS).toContain(building)
    }
  })

  it('ends with Other / Unsure', () => {
    expect(CAMPUS_LOCATIONS.at(-1)).toBe('Other / Unsure')
  })
})

describe('isOnCampus', () => {
  it('accepts the campus center and rejects places off campus', () => {
    expect(isOnCampus(CAMPUS_CENTER.lat, CAMPUS_CENTER.lng)).toBe(true)
    expect(isOnCampus('40.752114', '-73.427983')).toBe(true)
    expect(isOnCampus(40.7288, -73.4134)).toBe(false) // Republic Airport
    expect(isOnCampus(CAMPUS_BOUNDS.north + 0.001, CAMPUS_CENTER.lng)).toBe(false)
    expect(isOnCampus('', '')).toBe(false)
    expect(isOnCampus('abc', -73.42)).toBe(false)
  })
})

describe('validateReport map pin', () => {
  const valid = {
    reportType: 'found', fullName: '', email: '', studentId: '', phone: '', category: 'Electronics',
    itemName: 'Phone', description: 'Black case', estimatedValue: '', incidentDate: '2026-10-11', incidentTime: '09:15',
    campusLocation: '', locationDetails: '', mapLatitude: '', mapLongitude: '', mapSource: '', mapAccuracy: '',
    liabilityAccepted: true,
  }

  it('allows no pin or a pin on campus', () => {
    expect(validateReport(valid)).toEqual({})
    expect(validateReport({ ...valid, mapLatitude: '40.752114', mapLongitude: '-73.427983', mapSource: 'map' })).toEqual({})
  })

  it('rejects a pin off campus or with one coordinate', () => {
    expect(validateReport({ ...valid, mapLatitude: '40.728800', mapLongitude: '-73.413400' }))
      .toHaveProperty('mapLatitude')
    expect(validateReport({ ...valid, mapLatitude: '40.752114' })).toHaveProperty('mapLatitude')
  })
})
