from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from django.contrib.auth import get_user_model
from django.db.models import Q

from .models import (
    StaffViaje,
    Tarifa,
    Viaje,
    Producto,
    Envio,
    Mensaje,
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
    PerfilSerializer,
    MensajeSerializer,
    NuevoMensajeSerializer,
    CrearUsuarioSerializer,
    SolicitudProductoSerializer,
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

    def create(self, request, *args, **kwargs):

        datos = CrearUsuarioSerializer(data=request.data)
        datos.is_valid(raise_exception=True)

        usuario = datos.save()

        return Response(
            UserSerializer(usuario).data,
            status=status.HTTP_201_CREATED,
        )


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
        # El staff solo trabaja con los productos ya aprobados.
        return queryset.filter(viaje_id__in=self.viajes_de(user), aprobado=True)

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

        return Response(PerfilSerializer(request.user).data)

    def patch(self, request):

        serializer = PerfilSerializer(
            request.user,
            data=request.data,
            partial=True,
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)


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


# ============================================================
# MENSAJES
# ============================================================


class MensajeViewSet(viewsets.ModelViewSet):
    """
    Cada usuario lee los mensajes que recibe y los marca como leídos.
    Solo el administrador envía (a uno o varios usuarios) y ve
    además lo que envió.
    """

    serializer_class = MensajeSerializer

    permission_classes = [IsAuthenticated]

    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):

        user = self.request.user

        queryset = Mensaje.objects.select_related("remitente", "destinatario")

        if user.is_superuser:
            return queryset.filter(Q(remitente=user) | Q(destinatario=user))

        return queryset.filter(destinatario=user)

    def create(self, request, *args, **kwargs):

        if not request.user.is_superuser:
            raise PermissionDenied("Solo el administrador envía mensajes.")

        datos = NuevoMensajeSerializer(
            data=request.data,
            context={"request": request},
        )
        datos.is_valid(raise_exception=True)

        mensajes = Mensaje.objects.bulk_create(
            [
                Mensaje(
                    remitente=request.user,
                    destinatario=destinatario,
                    texto=datos.validated_data["texto"],
                )
                for destinatario in datos.validated_data["destinatarios"]
            ]
        )

        return Response(
            {"enviados": len(mensajes)},
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, *args, **kwargs):

        mensaje = self.get_object()

        if mensaje.destinatario_id != request.user.id:
            raise PermissionDenied("Solo quien recibe el mensaje puede marcarlo.")

        return super().partial_update(request, *args, **kwargs)


# ============================================================
# SOLICITAR UN PRODUCTO
# ============================================================


class SolicitudProductoView(APIView):
    """El cliente (o el administrador por él) añade un producto a un viaje."""

    permission_classes = [IsAuthenticated]

    def post(self, request):

        datos = SolicitudProductoSerializer(
            data=request.data,
            context={"request": request},
        )
        datos.is_valid(raise_exception=True)

        envio = datos.save()

        return Response(
            EnvioSerializer(envio, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
