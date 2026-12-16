from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from django.contrib.auth import get_user_model

from .models import (
    StaffViaje,
    Tarifa,
    Viaje,
    Producto,
    Envio,
)

from .permissions import (
    EsAdministrador,
    EsAdministradorOSoloLectura,
)

from .serializers import (
    StaffSerializer,
    UserSerializer,
    TarifaSerializer,
    ViajeSerializer,
    ProductoSerializer,
    EnvioSerializer,
)

User = get_user_model()


# ============================================================
# USERS
# ============================================================


class UserViewSet(viewsets.ModelViewSet):

    queryset = User.objects.all()

    serializer_class = UserSerializer

    # Solo el administrador puede acceder a /usuarios/
    permission_classes = [EsAdministrador]


# ============================================================
# TARIFAS
# ============================================================


class TarifaViewSet(viewsets.ModelViewSet):

    queryset = Tarifa.objects.all()

    serializer_class = TarifaSerializer

    permission_classes = [EsAdministradorOSoloLectura]


# ============================================================
# BASE: VISIBILIDAD POR ROL
# ============================================================


class VistaPorRol(viewsets.ModelViewSet):
    """
    Base para los recursos cuyo contenido depende del rol:

    - administrador: todo
    - staff: lo relacionado con sus viajes
    - cliente: únicamente lo suyo

    Solo el administrador puede escribir.
    """

    permission_classes = [EsAdministradorOSoloLectura]

    def get_queryset(self):

        queryset = super().get_queryset()
        user = self.request.user

        if user.is_superuser:
            return queryset

        if user.is_staff:
            return self.filtrar_staff(queryset, user)

        return self.filtrar_cliente(queryset, user)

    def filtrar_staff(self, queryset, user):
        raise NotImplementedError

    def filtrar_cliente(self, queryset, user):
        raise NotImplementedError

    @staticmethod
    def viajes_de(user):
        return StaffViaje.objects.filter(usuario=user).values("viaje_id")


# ============================================================
# VIAJES
# ============================================================


class ViajeViewSet(VistaPorRol):

    queryset = Viaje.objects.all()

    serializer_class = ViajeSerializer

    def filtrar_staff(self, queryset, user):
        return queryset.filter(id__in=self.viajes_de(user))

    def filtrar_cliente(self, queryset, user):
        # El cliente ve todos los viajes; los envíos (con sus datos) sí
        # se limitan a los suyos en EnvioViewSet.
        return queryset


# ============================================================
# STAFF
# ============================================================


class StaffViewSet(VistaPorRol):

    queryset = StaffViaje.objects.select_related(
        "viaje",
        "usuario",
    ).all()

    serializer_class = StaffSerializer

    def filtrar_staff(self, queryset, user):
        return queryset.filter(usuario=user)

    def filtrar_cliente(self, queryset, user):
        return queryset.none()


# ============================================================
# PRODUCTOS
# ============================================================


class ProductoViewSet(VistaPorRol):

    queryset = Producto.objects.select_related(
        "cliente",
    ).all()

    serializer_class = ProductoSerializer

    def filtrar_staff(self, queryset, user):
        return queryset.filter(envios__viaje_id__in=self.viajes_de(user)).distinct()

    def filtrar_cliente(self, queryset, user):
        return queryset.filter(cliente=user)


# ============================================================
# ENVIOS
# ============================================================


class EnvioViewSet(VistaPorRol):

    queryset = Envio.objects.select_related(
        "viaje",
        "producto",
        "producto__cliente",
    ).all()

    serializer_class = EnvioSerializer

    def filtrar_staff(self, queryset, user):
        return queryset.filter(viaje_id__in=self.viajes_de(user))

    def filtrar_cliente(self, queryset, user):
        return queryset.filter(producto__cliente=user)


# ============================================================
# ME
# ============================================================


class MeView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        user = request.user

        # ====================================================
        # SUPERUSUARIO
        # ====================================================

        if user.is_superuser:

            return Response(
                {
                    "id": user.id,
                    "username": user.username,
                    "tipo": "superuser",
                }
            )

        # ====================================================
        # STAFF
        # ====================================================

        if user.is_staff:

            staff = StaffViaje.objects.filter(usuario=user).select_related("viaje")

            return Response(
                {
                    "id": user.id,
                    "username": user.username,
                    "tipo": "staff",
                    "viajes": [
                        {
                            "id": miembro.viaje.id,
                            "nombre": miembro.viaje.nombre,
                            "rol": miembro.rol,
                        }
                        for miembro in staff
                    ],
                }
            )

        # ====================================================
        # CLIENTE
        # ====================================================

        return Response(
            {
                "id": user.id,
                "username": user.username,
                "tipo": "cliente",
            }
        )


# ============================================================
# USUARIO ACTUAL
# ============================================================


class UsuarioActualView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        usuario = request.user

        if usuario.is_superuser:

            rol = "admin"

        elif usuario.is_staff:

            rol = "staff"

        else:

            rol = "cliente"

        # Iniciales para el avatar: nombre y apellido, o el usuario.
        iniciales = (
            f"{usuario.first_name[:1]}{usuario.last_name[:1]}"
            if usuario.first_name and usuario.last_name
            else usuario.username[:2]
        ).upper()

        return Response(
            {
                "id": usuario.id,
                "username": usuario.username,
                "iniciales": iniciales,
                "rol": rol,
            }
        )


# ============================================================
# CERRAR SESIÓN
# ============================================================


class LogoutView(APIView):
    """
    Revoca el refresh token para que no pueda usarse de nuevo.

    No exige estar autenticado: quien tiene el refresh token
    puede cerrar su sesión aunque el access token ya haya caducado.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):

        try:
            RefreshToken(request.data.get("refresh")).blacklist()
        except TokenError:
            # Ya estaba revocado o caducado: la sesión está cerrada.
            pass

        return Response(status=204)
