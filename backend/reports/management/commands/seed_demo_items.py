"""Adds 9 sample items with real photos (local testing only, DEBUG=True).

- 5 items were lost AND found: each has a lost report and a found report that
  are linked to each other and marked Returned, so both sit in the archive.
  These confirmed pairs show the AI matcher how a finder describes an item
  compared with its owner (owners know the brand and model; finders usually
  only describe what they see).
- 4 items are lost reports still open, waiting for someone to find them.

Photos are in reports/sample_data/demo_items/. They were resized, stripped of
metadata, and the laptop's serial number label was blurred.

Run it again safely: reports that already exist are skipped.
    python manage.py seed_demo_items
"""
from datetime import time, timedelta
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from reports.archive import change_status, match_reports
from reports.images import clean_image
from reports.models import (
    FoundReport, FoundReportImage, LostReport, LostReportImage, ReportStatus,
    form_id_exists,
)

PHOTO_DIR = Path(__file__).resolve().parents[2] / 'sample_data' / 'demo_items'


def owner(number):
    return {
        'full_name': f'Sample Owner {number}',
        'email': f'sample.owner{number}@example.com',
        'phone': f'(516) 555-02{number:02d}',
    }


# (lost report, found report, lost photos, found photos, days ago lost, days ago found)
RETURNED_PAIRS = [
    (
        {'form_id': 'L#900000101', 'category': 'Accessories',
         'item_name': 'Herschel gray backpack',
         'description': 'Gray Herschel Supply Company backpack with a fold-over flap held shut by one gray '
                        'strap with a square buckle. "HERSCHEL SUPPLY COMPANY" is pressed into the front. '
                        'Water-resistant, slightly shiny material with gray webbing handles and straps.',
         'estimated_value': '90.00', 'campus_location': 'Greenley Library',
         'location_details': 'Second-floor quiet study tables', **owner(1)},
        {'form_id': 'F#900000101', 'category': 'Accessories',
         'item_name': 'Gray backpack with buckle flap',
         'description': 'Gray backpack made of a smooth, shiny, rain-jacket-like material. Big flap on the '
                        'front closed with one strap and a square metal buckle. Brand name stamped on the '
                        'front. Gray handle on top and adjustable shoulder straps.',
         'campus_location': 'Greenley Library', 'location_details': 'Left under a table on the second floor'},
        ['backpack-1.jpg'], ['backpack-1.jpg', 'backpack-2.jpg'], 40, 39,
    ),
    (
        {'form_id': 'L#900000102', 'category': 'Other',
         'item_name': 'Owala white and gray water bottle',
         'description': 'Owala FreeSip water bottle, white body with a gray lid, dark gray band, and a light '
                        'pink carry loop. Still has the "Push Button" and "Lift to Unlock" stickers on the '
                        'back. A few scuffs near the bottom.',
         'estimated_value': '30.00', 'campus_location': 'Nold Athletic Complex',
         'location_details': 'Bleachers by the basketball court', **owner(2)},
        {'form_id': 'F#900000102', 'category': 'Other',
         'item_name': 'White metal water bottle with gray lid',
         'description': 'White insulated water bottle with a gray flip-up lid and a pink loop on top. Says '
                        '"owala" on the side and the lid. Small instruction stickers on the back. Some scuffs '
                        'on the bottom.',
         'campus_location': 'Nold Athletic Complex', 'location_details': 'Turned in at the front desk'},
        ['water-bottle-1.jpg'], ['water-bottle-1.jpg', 'water-bottle-2.jpg'], 33, 33,
    ),
    (
        {'form_id': 'L#900000103', 'category': 'Clothing',
         'item_name': "Wendy's Biggie beanie",
         'description': 'Yellow knit Wendy\'s beanie with red and white stripes and a red-and-white pom-pom. '
                        '"BIGGIE" is knitted in red across the front and there is a round "Quality is our '
                        'recipe" Wendy\'s patch on the folded cuff.',
         'estimated_value': '20.00', 'campus_location': 'Campus Center',
         'location_details': 'Food court seating', **owner(3)},
        {'form_id': 'F#900000103', 'category': 'Clothing',
         'item_name': 'Yellow winter hat with pom-pom',
         'description': 'Yellow knit winter hat with red and white stripes and a red and white pom-pom. Big red '
                        'letters on the front say BIGGIE. Round patch on the cuff with a red-haired girl.',
         'campus_location': 'Campus Center', 'location_details': 'On a chair near the food court'},
        ['beanie-2.jpg'], ['beanie-2.jpg', 'beanie-1.jpg'], 26, 25,
    ),
    (
        {'form_id': 'L#900000104', 'category': 'Electronics',
         'item_name': 'Apple Pencil USB-C',
         'description': 'White Apple Pencil (USB-C) with one flat side. The end cap slides back to show the '
                        'USB-C charging port. "Pencil" with the Apple logo on the cap.',
         'estimated_value': '79.00', 'campus_location': 'Lupton Hall',
         'location_details': 'Room 120 after a morning lecture', **owner(4)},
        {'form_id': 'F#900000104', 'category': 'Electronics',
         'item_name': 'White stylus pen',
         'description': 'White stylus pen with an Apple logo and the word Pencil on the end. The end slides '
                        'open and there is a charging port underneath.',
         'campus_location': 'Lupton Hall', 'location_details': 'Found on the floor in a classroom'},
        ['apple-pencil-2.jpg'], ['apple-pencil-1.jpg', 'apple-pencil-2.jpg'], 19, 18,
    ),
    (
        {'form_id': 'L#900000105', 'category': 'Electronics',
         'item_name': 'Sony XM6 headphones',
         'description': 'Black Sony WH-1000XM6 noise-cancelling over-ear headphones. The outside of both ear '
                        'cups has lighter worn, scuffed spots. Soft black ear pads and headband.',
         'estimated_value': '450.00', 'campus_location': 'Roosevelt Hall',
         'location_details': 'Lounge couches on the first floor', **owner(5)},
        {'form_id': 'F#900000105', 'category': 'Electronics',
         'item_name': 'Black over-ear headphones',
         'description': 'Black over-ear headphones with "SONY" on both arms. Padded leather-like ear cushions. '
                        'Light worn circles on the outside of the ear cups.',
         'campus_location': 'Roosevelt Hall', 'location_details': 'Left on a couch in the lounge'},
        ['headphones-2.jpg'], ['headphones-1.jpg', 'headphones-2.jpg'], 12, 11,
    ),
]

