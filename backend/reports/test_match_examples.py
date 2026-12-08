"""seed_match_examples: 5 confirmed lost/found pairs per category for the AI matcher."""
from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from matching.examples import MAX_EXAMPLES, confirmed_examples
from reports.locations import CAMPUS_LOCATIONS
from reports.models import ArchivedReport, FoundReport, LostReport

CATEGORIES = ['Electronics', 'Clothing', 'Accessories', 'Wallets & IDs', 'Books', 'Other']


def seed(**options):
    out = StringIO()
    call_command('seed_match_examples', stdout=out, **options)
    return out.getvalue()


@override_settings(DEBUG=True)
class SeedMatchExamplesTests(TestCase):

    def test_five_examples_for_every_category(self):
        self.assertIn('Added 30', seed())
        for category in CATEGORIES:
            examples = confirmed_examples(category)
            self.assertEqual(len(examples), MAX_EXAMPLES, category)
            for pair in examples:
                self.assertEqual(pair['lost']['category'], category)
                self.assertEqual(pair['found']['category'], category)

    def test_pairs_are_archived_returned_and_linked(self):
        seed()
        self.assertEqual(LostReport.objects.count() + FoundReport.objects.count(), 0)  # not in search
        for lost in ArchivedReport.objects.filter(report_type='lost'):
            found = ArchivedReport.objects.get(form_id=lost.matched_form_id)
            self.assertEqual((lost.status, found.status), ('returned', 'returned'))
            self.assertEqual(found.matched_form_id, lost.form_id)
            self.assertGreaterEqual(found.incident_date, lost.incident_date)
            self.assertIn(lost.campus_location, CAMPUS_LOCATIONS)
            self.assertIn(found.campus_location, CAMPUS_LOCATIONS)

    def test_no_personal_details_reach_the_ai(self):
        seed()
        for pair in confirmed_examples('Electronics'):
            for report in pair.values():
                self.assertNotIn('email', report)
                self.assertNotIn('full_name', report)
        self.assertFalse(ArchivedReport.objects.filter(report_type='found').exclude(email='').exists())

    def test_running_again_adds_nothing(self):
        seed()
        self.assertIn('Added 0', seed())
        self.assertEqual(ArchivedReport.objects.count(), 60)

    @override_settings(DEBUG=False)
    def test_live_site_needs_the_flag(self):
        with self.assertRaises(CommandError):
            seed()
        self.assertIn('Added 30', seed(allow_production=True))
