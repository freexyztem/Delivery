from decimal import ROUND_HALF_UP, Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as ErrorDjango
from rest_framework import serializers

from .models import (
    Tarifa,
    Viaje,
    StaffViaje,
    Producto,
    Envio,
    Mensaje,
)

from .services import recalcular_envio

User = get_user_model()


# ============================================================
# PERFIL DEL USUARIO
# ============================================================

FOTO_MAX_CARACTERES = 300_000


class PerfilSerializer(serializers.ModelSerializer):
    """Datos que cada usuario puede ver y cambiar de sí mismo."""

    iniciales = serializers.CharField(read_only=True)
    rol = serializers.SerializerMethodField()

    telefono = serializers.RegexField(
        r"^[0-9+\-\s()]*$",
        max_length=30,
        required=False,
        allow_blank=True,
        error_messages={"invalid": "Usa solo números, espacios, + - ( )."},
    )

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "telefono",
            "foto",
            "moneda",
            "iniciales",
            "rol",
        )
        read_only_fields = ("id", "username")

    def get_rol(self, usuario):
        if usuario.is_superuser:
            return "admin"
        if usuario.is_staff:
            return "staff"
        return "cliente"

    def validate_foto(self, valor):
        if valor == "":
            return valor
        if not valor.startswith(
            ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")
        ):
            raise serializers.ValidationError("La foto debe ser JPG, PNG o WebP.")
        if len(valor) > FOTO_MAX_CARACTERES:
            raise serializers.ValidationError("La foto es demasiado grande.")
        return valor


# ============================================================
# CAMPOS RESERVADOS AL ADMINISTRADOR
# ============================================================


class CamposSoloAdminMixin:
    """
    Oculta los campos de campos_solo_admin
    a quien no sea superusuario.
    """

    campos_solo_admin = ()

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get("request")

        if not (request and request.user.is_superuser):
            for nombre in self.campos_solo_admin:
                fields.pop(nombre, None)

        return fields


# ============================================================
# USER
# ============================================================


class UserSerializer(serializers.ModelSerializer):

    iniciales = serializers.CharField(read_only=True)
    rol = serializers.SerializerMethodField()

    def get_rol(self, usuario):
        if usuario.is_superuser:
            return "admin"
        if usuario.is_staff:
            return "staff"
        return "cliente"

    class Meta:
        model = User

        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "telefono",
            "ultima_tarifa",
            "is_active",
            "iniciales",
            "rol",
        ]

        read_only_fields = [
            "id",
        ]


# ============================================================
# TARIFA
# ============================================================


class TarifaSerializer(serializers.ModelSerializer):

    class Meta:
        model = Tarifa

        fields = [
            "id",
            "nombre",
            "precio_por_libra",
            "activa",
        ]

        read_only_fields = [
            "id",
        ]

    def validate_precio_por_libra(self, value):

        if value <= Decimal("0.00"):
            raise serializers.ValidationError(
                "El precio por libra debe ser mayor que cero."
            )

        return value


# ============================================================
# VIAJE
# ============================================================


class ViajeSerializer(CamposSoloAdminMixin, serializers.ModelSerializer):

    campos_solo_admin = (
        "peso_total",
        "ingresos_totales",
        "gastos_totales",
        "ganancia",
    )

    peso_total = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    ingresos_totales = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    gastos_totales = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    ganancia = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = Viaje

        fields = [
            "id",
            "nombre",
            "fecha",
            "tipo_cambio_lps",
            "creado_en",
            "peso_total",
            "ingresos_totales",
            "gastos_totales",
            "ganancia",
        ]

        read_only_fields = [
            "id",
            "creado_en",
            "peso_total",
            "ingresos_totales",
            "gastos_totales",
            "ganancia",
        ]


# ============================================================
# STAFF DEL VIAJE
# ============================================================


class StaffSerializer(serializers.ModelSerializer):

    class Meta:
        model = StaffViaje

        fields = [
            "id",
            "viaje",
            "usuario",
            "rol",
        ]

        read_only_fields = [
            "id",
        ]


# ============================================================
# PRODUCTO
# ============================================================


class ProductoSerializer(serializers.ModelSerializer):

    class Meta:
        model = Producto

        fields = [
            "id",
            "nombre",
            "cliente",
            "cantidad_items",
            "descripcion",
            "categoria",
            "creado_en",
        ]

        read_only_fields = [
            "id",
            "creado_en",
        ]


# ============================================================
# ENVIO
# ============================================================


