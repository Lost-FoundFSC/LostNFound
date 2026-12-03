"""Tests for `python manage.py seed_demo_items` and the confirmed-match
examples it gives the AI matcher."""
import json
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from PIL import Image

from matching.examples import confirmed_examples
from matching.prompts import build_user_message

from .models import ArchivedReport, FoundReport, LostReport, ReportStatus
from .tests import TempMediaMixin


def seed():
    with override_settings(DEBUG=True):
        out = StringIO()
        call_command('seed_demo_items', stdout=out)
        return out.getvalue()


class SeedDemoItemsTests(TempMediaMixin, TestCase):

    def test_five_returned_pairs_are_archived_and_linked(self):
        seed()
        lost = ArchivedReport.objects.filter(report_type='lost')
        found = ArchivedReport.objects.filter(report_type='found')
        self.assertEqual((lost.count(), found.count()), (5, 5))
        for report in lost:
            partner = ArchivedReport.objects.get(form_id=report.matched_form_id)
            self.assertEqual(partner.report_type, 'found')
            self.assertEqual(partner.matched_form_id, report.form_id)
            self.assertEqual((report.status, partner.status), (ReportStatus.RETURNED, ReportStatus.RETURNED))
            self.assertGreaterEqual(partner.incident_date, report.incident_date)
            self.assertTrue(report.images.exists())
            self.assertTrue(partner.images.exists())

    def test_owner_names_items_and_finder_describes_them(self):
        seed()
        names = dict(ArchivedReport.objects.values_list('form_id', 'item_name'))
        self.assertEqual(names['L#900000101'], 'Herschel gray backpack')
        self.assertEqual(names['F#900000101'], 'Gray backpack with buckle flap')
        self.assertEqual(names['L#900000105'], 'Sony XM6 headphones')
        self.assertFalse(ArchivedReport.objects.get(form_id='F#900000101').email)  # finder left no contact

    def test_four_lost_items_are_still_open(self):
        seed()
        open_lost = LostReport.objects.order_by('form_id')
        self.assertEqual([r.item_name for r in open_lost], [
            'Razer Blade 14 (2025)', 'Nintendo Switch 2 Controller',
            'Apple Watch SE (dark blue)', 'iPad 10th Generation',
        ])
        for report in open_lost:
            self.assertEqual(report.status, ReportStatus.REPORTED)
            self.assertEqual(report.matched_form_id, '')
            self.assertTrue(report.images.exists())
            self.assertIsNotNone(report.incident_time)

    def test_photos_are_clean(self):
        seed()
        report = LostReport.objects.get(form_id='L#900000106')
        for image in report.images.all():
            with image.image.open('rb') as handle:
                photo = Image.open(handle)
                self.assertLessEqual(max(photo.size), 4000)
                self.assertEqual(dict(photo.getexif()), {})

    def test_running_twice_adds_nothing(self):
        seed()
        self.assertIn('skipped 9', seed())
        self.assertEqual(ArchivedReport.objects.count() + LostReport.objects.count(), 14)

    def test_refuses_without_debug(self):
        with override_settings(DEBUG=False), self.assertRaises(CommandError):
            call_command('seed_demo_items', stdout=StringIO())


class ConfirmedExamplesTests(TempMediaMixin, TestCase):

    def test_examples_are_returned_pairs_without_personal_details(self):
        seed()
        examples = confirmed_examples('Other')
        self.assertEqual(len(examples), 1)
        text = json.dumps(examples)
        self.assertNotIn('sample.owner', text)
        self.assertNotIn('555-', text)
        self.assertNotIn('form_id', text)
        pair = next(e for e in examples if e['lost']['item_name'] == 'Owala white and gray water bottle')
        self.assertEqual(pair['found']['item_name'], 'White metal water bottle with gray lid')

    def test_only_same_category_pairs_are_used(self):
        seed()
        clothing = confirmed_examples('Clothing')
        self.assertEqual([e['lost']['item_name'] for e in clothing], ["Wendy's Biggie beanie"])
        electronics = confirmed_examples('Electronics')
        self.assertEqual(len(electronics), 2)  # Apple Pencil and Sony headphones
        for example in electronics:
            self.assertEqual((example['lost']['category'], example['found']['category']), ('Electronics', 'Electronics'))
        self.assertEqual(confirmed_examples('Books'), [])
        self.assertEqual(confirmed_examples(''), [])

    def test_examples_go_into_the_prompt(self):
        message = build_user_message({'item_name': 'x'}, [], [{'lost': {'item_name': 'A'}, 'found': {'item_name': 'B'}}])
        self.assertTrue(message.startswith('CONFIRMED PAST MATCHES'))
        self.assertIn('LOST ITEM REPORT', message)
        self.assertNotIn('CONFIRMED', build_user_message({'item_name': 'x'}, []))

    @patch('matching.services._call_claude', return_value='{"matches": []}')
    def test_match_endpoint_sends_examples_to_claude(self, mock_call):
        seed()
        watch = LostReport.objects.get(form_id='L#900000108')
        FoundReport.objects.create(
            category='Electronics', item_name='Dark smartwatch', description='Scratched screen',
            incident_date=watch.incident_date, incident_time=watch.incident_time, liability_accepted=True,
        )
        response = self.client.post('/api/match/', {'form_id': 'L#900000108'}, content_type='application/json')
        self.assertEqual(response.status_code, 200)
        examples = mock_call.call_args[0][2]
        self.assertEqual(len(examples), 2)
        self.assertTrue(all(e['lost']['category'] == 'Electronics' for e in examples))
