"""Adds 5 confirmed lost/found pairs for every category, for the AI matcher.

The AI matcher (matching/examples.py) sends Claude up to 5 confirmed pairs
from the same category as the lost report it is scoring. A confirmed pair is
a lost report and a found report that Campus Security linked and marked
Returned. Each pair here shows the same item described twice:

- the owner's lost report names the brand and model, as owners do;
- the finder's found report only says what the item looks like.

All pairs go straight to the archive as Returned, so they never appear in
search or on anyone's dashboard. They hold no real personal details: the
owner is "Sample owner" with an example.com email, and finders leave no
contact details.

Runs safely more than once: pairs that already exist are skipped.
    python manage.py seed_match_examples
On the live site (DEBUG=False), add --allow-production:
    python manage.py seed_match_examples --allow-production
"""
from datetime import time, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from reports.archive import change_status, match_reports
from reports.models import FoundReport, LostReport, ReportStatus, form_id_exists

# (category, owner's lost report, finder's found report, days ago lost, days later found)
# Each report: (item name, description, campus location, location details)
PAIRS = [
    # ------------------------------------------------------------ Electronics
    ('Electronics',
     ('Apple AirPods Pro (2nd gen)', 'AirPods Pro 2 in a white MagSafe case with a clear '
      'silicone cover and a small scratch near the hinge.', 'Greenley Library',
      'Second-floor study tables by the windows'),
     ('White earbuds case', 'Small white wireless earbud case in a clear rubber cover. '
      'Scratch on one side near the lid.', 'Greenley Library', 'Left on a study table upstairs'),
     30, 1),
    ('Electronics',
     ('Samsung Galaxy S24 in black Spigen case', 'Black Samsung Galaxy S24 in a black Spigen '
      'Tough Armor case with a kickstand. Cracked screen protector in the top corner.',
      'Campus Center', 'Food court, near the pizza counter'),
     ('Black phone in thick case', 'Black Android phone in a heavy black case with a stand on '
      'the back. Screen protector is cracked at the top.', 'Campus Center', 'Food court table'),
     25, 0),
    ('Electronics',
     ('Anker 20,000mAh power bank', 'Gray Anker PowerCore portable charger with a USB-C cable '
      'wrapped around it with a blue velcro tie.', 'Lupton Hall', 'Room 112, back row'),
     ('Gray battery pack with cable', 'Gray rectangular phone battery pack, cable tied to it '
      'with a blue strap.', 'Lupton Hall', 'Under a desk in a classroom'),
     18, 2),
    ('Electronics',
     ('Logitech MX Master 3S mouse', 'Graphite Logitech MX Master 3S wireless mouse with a '
      'worn thumb rest and a Farmingdale sticker on the bottom.', 'Whitman Hall',
      'Computer lab, third row'),
     ('Dark gray computer mouse', 'Large dark gray wireless mouse with a thumb rest. Has a '
      'green college sticker underneath.', 'Whitman Hall', 'Computer lab'),
     40, 1),
    ('Electronics',
     ('Beats Studio Pro headphones (navy)', 'Navy blue Beats Studio Pro over-ear headphones in '
      'a navy soft case. Left ear cushion is peeling a little.', 'Nold Athletic Complex',
      'Bleachers by the indoor track'),
     ('Dark blue headphones in case', 'Dark blue over-ear headphones inside a matching zip '
      'case. One ear pad is peeling.', 'Nold Athletic Complex', 'Track bleachers'),
     12, 1),

    # --------------------------------------------------------------- Clothing
    ('Clothing',
     ('Patagonia Better Sweater (gray, M)', "Heather gray Patagonia Better Sweater quarter-zip, "
      "men's medium, small hole near the left cuff.", 'School of Business',
      'Lecture hall 120, back row'),
     ('Gray fleece pullover', 'Gray fleece quarter-zip pullover, medium, small hole by one '
      'sleeve cuff.', 'School of Business', 'Left on a chair in a lecture hall'),
     35, 1),
    ('Clothing',
     ('Nike Tech Fleece hoodie (black)', 'Black Nike Tech Fleece full-zip hoodie, size large, '
      'with a white swoosh on the chest and earbuds left in the pocket.', 'Campus Center',
      'Lounge couches upstairs'),
     ('Black zip-up hoodie', 'Black zip hoodie, large, white check logo on the chest. Earbuds '
      'were in the pocket.', 'Campus Center', 'On a lounge couch'),
     22, 0),
    ('Clothing',
     ("Carhartt beanie (brown)", "Brown Carhartt watch beanie with the square logo patch on "
      "the cuff.", 'Outdoors / walkway', 'Path between Hale Hall and Lupton Hall'),
     ('Brown knit hat', 'Brown knit winter hat with a small square patch on the front fold.',
      'Outdoors / walkway', 'On the walkway near Hale Hall'),
     9, 1),
    ('Clothing',
     ('The North Face Nuptse puffer jacket', "Black The North Face 1996 Nuptse puffer, women's "
      "small, keys and a hair tie in the right pocket.", 'Roosevelt Hall', 'Coat hooks outside room 205'),
     ('Black puffer jacket', 'Short black puffy winter jacket, small. Keys and a hair tie in '
      'one pocket.', 'Roosevelt Hall', 'Hanging on hooks in the hallway'),
     15, 1),
    ('Clothing',
     ('Farmingdale Rams crewneck (green)', 'Green Farmingdale State Rams crewneck sweatshirt, '
      'size XL, bleach spot on the back.', 'Hale Hall', 'Room 102'),
     ('Green college sweatshirt', 'Green crewneck sweatshirt with FSC Rams printed on it, XL, '
      'light spot on the back.', 'Hale Hall', 'Left on a desk'),
     28, 2),

    # ------------------------------------------------------------ Accessories
    ('Accessories',
     ('JanSport SuperBreak backpack (red)', 'Red JanSport SuperBreak backpack with a calculus '
      'notebook and a keychain of a small rubber duck.', 'Greenley Library', 'First-floor lobby'),
     ('Red backpack with duck keychain', 'Red school backpack, has a small rubber duck keychain '
      'and a math notebook inside.', 'Greenley Library', 'Near the entrance'),
     20, 0),
    ('Accessories',
     ('Ray-Ban Wayfarer sunglasses', 'Black Ray-Ban Wayfarer sunglasses in a brown Ray-Ban '
      'case, left lens slightly scratched.', 'Great Lawn', 'Near the picnic tables'),
     ('Black sunglasses in brown case', 'Black sunglasses inside a brown clip case, one lens '
      'has a scratch.', 'Great Lawn', 'On a picnic table'),
     45, 1),
    ('Accessories',
     ('Honda car key with Rams lanyard', "Honda Civic key fob on a green Farmingdale Rams "
      "lanyard with a gym membership tag.", 'Parking lot', 'Lot 2 near the shuttle stop'),
     ('Car key on green lanyard', 'Car key fob with an H logo on a green college lanyard, gym '
      'tag attached.', 'Parking lot', 'On the ground in a parking lot'),
     7, 0),
    ('Accessories',
     ('Fossil Gen 6 smartwatch strap', 'Brown leather Fossil watch strap, 22mm, with a silver '
      'buckle. Came off my watch.', 'Thompson Hall', 'Hallway outside the chemistry labs'),
     ('Brown leather watch band', 'Brown leather watch band with a silver buckle, no watch '
      'attached.', 'Thompson Hall', 'Hallway floor'),
     33, 1),
    ('Accessories',
     ('Hydro Flask 32 oz (lilac)', 'Lilac Hydro Flask 32 oz with a straw lid and a Taylor '
      'Swift sticker near the bottom.', 'Health & Wellness Center', 'Front desk area'),
     ('Purple water bottle with sticker', 'Light purple metal water bottle with a straw lid '
      'and a singer sticker on it.', 'Health & Wellness Center', 'Waiting room'),
     11, 0),

    # ---------------------------------------------------------- Wallets & IDs
    ('Wallets & IDs',
     ('Coach bifold wallet (black)', 'Black Coach leather bifold wallet with my Farmingdale '
      'ID, a debit card, and a coffee punch card.', 'Campus Center', 'Bookstore checkout line'),
     ('Black leather wallet', 'Black leather fold wallet with a student ID, a bank card, and '
      'a coffee card inside.', 'Campus Center', 'Near the bookstore registers'),
     16, 0),
    ('Wallets & IDs',
     ('Farmingdale student ID card', 'Farmingdale State College ID card in a clear sleeve on '
      'a blue lanyard.', 'Knapp Hall', 'Room 210'),
     ('College ID on blue lanyard', 'Student ID card in a clear holder on a blue lanyard.',
      'Knapp Hall', 'On the floor of a classroom'),
     5, 0),
    ('Wallets & IDs',
     ('Ridge carbon fiber wallet', 'Ridge minimalist wallet in carbon fiber with a money clip '
      'and about six cards.', 'Nold Athletic Complex', 'Locker room bench'),
     ('Slim metal card holder', 'Thin black metal card holder with a clip on the back, has '
      'several cards.', 'Nold Athletic Complex', 'Locker room'),
     24, 1),
    ('Wallets & IDs',
     ('Pink Kate Spade card case', 'Pink Kate Spade card case with a spade logo, holds my '
      'license and a Starbucks card.', 'Orchard Hall', 'Lounge near the elevator'),
     ('Pink card holder', 'Small pink card holder with a black logo, a license and a coffee '
      'gift card inside.', 'Orchard Hall', 'Lounge'),
     19, 1),
    ('Wallets & IDs',
     ('Brown Fossil wallet with MetroCard', 'Brown Fossil trifold wallet with a MetroCard and '
      'a library card.', 'Campus shuttle / bus stop', 'Shuttle stop by the Campus Center'),
     ('Brown wallet with transit card', 'Brown tri-fold wallet with a subway card and a '
      'library card.', 'Campus shuttle / bus stop', 'Bench at the shuttle stop'),
     38, 0),

    # ------------------------------------------------------------------ Books
    ('Books',
     ('Campbell Biology 12th edition', 'Campbell Biology 12th edition hardcover with sticky '
      'notes in chapter 7 and my name inside the cover.', 'Gleeson Hall', 'Lecture hall 102'),
     ('Thick biology textbook', 'Large hardcover biology textbook, sticky notes in it, a name '
      'written inside the front cover.', 'Gleeson Hall', 'Left in a lecture hall'),
     27, 1),
    ('Books',
     ('Five Star 5-subject notebook (blue)', 'Blue Five Star five-subject notebook with '
      'accounting notes and a coffee stain on the cover.', 'School of Business', 'Room 214'),
     ('Blue spiral notebook', 'Blue thick spiral notebook with accounting notes, stain on the '
      'front cover.', 'School of Business', 'On a desk'),
     14, 0),
    ('Books',
     ('Introduction to Algorithms (CLRS)', 'Introduction to Algorithms, 4th edition, with a '
      'Farmingdale used-book sticker and highlighting in chapter 15.', 'Whitman Hall',
      'Math tutoring center'),
     ('Algorithms textbook', 'Big white computer science textbook about algorithms, '
      'highlighted pages and a used-book sticker.', 'Whitman Hall', 'Tutoring center'),
     31, 1),
    ('Books',
     ('Moleskine sketchbook (black)', 'Black Moleskine sketchbook with architecture drawings '
      'and an elastic band.', 'Lehman Hall', 'Studio room 108'),
     ('Black sketchbook', 'Small black hardcover sketchbook with building drawings, elastic '
      'strap.', 'Lehman Hall', 'Art studio'),
     21, 1),
    ('Books',
     ('The Great Gatsby (Scribner paperback)', 'Scribner paperback of The Great Gatsby with '
      'annotations and a bus ticket used as a bookmark.', 'Greenley Library', 'Quiet floor'),
     ('Gatsby paperback', 'Paperback copy of The Great Gatsby with notes in the margins and a '
      'ticket stub inside.', 'Greenley Library', 'Third floor'),
     8, 0),

    # ------------------------------------------------------------------ Other
    ('Other',
     ('TI-84 Plus CE calculator (red)', 'Red TI-84 Plus CE graphing calculator with a black '
      'slide cover, initials JR scratched on the back.', 'Whitman Hall', 'Room 301'),
     ('Red graphing calculator', 'Red graphing calculator with a black cover, letters '
      'scratched on the back.', 'Whitman Hall', 'Classroom desk'),
     17, 0),
    ('Other',
     ('Totes compact umbrella (navy)', 'Navy Totes auto-open umbrella with a wrist strap and a '
      'bent spoke.', 'Hale Hall', 'Umbrella stand at the main entrance'),
     ('Dark blue folding umbrella', 'Navy small folding umbrella, one rib is bent, has a wrist '
      'strap.', 'Hale Hall', 'By the front doors'),
     10, 0),
    ('Other',
     ('Stanley Quencher 40 oz (cream)', 'Cream Stanley Quencher 40 oz tumbler with a straw and '
      'my name on a label.', 'Laffin Hall', 'Room 107'),
     ('Large cream tumbler', 'Big cream-colored cup with a handle and straw, has a name label.',
      'Laffin Hall', 'Left on a windowsill'),
     6, 1),
    ('Other',
     ('Wilson basketball', 'Wilson Evolution indoor basketball with my initials in marker.',
      'Nold Athletic Complex', 'Main gym, court 2'),
     ('Indoor basketball', 'Brown indoor basketball with initials written on it in marker.',
      'Nold Athletic Complex', 'Gym floor'),
     29, 0),
    ('Other',
     ('Lab goggles (Uvex, clear)', 'Clear Uvex chemistry lab goggles with my name on tape on '
      'the strap.', 'Thompson Hall', 'Chemistry lab 210'),
     ('Clear safety goggles', 'Clear lab safety goggles with a tape name label on the band.',
      'Thompson Hall', 'Lab bench'),
     13, 0),
]

