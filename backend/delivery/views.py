from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q, ProtectedError
from django.utils import timezone

from .models import (
    GastoViaje,
    StaffViaje,
    Tarifa,
    Viaje,
    Producto,
    Envio,
    Mensaje,
    marcar_envio,
    desmarcar_envio,
    sincronizar_marcas,
    PasoFueraDeOrden,
    Conexion,
    RegistroCambio,
)

from .permissions import (
    EsAdministrador,
    EsAdministradorOSoloLectura,
)

from .serializers import (
    StaffSerializer,
    UserSerializer,
    EditarUsuarioSerializer,
    GastoViajeSerializer,
    TarifaSerializer,
    ViajeSerializer,
    ProductoSerializer,
    EnvioSerializer,
    PerfilSerializer,
    MensajeSerializer,
    NuevoMensajeSerializer,
    CrearUsuarioSerializer,
    SolicitudProductoSerializer,
    ConexionSerializer,
    RegistroCambioSerializer,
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

    # La edición es parcial (PATCH); PUT no se usa.
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def partial_update(self, request, *args, **kwargs):

        usuario = self.get_object()

        datos = EditarUsuarioSerializer(
            usuario,
            data=request.data,
            partial=True,
            context=self.get_serializer_context(),
        )
        datos.is_valid(raise_exception=True)
        usuario = datos.save()

        return Response(UserSerializer(usuario).data)

    def destroy(self, request, *args, **kwargs):

        usuario = self.get_object()

        if usuario.pk == request.user.pk:
            return Response(
                {"detail": "No puedes eliminar tu propia cuenta."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            usuario.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": "Esta cuenta tiene productos, envíos o viajes "
                    "asociados y no se puede eliminar. Desactívala en su lugar."
                },
                status=status.HTTP_409_CONFLICT,
            )

        return Response(status=status.HTTP_204_NO_CONTENT)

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

    def get_queryset(self):
        # El personal no ve precios.
        user = self.request.user
        if user.is_staff and not user.is_superuser:
            return Tarifa.objects.none()
        return super().get_queryset()

    def destroy(self, request, *args, **kwargs):

        tarifa = self.get_object()

        try:
            tarifa.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": "Esta tarifa ya se usa en productos o clientes "
                    "y no se puede eliminar. Desactívala en su lugar."
                },
                status=status.HTTP_409_CONFLICT,
            )

        return Response(status=status.HTTP_204_NO_CONTENT)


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

    def destroy(self, request, *args, **kwargs):

        viaje = self.get_object()

        if viaje.envios.exists():
            return Response(
                {
                    "detail": "Este viaje ya tiene productos y no se puede "
                    "eliminar."
                },
                status=status.HTTP_409_CONFLICT,
            )

        # Sin productos: se libera el personal asignado y se borra el viaje.
        with transaction.atomic():
            viaje.staff.all().delete()
            viaje.delete()

        return Response(status=status.HTTP_204_NO_CONTENT)


# ============================================================
# GASTOS DEL VIAJE (solo administrador)
# ============================================================


