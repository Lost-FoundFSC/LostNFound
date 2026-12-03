"""Farmingdale State College locations used by the report form.

Building names come from the official FSC campus map legend
(2350 Broadhollow Road, Farmingdale, NY 11735). Conklin Hall is listed under
its current name, Quintyne Hall.

Keep CAMPUS_LOCATIONS in the same order as frontend/src/data/campusLocations.js.
A test checks that the two lists match.
"""
from decimal import Decimal

CAMPUS_BUILDINGS = [
    'Alumni Hall',
    'Campus Center',
    'Campus Commons',
    "Children's Center",
    'Cutler Hall',
    'Dewey Hall',
    'Gleeson Hall',
    'Greenhouse',
    'Greenley Library',
    'Hale Hall',
    'Health & Wellness Center',
    'Heating Plant',
    'Hicks Hall',
    'Hooper Hall',
    'Horton Hall',
    'Knapp Hall',
    'Laffin Hall',
    'Lehman Hall',
    'Lupton Hall',
    'Memorial Hall',
    'Nold Athletic Complex',
    'Orchard Hall',
    'Quintyne Hall (formerly Conklin Hall)',
    'Roosevelt Hall',
    'School of Business',
    'Service Building',
    'Sinclair Hall',
    'Smart Energy House',
    'The Cottage',
    'Thompson Hall',
    'University Police Headquarters',
    'Ward Hall',
    'Whitman Hall',
]

# Places that are not a single building.
CAMPUS_OTHER_LOCATIONS = [
    'Bunche Plaza',
    'Great Lawn',
    'Parking lot',
    'Campus shuttle / bus stop',
    'Outdoors / walkway',
    'Aviation Center (Republic Airport)',
    'Other / Unsure',
]

CAMPUS_LOCATIONS = CAMPUS_BUILDINGS + CAMPUS_OTHER_LOCATIONS

# Area a map pin must fall inside: the main campus, with some margin.
# Campus center is about 40.7529 N, 73.4266 W. The Aviation Center at
# Republic Airport is off this map; describe it in the location details.
CAMPUS_BOUNDS = {
    'south': Decimal('40.744000'),
    'north': Decimal('40.762000'),
    'west': Decimal('-73.440000'),
    'east': Decimal('-73.415000'),
}

# GPS accuracy above this (meters) is not useful for finding an item.
MAX_GPS_ACCURACY_METERS = 5000


def is_on_campus(latitude, longitude):
    latitude, longitude = Decimal(str(latitude)), Decimal(str(longitude))
    return (
        CAMPUS_BOUNDS['south'] <= latitude <= CAMPUS_BOUNDS['north']
        and CAMPUS_BOUNDS['west'] <= longitude <= CAMPUS_BOUNDS['east']
    )
