from django.urls import path, include

from rest_framework.routers import DefaultRouter

from .views import (
    UserViewSet,
    TarifaViewSet,
    # ClienteViewSet,
    ViajeViewSet,
    StaffViewSet,
    GastoViajeViewSet,
    ProductoViewSet,
    EnvioViewSet,
    ConexionViewSet,
    RegistroCambioViewSet,
    MensajeViewSet,
    MeView,
    UsuarioActualView,
    SolicitudProductoView,
)

router = DefaultRouter()


router.register("usuarios", UserViewSet, basename="usuarios")

router.register("tarifas", TarifaViewSet, basename="tarifas")

# router.register("clientes", ClienteViewSet, basename="clientes")

router.register("viajes", ViajeViewSet, basename="viajes")

router.register("gastos", GastoViajeViewSet, basename="gastos")

router.register("conexiones", ConexionViewSet, basename="conexiones")

router.register("cambios", RegistroCambioViewSet, basename="cambios")

router.register("staff", StaffViewSet, basename="staff")

router.register("productos", ProductoViewSet, basename="productos")

router.register("envios", EnvioViewSet, basename="envios")

router.register("mensajes", MensajeViewSet, basename="mensajes")


urlpatterns = [
    path("solicitar-producto/", SolicitudProductoView.as_view(), name="solicitar_producto"),
    path("", include(router.urls)),
    path("me/", MeView.as_view(), name="me"),
    path("usuario/", UsuarioActualView.as_view(), name="usuario_actual"),
]