class GastoViajeViewSet(viewsets.ModelViewSet):

    queryset = GastoViaje.objects.all()

    serializer_class = GastoViajeSerializer

    permission_classes = [EsAdministrador]

    def get_queryset(self):
        queryset = super().get_queryset()
        viaje = self.request.query_params.get("viaje")
        return queryset.filter(viaje_id=viaje) if viaje else queryset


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
    ).prefetch_related("marcas").all()

    serializer_class = EnvioSerializer

    def get_permissions(self):
        # Marcar y escanear los pueden hacer también el staff asignado.
        if self.action in ("marcar", "escanear"):
            return [IsAuthenticated()]
        return super().get_permissions()

    @staticmethod
    def _validar_rol(user, viaje_id, rol):
        """El admin puede marcar cualquier rol; el staff, solo el suyo."""

        if rol not in StaffViaje.Rol.values:
            raise ValidationError({"rol": "Rol no válido."})

        if user.is_superuser:
            return

        if not StaffViaje.objects.filter(
            usuario=user, viaje_id=viaje_id, rol=rol
        ).exists():
            raise PermissionDenied("No tienes ese rol asignado en este viaje.")

    @staticmethod
    def _validar_marcable(envio):
        if not (envio.aprobado and envio.activo and not envio.rechazado):
            raise ValidationError(
                {"detail": "Este producto no está aprobado o está desactivado."}
            )

    @action(detail=True, methods=["post"])
    def marcar(self, request, pk=None):

        if not request.user.is_staff:
            raise PermissionDenied()

        envio = self.get_object()
        rol = request.data.get("rol")
        marcado = bool(request.data.get("marcado", True))

        self._validar_rol(request.user, envio.viaje_id, rol)

        # El administrador puede saltarse pasos (se marcan o quitan en
        # cadena); el staff tiene que respetar el orden.
        cascada = request.user.is_superuser

        try:
            with transaction.atomic():
                if marcado:
                    self._validar_marcable(envio)
                    marcar_envio(envio, rol, request.user, cascada=cascada)
                else:
                    desmarcar_envio(envio, rol, cascada=cascada)
        except PasoFueraDeOrden as error:
            raise ValidationError({"detail": str(error)})

        envio.refresh_from_db()

        return Response(self.get_serializer(envio).data)

    @action(detail=False, methods=["post"], url_path="marcar-impresos")
    def marcar_impresos(self, request):
        """El administrador anota qué etiquetas QR ya se imprimieron."""

        if not request.user.is_superuser:
            raise PermissionDenied()

        ids = request.data.get("ids")

        if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
            raise ValidationError({"detail": "Indica la lista de productos."})

        # Rechazados y desactivados no llevan etiqueta.
        Envio.objects.filter(
            id__in=ids, activo=True, rechazado=False
        ).update(qr_impreso=True)

        envios = Envio.objects.filter(id__in=ids)

        return Response(self.get_serializer(envios, many=True).data)

    @action(detail=False, methods=["post"])
    def escanear(self, request):

        if not request.user.is_staff:
            raise PermissionDenied()

        codigo = str(request.data.get("codigo", "")).strip()
        rol = request.data.get("rol")

        try:
            viaje_id = int(request.data.get("viaje"))
        except (TypeError, ValueError):
            raise ValidationError({"viaje": "Indica el viaje."})

        self._validar_rol(request.user, viaje_id, rol)

        envio = self.get_queryset().filter(viaje_id=viaje_id, sku=codigo).first()

        if envio is None:
            return Response(
                {"detail": "Ese código no corresponde a un producto de este viaje."},
                status=status.HTTP_404_NOT_FOUND,
            )

        self._validar_marcable(envio)

        try:
            with transaction.atomic():
                nuevo = marcar_envio(
                    envio,
                    rol,
                    request.user,
                    escaneado=True,
                    cascada=request.user.is_superuser,
                )
        except PasoFueraDeOrden as error:
            raise ValidationError({"detail": str(error)})

        envio.refresh_from_db()

        datos = self.get_serializer(envio).data

        return Response({"envio": datos, "ya_marcado": not nuevo})

    def filtrar_staff(self, queryset, user):
        # El staff solo trabaja con los productos ya aprobados.
        return queryset.filter(
            viaje_id__in=self.viajes_de(user),
            aprobado=True,
            activo=True,
            rechazado=False,
        )

    def filtrar_cliente(self, queryset, user):
        # Los desactivados dejan de salir; los rechazados sí, con su motivo.
        return queryset.filter(producto__cliente=user, activo=True)

    def perform_update(self, serializer):

        envio = serializer.save()

        # El estado elegido a mano deja marcados los roles que correspondan.
        if "estado_entrega" in serializer.validated_data:
            sincronizar_marcas(envio, self.request.user)

    def destroy(self, request, *args, **kwargs):

        envio = self.get_object()
        producto = envio.producto

        try:
            with transaction.atomic():
                envio.delete()
                # El producto no tiene sentido sin su envío.
                if not producto.envios.exists():
                    producto.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": "Este producto tiene datos asociados y no se "
                    "puede eliminar. Desactívalo en su lugar."
                },
                status=status.HTTP_409_CONFLICT,
            )

        return Response(status=status.HTTP_204_NO_CONTENT)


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
# INICIAR SESIÓN (con registro de la conexión)
# ============================================================


class InicioSesionView(TokenObtainPairView):

    def post(self, request, *args, **kwargs):

        respuesta = super().post(request, *args, **kwargs)

        if respuesta.status_code == 200:

            usuario = User.objects.filter(
                username=request.data.get("username")
            ).first()

            if usuario is not None:

                ahora = timezone.now()

                # Una sesión anterior sin cerrar queda cerrada.
                Conexion.objects.filter(
                    usuario=usuario, cerrada_en__isnull=True
                ).update(cerrada_en=ahora)

                Conexion.objects.create(
                    usuario=usuario, inicio=ahora, ultimo_acceso=ahora
                )

        return respuesta


# ============================================================
# CONEXIONES Y REGISTRO DE CAMBIOS (solo administrador)
# ============================================================


def _limite(request, defecto=100, maximo=500):
    try:
        return max(1, min(int(request.query_params.get("limit", defecto)), maximo))
    except ValueError:
        return defecto


class ConexionViewSet(viewsets.ReadOnlyModelViewSet):

    queryset = Conexion.objects.select_related("usuario")

    serializer_class = ConexionSerializer

    permission_classes = [EsAdministrador]

    pagination_class = None

    def get_queryset(self):

        queryset = super().get_queryset()
        params = self.request.query_params

        if params.get("usuario"):
            queryset = queryset.filter(usuario_id=params["usuario"])

        if params.get("en_linea") in ("1", "true"):
            from datetime import timedelta
            from .actividad import TIEMPO_EN_LINEA

            queryset = queryset.filter(
                cerrada_en__isnull=True,
                ultimo_acceso__gte=timezone.now() - timedelta(seconds=TIEMPO_EN_LINEA),
            )
            return queryset

        return queryset[: _limite(self.request)]


class RegistroCambioViewSet(viewsets.ReadOnlyModelViewSet):

    queryset = RegistroCambio.objects.all()

    serializer_class = RegistroCambioSerializer

    permission_classes = [EsAdministrador]

    pagination_class = None

    def get_queryset(self):

        queryset = super().get_queryset()
        params = self.request.query_params

        if params.get("usuario"):
            queryset = queryset.filter(usuario_id=params["usuario"])

        if params.get("entidad"):
            queryset = queryset.filter(entidad=params["entidad"])

        return queryset[: _limite(self.request)]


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
            token = RefreshToken(request.data.get("refresh"))
            Conexion.objects.filter(
                usuario_id=token.get("user_id"), cerrada_en__isnull=True
            ).update(cerrada_en=timezone.now())
            token.blacklist()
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

    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_context(self):
        contexto = super().get_serializer_context()
        # ?resumen=1: listado sin imágenes (para conteos y paneles).
        if self.request.query_params.get("resumen"):
            contexto["sin_imagen"] = True
        return contexto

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
                    imagen=datos.validated_data["imagen"],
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
