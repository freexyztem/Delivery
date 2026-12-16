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
)

from .services import recalcular_envio

User = get_user_model()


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

        return attrs

    def create(self, validated_data):

        envio = Envio.objects.create(**validated_data)

        recalcular_envio(envio)

        return envio

    def update(self, instance, validated_data):

        instance = super().update(instance, validated_data)

        recalcular_envio(instance)

        return instance
