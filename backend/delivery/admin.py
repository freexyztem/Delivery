from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import (
    User,
    Tarifa,
    Viaje,
    StaffViaje,
    Producto,
    Envio,
    GastoViaje,
)
from .services import recalcular_envio

# ============================================================
# USER
# ============================================================


@admin.register(User)
class UserAdmin(BaseUserAdmin):

    list_display = (
        "username",
        "email",
        "first_name",
        "last_name",
        "telefono",
        "ultima_tarifa",
        "is_staff",
        "is_active",
    )

    search_fields = (
        "username",
        "email",
        "first_name",
        "last_name",
    )

    list_filter = (
        "is_staff",
        "is_active",
        "ultima_tarifa",
    )


# ============================================================
# TARIFA
# ============================================================


@admin.register(Tarifa)
class TarifaAdmin(admin.ModelAdmin):

    list_display = (
        "nombre",
        "precio_por_libra",
        "activa",
    )

    list_filter = ("activa",)

    search_fields = ("nombre",)


# ============================================================
# VIAJE
# ============================================================


class GastoViajeInline(admin.TabularInline):
    model = GastoViaje
    extra = 1


@admin.register(Viaje)
class ViajeAdmin(admin.ModelAdmin):

    inlines = [GastoViajeInline]

    list_display = (
        "id",
        "nombre",
        "fecha",
        "tipo_cambio_lps",
        "ingresos_totales",
        "gastos_totales",
        "ganancia",
    )

    list_filter = ("fecha",)


# ============================================================
# STAFF
# ============================================================


@admin.register(StaffViaje)
class StaffViajeAdmin(admin.ModelAdmin):

    list_display = (
        "viaje",
        "usuario",
        "rol",
    )

    list_filter = (
        "rol",
        "viaje",
    )

    search_fields = (
        "usuario__username",
        "usuario__first_name",
        "usuario__last_name",
    )

    def get_form(self, request, obj=None, **kwargs):
        form = super().get_form(request, obj, **kwargs)

        form.base_fields["usuario"].queryset = User.objects.filter(is_staff=True)

        return form


# ============================================================
# PRODUCTO
# ============================================================


@admin.register(Producto)
class ProductoAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "nombre",
        "cliente",
        "rubro",
        "categoria",
        "creado_en",
    )

    list_filter = ("rubro", "categoria")

    search_fields = (
        "nombre",
        "cliente__username",
        "cliente__first_name",
        "cliente__last_name",
        "cliente__email",
    )


# ============================================================
# ENVIO
# ============================================================


@admin.register(Envio)
class EnvioAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "sku",
        "viaje",
        "producto",
        "peso",
        "costo_compra",
        "fee_tarjeta",
        "fee_cuenta_premium",
        "precio_fijo",
        "extra_fee",
        "monto_total",
        "monto_pagado",
        "estado_entrega",
        "estado_pago",
    )

    list_filter = (
        "estado_entrega",
        "estado_pago",
        "viaje",
    )

    search_fields = (
        "sku",
        "producto__nombre",
        "producto__cliente__username",
        "producto__cliente__first_name",
        "producto__cliente__last_name",
        "producto__cliente__email",
    )

    readonly_fields = (
        "sku",
        "qr_token",
        "estado_pago",
        "monto_total",
        "creado_en",
        "actualizado_en",
    )

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)

        # El total y el estado de pago se calculan siempre,
        # igual que en la API.
        recalcular_envio(obj)
