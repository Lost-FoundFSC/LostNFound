from django.urls import path, register_converter

from . import views
from .models import normalize_form_id


class FormIdConverter:
    """Matches form IDs in URLs.

    '#' cannot appear in a URL, so links use the ID without it
    (L384834901). L%23384834901 and lowercase also work.
    """

    regex = r'[LFlf]#?\d{9}'

    def to_python(self, value):
        return normalize_form_id(value)

    def to_url(self, value):
        return normalize_form_id(value).replace('#', '')


register_converter(FormIdConverter, 'form_id')

urlpatterns = [
    path('claims/', views.security_claim_list, name='security-claim-list'),
    path('claims/<int:claim_id>/', views.security_claim_detail, name='security-claim-detail'),
    path('<form_id:form_id>/claim/', views.submit_item_claim, name='submit-item-claim'),
    # Students
    path('', views.submit_report, name='report-submit'),
    path('mine/', views.my_reports, name='my-reports'),
    path('mine/account/', views.my_account, name='my-account'),
    path('mine/<form_id:form_id>/', views.my_report_detail, name='my-report-detail'),
    path('mine/<form_id:form_id>/matches/', views.MyReportMatches.as_view(), name='my-report-matches'),
    path('mine/<form_id:form_id>/cancel/', views.cancel_my_report, name='my-report-cancel'),
    path('locations/', views.campus_locations, name='campus-locations'),
    path('progress/<form_id:form_id>/', views.ReportProgress.as_view(), name='report-progress'),
    path('<form_id:form_id>/matches/', views.PotentialMatches.as_view(), name='potential-matches'),
    # Campus Security
    path('search/', views.public_report_search, name='public-report-search'),
    path('lost/', views.LostReportList.as_view(), name='lost-report-list'),
    path('found/', views.FoundReportList.as_view(), name='found-report-list'),
    path('archive/', views.ArchivedReportList.as_view(), name='archived-report-list'),
    path('<form_id:form_id>/', views.ReportDetail.as_view(), name='report-detail'),
    path('<form_id:form_id>/images/<int:image_id>/', views.report_image, name='report-image'),
]
