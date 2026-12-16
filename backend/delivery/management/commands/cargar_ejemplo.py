"""
Carga un viaje de ejemplo con los mismos números de la hoja de cálculo
original, pero con nombres ficticios.

    python manage.py cargar_ejemplo

Crea clientes demo_*, que no pueden iniciar sesión (sin contraseña).
No se ejecuta solo en producción: hay que lanzarlo a mano.
"""

from datetime import date
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from delivery.models import Envio, GastoViaje, Producto, Tarifa, User, Viaje
from delivery.services import recalcular_envio

NOMBRE_VIAJE = "Viaje de ejemplo"

# (cliente, pedido, artículos, compra, peso, fee tarjeta, fee premium, pagado)
FILAS = [
    ("demo_ana", "Compra de ropa (solo compra)", 0, "32.85", "0", "0", "0", True),
    ("demo_ana", "Compra de calzado", 1, "18.18", "0", "2.5", "2.5", True),
    ("demo_ana", "Pedido grande con peso", 5, "207.52", "12", "2.5", "2.5", True),
    ("demo_ana", "Pedido para la sobrina", 4, "60.78", "0", "2.5", "2.5", True),
    ("demo_irma", "Dos artículos", 2, "53.69", "0", "5", "5", True),
    ("demo_hilda", "Un artículo", 1, "44.99", "0", "2.5", "2.5", True),
    ("demo_karla", "Tres artículos con peso", 3, "127.64", "12", "2.5", "2.5", True),
    ("demo_mara", "Juguetes (solo peso)", 0, "0", "12", "0", "0", True),
    ("demo_socio", "Reembolso de fees", 0, "0", "0", "150", "150", False),
    ("demo_ines", "Paquete pequeño", 0, "0", "2", "0", "0", False),
    ("demo_flor", "Paquete pequeño", 0, "0", "4", "0", "0", True),
]


class Command(BaseCommand):
    help = "Carga un viaje de ejemplo con datos ficticios."

    @transaction.atomic
    def handle(self, *args, **options):
        if Viaje.objects.filter(nombre=NOMBRE_VIAJE).exists():
            raise CommandError("El viaje de ejemplo ya existe.")

        tarifa, _ = Tarifa.objects.get_or_create(
            nombre="Regular",
            defaults={"precio_por_libra": Decimal("10.00")},
        )

        viaje = Viaje.objects.create(nombre=NOMBRE_VIAJE, fecha=date.today())
        GastoViaje.objects.create(viaje=viaje, concepto="Pasaje", monto=Decimal("255.00"))
        GastoViaje.objects.create(viaje=viaje, concepto="Propina", monto=Decimal("10.00"))

        for cliente, pedido, items, compra, peso, f_tarjeta, f_premium, pagado in FILAS:
            usuario = User.objects.filter(username=cliente).first()

            if usuario is None:
                usuario = User(username=cliente)
                usuario.set_unusable_password()
                usuario.save()

            producto = Producto.objects.create(
                nombre=pedido,
                cliente=usuario,
                cantidad_items=max(items, 1),
            )
            envio = Envio.objects.create(
                viaje=viaje,
                producto=producto,
                aprobado=True,
                tarifa=tarifa,
                peso=Decimal(peso),
                costo_compra=Decimal(compra),
                fee_tarjeta=Decimal(f_tarjeta),
                fee_cuenta_premium=Decimal(f_premium),
            )
            recalcular_envio(envio)

            if pagado:
                envio.monto_pagado = envio.monto_total
                envio.save(update_fields=["monto_pagado"])
                recalcular_envio(envio)

        self.stdout.write(
            f"Viaje de ejemplo creado: {len(FILAS)} envíos, "
            f"ingresos ${viaje.ingresos_totales}, ganancia ${viaje.ganancia}."
        )
