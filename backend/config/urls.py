from django.contrib import admin
from django.urls import path, include

from delivery.views import LogoutView
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("delivery.urls")),
    path("api/token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/token/logout/", LogoutView.as_view(), name="token_logout"),
    path("api/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
]
