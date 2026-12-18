from django.contrib import admin
from django.urls import path, include

from delivery.views import InicioSesionView, LogoutView
from rest_framework_simplejwt.views import TokenRefreshView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("delivery.urls")),
    path("api/token/", InicioSesionView.as_view(), name="token_obtain_pair"),
    path("api/token/logout/", LogoutView.as_view(), name="token_logout"),
    path("api/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
]
