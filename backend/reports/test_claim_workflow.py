"""Claims from start to finish: approving a claim returns the item (both
reports archived), other pending claims are closed, a rejected claim can be
tried again, finders can't claim their own item, Campus Security sees item
names in the claim list, and possible matches are private."""
from django.contrib.auth.models import Group, User
from django.core.cache import cache
from rest_framework.test import APITestCase

from .archive import find_report
from .models import ArchivedReport, FoundReport, ItemClaim, LostReport

PROOF = 'White ram patch on the side and a torn zipper pull.'


def make(model, user, **fields):
    data = dict(
        liability_accepted=True, category='Clothing', item_name='Olive carry-on duffel',
        description='Olive duffel bag with a white ram patch', campus_location='Campus Center',
        full_name='Student', email='student@farmingdale.edu', submitted_by=user,
    )
    data.update(fields)
    return model.objects.create(**data)


def url_id(form_id):
    return form_id.replace('#', '')


class ClaimWorkflowTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.student = User.objects.create_user('R01234567', email='s@farmingdale.edu', password='x',
                                                first_name='Sam', last_name='Rivera')
        self.other = User.objects.create_user('R07654321', email='o@farmingdale.edu', password='x')
        self.finder = User.objects.create_user('R01111111', email='f@farmingdale.edu', password='x')
        self.security = User.objects.create_user('security', email='sec@farmingdale.edu', password='x')
        self.security.groups.add(Group.objects.get_or_create(name='Campus Security')[0])
        self.found = make(FoundReport, self.finder, email='')
        self.lost = make(LostReport, self.student, item_name='Olive duffel bag')

    def claim(self, user, **body):
        self.client.force_authenticate(user)
        return self.client.post(f'/api/reports/{url_id(self.found.form_id)}/claim/',
                                {'ownership_proof': PROOF, **body}, format='json')

    def decide(self, claim_id, status, notes='Checked the patch.'):
        self.client.force_authenticate(self.security)
        return self.client.patch(f'/api/reports/claims/{claim_id}/',
                                 {'status': status, 'security_notes': notes}, format='json')

    def test_approving_returns_item_and_archives_both_reports(self):
        claim_id = self.claim(self.student, lost_report_form_id=self.lost.form_id).data['id']
        response = self.decide(claim_id, 'approved')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['report_status'], 'returned')
        found = find_report(self.found.form_id)
        lost = find_report(self.lost.form_id)
        self.assertIsInstance(found, ArchivedReport)
        self.assertIsInstance(lost, ArchivedReport)
        self.assertEqual((found.status, lost.status), ('returned', 'returned'))
        self.assertEqual((found.matched_form_id, lost.matched_form_id), (self.lost.form_id, self.found.form_id))
        # Both show up under Archived reports.
        archived = self.client.get('/api/reports/archive/').data
        self.assertEqual({r['formId'] for r in archived}, {self.found.form_id, self.lost.form_id})

    def test_approving_without_a_linked_lost_report_still_archives_the_item(self):
        claim_id = self.claim(self.student).data['id']
        self.decide(claim_id, 'approved')
        self.assertEqual(find_report(self.found.form_id).status, 'returned')
        self.assertIsInstance(find_report(self.lost.form_id), LostReport)  # not linked, stays open

    def test_other_pending_claims_are_closed_when_item_is_returned(self):
        mine = self.claim(self.student).data['id']
        theirs = self.claim(self.other).data['id']
        self.decide(mine, 'approved')
        other = ItemClaim.objects.get(pk=theirs)
        self.assertEqual(other.status, 'rejected')
        self.assertIn('returned to its owner', other.security_notes)

    def test_marking_returned_from_the_report_also_closes_claims(self):
        claim_id = self.claim(self.student).data['id']
        self.client.force_authenticate(self.security)
        self.client.patch(f'/api/reports/{url_id(self.found.form_id)}/', {'status': 'returned'}, format='json')
        self.assertEqual(ItemClaim.objects.get(pk=claim_id).status, 'rejected')

    def test_rejecting_does_not_archive(self):
        claim_id = self.claim(self.student).data['id']
        self.decide(claim_id, 'rejected', 'Patch is a different colour.')
        self.assertIsInstance(find_report(self.found.form_id), FoundReport)

    def test_approval_fails_cleanly_on_a_cancelled_item(self):
        claim_id = self.claim(self.student).data['id']
        self.client.force_authenticate(self.security)
        self.client.patch(f'/api/reports/{url_id(self.found.form_id)}/', {'status': 'cancelled'}, format='json')
        response = self.decide(claim_id, 'approved')
        self.assertEqual(response.status_code, 400)
        self.assertIn('Reopen it', response.data['error'])
        self.assertEqual(ItemClaim.objects.get(pk=claim_id).status, 'pending')  # nothing saved

    def test_rejected_claim_can_be_tried_again(self):
        claim_id = self.claim(self.student).data['id']
        self.decide(claim_id, 'rejected', 'Not enough detail.')
        response = self.claim(self.student, ownership_proof='Receipt photo and initials SR inside the lining.')
        self.assertEqual(response.status_code, 201)
        claim = ItemClaim.objects.get(pk=claim_id)  # same claim, reopened
        self.assertEqual(claim.status, 'pending')
        self.assertIn('initials SR', claim.ownership_proof)
        self.assertIn('Not enough detail.', claim.security_notes)
        self.assertEqual(ItemClaim.objects.count(), 1)

    def test_pending_claim_cannot_be_sent_twice(self):
        self.claim(self.student)
        response = self.claim(self.student)
        self.assertEqual(response.status_code, 400)

    def test_finder_cannot_claim_their_own_item(self):
        response = self.claim(self.finder)
        self.assertEqual(response.status_code, 400)
        self.assertIn('reported finding this item', response.data['error'])

    def test_campus_security_cannot_claim(self):
        self.assertEqual(self.claim(self.security).status_code, 403)

    def test_claim_list_shows_item_details_for_search(self):
        self.claim(self.student, lost_report_form_id=self.lost.form_id)
        self.client.force_authenticate(self.security)
        claim = self.client.get('/api/reports/claims/').data[0]
        self.assertEqual(claim['item_name'], 'Olive carry-on duffel')
        self.assertEqual(claim['category'], 'Clothing')
        self.assertEqual(claim['campus_location'], 'Campus Center')
        self.assertEqual(claim['lost_item_name'], 'Olive duffel bag')
        self.assertEqual(claim['claimant_name'], 'Sam Rivera')
        self.assertRegex(claim['semester'], r'^(Spring|Summer|Fall) \d{4}$')

    def test_possible_matches_are_private(self):
        path = f'/api/reports/{url_id(self.lost.form_id)}/matches/'
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(path).status_code, (401, 403))
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(path).status_code, 200)
        self.client.force_authenticate(self.security)
        self.assertEqual(self.client.get(path).status_code, 200)