# Lost reports still waiting for a finder: (report, photos, days ago lost)
PENDING_LOST = [
    ({'form_id': 'L#900000106', 'category': 'Electronics',
      'item_name': 'Razer Blade 14 (2025)',
      'description': 'Black Razer Blade 14 (2025) gaming laptop. The lid has a swirling topographic line '
                     'pattern across it. Two large fan grilles and vents on the bottom.',
      'estimated_value': '2200.00', 'campus_location': 'Whitman Hall',
      'location_details': 'Open computer lab, back row', **owner(6)},
     ['laptop-3.jpg', 'laptop-1.jpg'], 4),
    ({'form_id': 'L#900000107', 'category': 'Electronics',
      'item_name': 'Nintendo Switch 2 Controller',
      'description': 'Black Nintendo Switch 2 Pro Controller with a topographic line pattern on the front '
                     'and a "C" button under the right stick. Light gray shoulder buttons on top and GL / GR '
                     'buttons on the back.',
      'estimated_value': '85.00', 'campus_location': 'Campus Center',
      'location_details': 'Game room', **owner(7)},
     ['controller-2.jpg', 'controller-1.jpg'], 3),
    ({'form_id': 'L#900000108', 'category': 'Electronics',
      'item_name': 'Apple Watch SE (dark blue)',
      'description': 'Apple Watch SE in dark blue (midnight) with a matching dark sport band. The screen is '
                     'scratched and has a small chip near one corner.',
      'estimated_value': '200.00', 'campus_location': 'Nold Athletic Complex',
      'location_details': 'Locker room or weight room', **owner(8)},
     ['apple-watch-2.jpg', 'apple-watch-1.jpg'], 2),
    ({'form_id': 'L#900000109', 'category': 'Electronics',
      'item_name': 'iPad 10th Generation',
      'description': 'iPad (10th generation) in a cream / off-white tri-fold folio case that covers the back '
                     'and folds over the screen. Camera cutout in the corner of the case.',
      'estimated_value': '350.00', 'campus_location': 'Greenley Library',
      'location_details': 'Group study room on the first floor', **owner(9)},
     ['ipad-1.jpg', 'ipad-2.jpg', 'ipad-3.jpg'], 1),
]


def _attach_photos(report, image_model, names):
    for name in names:
        path = PHOTO_DIR / name
        with path.open('rb') as handle:
            upload = ContentFile(handle.read(), name=name)
        image_model.objects.create(report=report, image=clean_image(upload))


def _create(model, fields, days_ago, hour, image_model, photos):
    report = model.objects.create(
        liability_accepted=True,
        incident_date=timezone.localdate() - timedelta(days=days_ago),
        incident_time=time(hour, 30),
        created_at=timezone.now() - timedelta(days=days_ago),
        **fields,
    )
    _attach_photos(report, image_model, photos)
    return report


class Command(BaseCommand):
    help = 'Add 9 sample items with photos: 5 returned lost/found pairs (archived) and 4 open lost reports.'

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError('Sample items may only be seeded when DEBUG=True.')
        missing = [name for name in self._all_photos() if not (PHOTO_DIR / name).exists()]
        if missing:
            raise CommandError(f'Missing sample photos: {", ".join(missing)}')

        created = skipped = 0
        with transaction.atomic():
            for lost_fields, found_fields, lost_photos, found_photos, lost_days, found_days in RETURNED_PAIRS:
                if form_id_exists(lost_fields['form_id']) or form_id_exists(found_fields['form_id']):
                    skipped += 1
                    continue
                lost = _create(LostReport, lost_fields, lost_days, 11, LostReportImage, lost_photos)
                found = _create(FoundReport, found_fields, found_days, 15, FoundReportImage, found_photos)
                match_reports(lost, found.form_id)
                lost.refresh_from_db()
                change_status(lost, ReportStatus.RETURNED)  # archives both, still linked
                created += 1

            for fields, photos, days in PENDING_LOST:
                if form_id_exists(fields['form_id']):
                    skipped += 1
                    continue
                _create(LostReport, fields, days, 13, LostReportImage, photos)
                created += 1

        self.stdout.write(self.style.SUCCESS(
            f'Added {created} sample items; skipped {skipped} that already existed.'
        ))

    @staticmethod
    def _all_photos():
        names = set()
        for _, _, lost_photos, found_photos, _, _ in RETURNED_PAIRS:
            names.update(lost_photos + found_photos)
        for _, photos, _ in PENDING_LOST:
            names.update(photos)
        return sorted(names)
