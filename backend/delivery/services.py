from decimal import Decimal

from django.db import transaction

from .models import Envio


def calcular_monto_envio(envio):
    producto = envio.producto

    if producto.categoria == "REGULAR":
        precio = envio.tarifa.precio_por_libra if envio.tarifa else Decimal("0.00")
        total = envio.peso * precio

    elif producto.categoria == "ELECTRONICO":
        total = envio.precio_fijo

    else:
        raise ValueError("Categoría de producto no válida.")

    total += (
        envio.costo_compra
        + envio.fee_tarjeta
        + envio.fee_cuenta_premium
        + envio.extra_fee
    )

    return total


def calcular_estado_pago(envio):
    """
    PENDIENTE: nada pagado
    PARCIAL: pagado menos que el total
    PAGADO: pagado exactamente el total
    CREDITO: pagado más que el total (saldo a favor del cliente)
    """

    if envio.monto_pagado <= Decimal("0.00"):
        return Envio.EstadoPago.PENDIENTE

    if envio.monto_pagado < envio.monto_total:
        return Envio.EstadoPago.PARCIAL

    if envio.monto_pagado == envio.monto_total:
        return Envio.EstadoPago.PAGADO

    return Envio.EstadoPago.CREDITO


@transaction.atomic
def recalcular_envio(envio):
    """
    Recalcula el total y el estado de pago del envío.
    Se usa desde la API y desde el panel de administración.
    """

    envio.monto_total = calcular_monto_envio(envio)
    envio.estado_pago = calcular_estado_pago(envio)

    envio.save(
        update_fields=["monto_total", "estado_pago", "actualizado_en"]
    )

    return envio