FIRST_NUMBER = 700000001  # form IDs L#700000001 / F#700000001 and up


def _create(model, number, category, report, days_ago, hour, owner):
    item_name, description, location, details = report
    created = timezone.now() - timedelta(days=days_ago)
    fields = dict(
        form_id=f'{model.REPORT_TYPE[0].upper()}#{number}',
        liability_accepted=True,
        category=category,
        item_name=item_name,
        description=description,
        campus_location=location,
        location_details=details,
        incident_date=timezone.localdate() - timedelta(days=days_ago),
        incident_time=time(hour, 30),
        created_at=created,
    )
    if owner:
        fields.update(full_name='Sample owner', email=f'sample.owner.{number}@example.com')
    return model.objects.create(**fields)


class Command(BaseCommand):
    help = 'Add 5 confirmed lost/found pairs per category so the AI matcher has examples.'

    def add_arguments(self, parser):
        parser.add_argument('--allow-production', action='store_true',
                            help='Allow running when DEBUG=False (the live site).')

    def handle(self, *args, **options):
        if not settings.DEBUG and not options['allow_production']:
            raise CommandError('Add --allow-production to run this on the live site.')

        created = skipped = 0
        with transaction.atomic():
            for index, (category, lost, found, days_ago, found_after) in enumerate(PAIRS):
                number = FIRST_NUMBER + index
                if form_id_exists(f'L#{number}') or form_id_exists(f'F#{number}'):
                    skipped += 1
                    continue
                lost_report = _create(LostReport, number, category, lost, days_ago, 10, owner=True)
                found_report = _create(FoundReport, number, category, found,
                                       max(days_ago - found_after, 0), 15, owner=False)
                match_reports(lost_report, found_report.form_id)
                lost_report.refresh_from_db()
                change_status(lost_report, ReportStatus.RETURNED)  # archives both, still linked
                created += 1

        self.stdout.write(self.style.SUCCESS(
            f'Added {created} confirmed match examples; skipped {skipped} that already existed.'
        ))
