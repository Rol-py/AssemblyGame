from django.urls import path

from .views import DashboardView, ProfileView, RecordAttemptView

urlpatterns = [
    path("profile/", ProfileView.as_view(), name="profile"),
    path("dashboard/", DashboardView.as_view(), name="dashboard"),
    path("attempts/", RecordAttemptView.as_view(), name="record-attempt"),
]
