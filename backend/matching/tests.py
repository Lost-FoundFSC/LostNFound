"""Run with: py manage.py test matching
Claude is faked (mocked), so these never use the API key or cost money.

Field names match backend/reports/models.py.
"""
import os
import unittest
from unittest.mock import patch

from .services import find_matches
from django.test import TestCase, override_settings
from django.urls import reverse

from reports.models import LostReport, FoundReport

LOST = {
    "form_id": "L#384834901", "category": "Accessories",
    "item_name": "North Face backpack",
    "description": "black backpack with a red keychain on the zipper, laptop inside",
    "estimated_value": "80.00", "incident_date": "2026-11-10",
    "incident_time": "14:30:00", "campus_location": "Greenley Library",
    "location_details": "second floor study area",
}

FOUND = [
    {"form_id": "F#238832420", "category": "Accessories",
     "item_name": "Black backpack",
     "description": "black backpack turned in, red keychain attached, laptop inside",
     "estimated_value": "", "incident_date": "2026-11-11",
     "incident_time": "", "campus_location": "Greenley Library",
     "location_details": "front desk"},
    {"form_id": "F#111111111", "category": "Electronics",
     "item_name": "Blue water bottle",
     "description": "blue hydro flask with stickers, dent on the bottom",
     "estimated_value": "", "incident_date": "2026-11-11",
     "incident_time": "", "campus_location": "Nold Hall",
     "location_details": ""},
]

CALL = "matching.services._call_claude"


class ClaudeWorksTests(unittest.TestCase):
    @patch(CALL, return_value='{"matches": [{"form_id": "F#238832420", "score": 92, '
                              '"reason": "Same keychain and colour, same building."}]}')
    def test_good_json_is_used(self, _):
        result = find_matches(LOST, FOUND)
        self.assertEqual(result["source"], "claude")
        self.assertEqual(result["matches"][0]["form_id"], "F#238832420")
        self.assertEqual(result["matches"][0]["score"], 92)

    @patch(CALL, return_value='```json\n{"matches": [{"form_id": "F#238832420", "score": 80, "reason": "x"}]}\n```')
    def test_json_in_code_fence_still_works(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["source"], "claude")

    @patch(CALL, return_value='{"matches": [{"form_id": "F#999999999", "score": 95, "reason": "made up"}]}')
    def test_made_up_report_is_dropped(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["matches"], [])

    @patch(CALL, return_value='{"matches": [{"form_id": "f#238832420", "score": 70, "reason": "lowercase id"}]}')
    def test_lowercase_form_id_is_accepted(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["matches"][0]["form_id"], "F#238832420")

    @patch(CALL, return_value='{"matches": [{"form_id": "F#238832420", "score": 500, "reason": "x"}]}')
    def test_score_is_capped_at_100(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["matches"][0]["score"], 100)


class FallbackTests(unittest.TestCase):
    @patch(CALL, return_value="Sure! Here are the matches you asked for.")
    def test_bad_json_uses_fallback(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["source"], "fallback")

    @patch(CALL, side_effect=TimeoutError("too slow"))
    def test_timeout_uses_fallback(self, _):
        self.assertEqual(find_matches(LOST, FOUND)["source"], "fallback")

    @patch.dict(os.environ, {}, clear=True)
    def test_missing_api_key_uses_fallback(self):
        self.assertEqual(find_matches(LOST, FOUND)["source"], "fallback")

    @patch(CALL, side_effect=ConnectionError("no wifi"))
    def test_fallback_ranks_the_right_item_first(self, _):
        result = find_matches(LOST, FOUND)
        self.assertEqual(result["matches"][0]["form_id"], "F#238832420")
        self.assertTrue(all(m["form_id"] != "F#111111111" for m in result["matches"]))

    def test_no_candidates_returns_empty(self):
        self.assertEqual(find_matches(LOST, [])["matches"], [])

    @patch(CALL, side_effect=ConnectionError)
    def test_only_15_items_sent(self, mock_call):
        many = [dict(FOUND[0], form_id=f"F#20000000{i}") for i in range(40)]
        find_matches(LOST, many)
        self.assertEqual(len(mock_call.call_args[0][1]), 15)

class PublicDemoMatchingTests(TestCase):
    @override_settings(PUBLIC_DEMO_MODE=True)
    @patch("matching.services._call_claude")
    def test_demo_uses_fallback_without_claude(self, mock_claude):
        # Create fictional reports in Django's test database.
        lost_data = dict(LOST)
        found_data = dict(FOUND[0])

        lost_data.pop("form_id")
        found_data.pop("form_id")

        # Django's DecimalField requires a number or None.
        found_data["estimated_value"] = None
        found_data["incident_time"] = None

        lost = LostReport.objects.create(**lost_data)
        found = FoundReport.objects.create(**found_data)

        response = self.client.post(
            reverse("match"),
            data={"form_id": lost.form_id},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)

        result = response.json()

        self.assertEqual(result["source"], "fallback")
        self.assertEqual(result["lost_form_id"], lost.form_id)
        self.assertIn("prompt_version", result)
        self.assertTrue(result["matches"])

        self.assertEqual(
            result["matches"][0]["form_id"],
            found.form_id,
        )
        self.assertIn("score", result["matches"][0])
        self.assertIn("reason", result["matches"][0])

        # Most important assertion: no paid AI request.
        mock_claude.assert_not_called()

if __name__ == "__main__":
    unittest.main()