class EnvioSerializer(CamposSoloAdminMixin, serializers.ModelSerializer):

    campos_solo_admin = ("gastos_empresa", "ganancia")

    cliente = serializers.IntegerField(
        source="producto.cliente_id",
        read_only=True,
    )

    monto_total_lps = serializers.SerializerMethodField()

    fee_total = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    subtotal = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    ganancia = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    def get_monto_total_lps(self, envio):
        lempiras = envio.monto_total * envio.viaje.tipo_cambio_lps
        return str(lempiras.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

    class Meta:
        model = Envio

        fields = [
            "id",
            "viaje",
            "producto",
            "cliente",
            "sku",
            "qr_token",
            "peso",
            "tarifa",
            "gastos_empresa",
            "extra_fee",
            "costo_compra",
            "fee_tarjeta",
            "fee_cuenta_premium",
            "precio_fijo",
            "aprobado",
            "estado_entrega",
            "estado_pago",
            "subtotal",
            "fee_total",
            "monto_total",
            "monto_total_lps",
            "ganancia",
            "monto_pagado",
            "creado_en",
            "actualizado_en",
        ]

        read_only_fields = [
            "id",
            "sku",
            "qr_token",
            "cliente",
            "estado_pago",
            "monto_total",
            "creado_en",
            "actualizado_en",
        ]

    def validate(self, attrs):

        campos = (
            "viaje",
            "producto",
            "tarifa",
            "peso",
            "gastos_empresa",
            "extra_fee",
            "costo_compra",
            "fee_tarjeta",
            "fee_cuenta_premium",
            "precio_fijo",
            "monto_pagado",
        )

        if self.instance is not None:
            datos = {c: getattr(self.instance, c) for c in campos}
        else:
            datos = {}

        datos.update({c: attrs[c] for c in campos if c in attrs})

        # Las reglas de negocio viven en Envio.clean()
        try:
            Envio(**datos).clean()
        except ErrorDjango as error:
            raise serializers.ValidationError(error.message_dict)

        # Un producto sin aprobar no avanza de su primera etapa.
        aprobado = attrs.get(
            "aprobado", self.instance.aprobado if self.instance else False
        )
        estado = attrs.get(
            "estado_entrega",
            self.instance.estado_entrega
            if self.instance
            else Envio.EstadoEntrega.PENDIENTE,
        )

        if not aprobado and estado != Envio.EstadoEntrega.PENDIENTE:
            raise serializers.ValidationError(
                {"estado_entrega": "Aprueba el producto antes de cambiar su estado."}
            )

        return attrs

    def create(self, validated_data):

        envio = Envio.objects.create(**validated_data)

        recalcular_envio(envio)

        return envio

    def update(self, instance, validated_data):

        instance = super().update(instance, validated_data)

        recalcular_envio(instance)

        return instance


# ============================================================
# MENSAJES
# ============================================================


class MensajeSerializer(serializers.ModelSerializer):

    remitente_nombre = serializers.SerializerMethodField()
    destinatario_nombre = serializers.SerializerMethodField()

    def _nombre(self, usuario):
        completo = f"{usuario.first_name} {usuario.last_name}".strip()
        return completo or usuario.username

    def get_remitente_nombre(self, mensaje):
        return self._nombre(mensaje.remitente)

    def get_destinatario_nombre(self, mensaje):
        return self._nombre(mensaje.destinatario)

    class Meta:
        model = Mensaje

        fields = [
            "id",
            "remitente",
            "remitente_nombre",
            "destinatario",
            "destinatario_nombre",
            "texto",
            "leido",
            "creado_en",
        ]

        # Desde la API solo se puede cambiar "leido", y solo el
        # destinatario (lo controla la vista).
        read_only_fields = [
            "id",
            "remitente",
            "destinatario",
            "texto",
            "creado_en",
        ]


class NuevoMensajeSerializer(serializers.Serializer):
    """Un texto para uno o varios destinatarios."""

    destinatarios = serializers.ListField(
        child=serializers.IntegerField(),
        min_length=1,
        max_length=200,
    )

    texto = serializers.CharField(max_length=1000)

    def validate_texto(self, valor):
        valor = valor.strip()
        if not valor:
            raise serializers.ValidationError("Escribe un mensaje.")
        return valor

    def validate_destinatarios(self, ids):
        ids = set(ids)
        usuarios = User.objects.filter(id__in=ids, is_active=True)
        if usuarios.count() != len(ids):
            raise serializers.ValidationError("Algún destinatario no existe.")
        if self.context["request"].user.id in ids:
            raise serializers.ValidationError("No puedes enviarte mensajes a ti mismo.")
        return list(usuarios)
