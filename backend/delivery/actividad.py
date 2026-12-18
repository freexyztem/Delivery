"""
Quién está conectado y quién cambió qué.

- AutenticacionActiva: autenticación JWT que además anota la actividad
  del usuario y lo deja disponible para el registro de cambios.
- UsuarioActualMiddleware: lo mismo para quien entra por el panel de
  Django (sesión).
"""

import contextvars
import time

from django.utils import timezone
from rest_framework_simplejwt.authentication import JWTAuthentication


# Usuario que está haciendo la petición en curso (o None).
_usuario_actual = contextvars.ContextVar("usuario_actual", default=None)

# Mínimo de segundos entre dos anotaciones de actividad de un usuario.
INTERVALO_ACTIVIDAD = 60

# Si no hay actividad en estos segundos, se considera desconectado.
TIEMPO_EN_LINEA = 5 * 60

_ultima_anotacion = {}


def usuario_actual():
    return _usuario_actual.get()


def fijar_usuario_actual(usuario):
    return _usuario_actual.set(usuario)


def registrar_actividad(usuario):
    """Marca al usuario como activo (como mucho una vez por minuto)."""

    from .models import Conexion

    ahora = time.monotonic()

    if ahora - _ultima_anotacion.get(usuario.pk, 0) < INTERVALO_ACTIVIDAD:
        return

    _ultima_anotacion[usuario.pk] = ahora

    momento = timezone.now()

    actualizadas = Conexion.objects.filter(
        usuario=usuario, cerrada_en__isnull=True
    ).update(ultimo_acceso=momento)

    if not actualizadas:
        # Sesión iniciada antes de existir el registro (o ya cerrada).
        Conexion.objects.create(
            usuario=usuario, inicio=momento, ultimo_acceso=momento
        )


class AutenticacionActiva(JWTAuthentication):

    def authenticate(self, request):

        resultado = super().authenticate(request)

        if resultado is not None:
            usuario = resultado[0]
            fijar_usuario_actual(usuario)
            registrar_actividad(usuario)

        return resultado


class UsuarioActualMiddleware:
    """Deja disponible el usuario de sesión y limpia al terminar."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):

        usuario = getattr(request, "user", None)

        fijar_usuario_actual(
            usuario if usuario is not None and usuario.is_authenticated else None
        )

        try:
            return self.get_response(request)
        finally:
            fijar_usuario_actual(None)
