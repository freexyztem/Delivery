import os
from decimal import Decimal
from unittest.mock import patch

from django.apps import apps
from django.test import TestCase, override_settings
from rest_framework.test import APITestCase

from .bootstrap import crear_administrador_inicial
from .models import Envio, Producto, StaffViaje, Tarifa, User, Viaje
from .services import calcular_monto_envio


class DatosBase:
    """Dos clientes con un envío cada uno, en viajes distintos."""

    @classmethod
    def setUpTestData(cls):
        clave = "Clave-larga-123"
        cls.admin = User.objects.create_superuser("admin", "a@example.com", clave)
        cls.staff = User.objects.create_user("staff", password=clave, is_staff=True)
        cls.ana = User.objects.create_user("ana", password=clave)
        cls.luis = User.objects.create_user("luis", password=clave)

        cls.tarifa = Tarifa.objects.create(
            nombre="Regular", precio_por_libra=Decimal("10.00")
        )
        cls.viaje_ana = Viaje.objects.create(fecha="2026-12-20")
        cls.viaje_luis = Viaje.objects.create(fecha="2026-12-27")
        StaffViaje.objects.create(
            viaje=cls.viaje_ana,
            usuario=cls.staff,
            rol=StaffViaje.Rol.REPARTIDOR,
        )

        cls.zapatos = Producto.objects.create(nombre="Zapatos", cliente=cls.ana)
        cls.telefono = Producto.objects.create(
            nombre="Teléfono",
            cliente=cls.luis,
            categoria=Producto.Categoria.ELECTRONICO,
        )
        cls.envio_ana = Envio.objects.create(
            viaje=cls.viaje_ana,
            producto=cls.zapatos,
            tarifa=cls.tarifa,
            peso=Decimal("5.00"),
            extra_fee=Decimal("5.00"),
        )
        cls.envio_luis = Envio.objects.create(
            viaje=cls.viaje_luis,
            producto=cls.telefono,
            tarifa=cls.tarifa,
            peso=Decimal("2.00"),
            precio_fijo=Decimal("35.00"),
        )


class CalculoTest(DatosBase, TestCase):

    def test_montos_y_peso(self):
        self.assertEqual(calcular_monto_envio(self.envio_ana), Decimal("55.00"))
        self.assertEqual(calcular_monto_envio(self.envio_luis), Decimal("35.00"))
        self.assertEqual(self.viaje_luis.peso_total, Decimal("2.00"))


class PermisosTest(DatosBase, APITestCase):

    def ids(self, usuario, recurso):
        self.client.force_authenticate(usuario)
        respuesta = self.client.get(f"/api/{recurso}/")
        self.assertEqual(respuesta.status_code, 200)
        return {fila["id"] for fila in respuesta.data}

    def test_cada_rol_ve_solo_lo_suyo(self):
        esperado = {
            "viajes": (self.viaje_ana.id, self.viaje_luis.id),
            "productos": (self.zapatos.id, self.telefono.id),
            "envios": (self.envio_ana.id, self.envio_luis.id),
        }
        for recurso, (de_ana, de_luis) in esperado.items():
            with self.subTest(recurso=recurso):
                self.assertEqual(self.ids(self.admin, recurso), {de_ana, de_luis})
                self.assertEqual(self.ids(self.staff, recurso), {de_ana})
                self.assertEqual(self.ids(self.ana, recurso), {de_ana})
                self.assertEqual(self.ids(self.luis, recurso), {de_luis})

        self.assertEqual(self.ids(self.ana, "staff"), set())

    def test_solo_el_administrador_escribe(self):
        for usuario in (self.ana, self.staff):
            self.client.force_authenticate(usuario)
            for recurso in ("tarifas", "viajes", "staff", "productos", "envios"):
                with self.subTest(usuario=usuario.username, recurso=recurso):
                    respuesta = self.client.post(f"/api/{recurso}/", {})
                    self.assertEqual(respuesta.status_code, 403)

            respuesta = self.client.delete(f"/api/viajes/{self.viaje_ana.id}/")
            self.assertEqual(respuesta.status_code, 403)

    def test_datos_financieros_solo_para_el_administrador(self):
        self.client.force_authenticate(self.ana)
        self.assertNotIn("ganancia", self.client.get("/api/viajes/").data[0])
        self.assertNotIn("gastos_empresa", self.client.get("/api/envios/").data[0])

        self.client.force_authenticate(self.admin)
        self.assertIn("ganancia", self.client.get("/api/viajes/").data[0])
        self.assertIn("gastos_empresa", self.client.get("/api/envios/").data[0])

    def test_el_administrador_crea_un_envio(self):
        self.client.force_authenticate(self.admin)
        producto = self.client.post(
            "/api/productos/", {"nombre": "Bolso", "cliente": self.ana.id}
        )
        self.assertEqual(producto.status_code, 201)
        envio = self.client.post(
            "/api/envios/",
            {
                "viaje": self.viaje_ana.id,
                "producto": producto.data["id"],
                "tarifa": self.tarifa.id,
                "peso": "3.00",
            },
        )
        self.assertEqual(envio.status_code, 201)
        self.assertEqual(envio.data["monto_total"], "30.00")


class AdministradorInicialTest(TestCase):

    def ejecutar(self, clave):
        variables = {
            "DJANGO_SUPERUSER_USERNAME": "jefe",
            "DJANGO_SUPERUSER_PASSWORD": clave,
        }
        with patch.dict(os.environ, variables), patch("builtins.print"):
            crear_administrador_inicial(
                sender=apps.get_app_config("delivery"), using="default"
            )

    def test_se_crea_una_sola_vez(self):
        self.ejecutar("Clave-larga-123")
        self.ejecutar("Otra-clave-larga-456")
        usuario = User.objects.get(username="jefe")
        self.assertTrue(usuario.is_superuser)
        self.assertTrue(usuario.check_password("Clave-larga-123"))

    def test_rechaza_clave_debil(self):
        self.ejecutar("123")
        self.assertFalse(User.objects.filter(username="jefe").exists())


ALMACENAMIENTO_SIMPLE = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


@override_settings(STORAGES=ALMACENAMIENTO_SIMPLE)
class PanelAdminTest(DatosBase, TestCase):
    """Crear envíos desde /admin debe comportarse igual que en la API."""

    def datos(self, **cambios):
        datos = {
            "viaje": self.viaje_luis.id,
            "producto": self.zapatos.id,
            "tarifa": self.tarifa.id,
            "peso": "4.00",
            "gastos_empresa": "0",
            "extra_fee": "2.00",
            "precio_fijo": "0",
            "estado_entrega": "PENDIENTE",
            "monto_pagado": "0",
        }
        datos.update(cambios)
        return datos

    def crear(self, **cambios):
        self.client.force_login(self.admin)
        return self.client.post("/admin/delivery/envio/add/", self.datos(**cambios))

    def test_calcula_total_y_estado(self):
        respuesta = self.crear(monto_pagado="10.00")
        self.assertEqual(respuesta.status_code, 302)
        envio = Envio.objects.get(viaje=self.viaje_luis, producto=self.zapatos)
        self.assertEqual(envio.monto_total, Decimal("42.00"))
        self.assertEqual(envio.estado_pago, Envio.EstadoPago.PARCIAL)

    def test_rechaza_datos_invalidos(self):
        for cambios in (
            {"peso": "-5"},
            {"peso": "0"},
            {"extra_fee": "-1"},
            {"monto_pagado": "-1"},
            {"precio_fijo": "10"},
        ):
            with self.subTest(cambios=cambios):
                respuesta = self.crear(**cambios)
                self.assertEqual(respuesta.status_code, 200)
                self.assertFalse(
                    Envio.objects.filter(
                        viaje=self.viaje_luis, producto=self.zapatos
                    ).exists()
                )

    def test_editar_actualiza_el_estado(self):
        self.crear()
        envio = Envio.objects.get(viaje=self.viaje_luis, producto=self.zapatos)
        self.client.post(
            f"/admin/delivery/envio/{envio.id}/change/",
            self.datos(monto_pagado="42.00"),
        )
        envio.refresh_from_db()
        self.assertEqual(envio.estado_pago, Envio.EstadoPago.PAGADO)


class PagosApiTest(DatosBase, APITestCase):

    def actualizar(self, **cambios):
        self.client.force_authenticate(self.admin)
        return self.client.patch(f"/api/envios/{self.envio_ana.id}/", cambios)

    def test_estados_de_pago(self):
        # El total del envío de Ana es 55.00
        casos = (
            ("0.00", "PENDIENTE"),
            ("20.00", "PARCIAL"),
            ("55.00", "PAGADO"),
            ("60.00", "CREDITO"),
        )
        for pagado, estado in casos:
            with self.subTest(pagado=pagado):
                respuesta = self.actualizar(monto_pagado=pagado)
                self.assertEqual(respuesta.status_code, 200)
                self.assertEqual(respuesta.data["estado_pago"], estado)

    def test_el_estado_de_pago_no_se_puede_forzar(self):
        respuesta = self.actualizar(estado_pago="PAGADO")
        self.assertEqual(respuesta.data["estado_pago"], "PENDIENTE")

    def test_rechaza_datos_invalidos(self):
        for cambios in ({"peso": "-5"}, {"monto_pagado": "-1"}, {"extra_fee": "-1"}):
            with self.subTest(cambios=cambios):
                self.assertEqual(self.actualizar(**cambios).status_code, 400)

    def test_cambiar_la_tarifa_recalcula_el_estado(self):
        self.actualizar(monto_pagado="55.00")
        barata = Tarifa.objects.create(nombre="Barata", precio_por_libra="5.00")
        respuesta = self.actualizar(tarifa=barata.id)
        # 5 lb x 5 + 5 extra = 30 -> lo pagado (55) excede el total
        self.assertEqual(respuesta.data["monto_total"], "30.00")
        self.assertEqual(respuesta.data["estado_pago"], "CREDITO")


class SesionTest(APITestCase):

    @classmethod
    def setUpTestData(cls):
        User.objects.create_user("ana", password="Clave-larga-123")

    def iniciar(self):
        respuesta = self.client.post(
            "/api/token/", {"username": "ana", "password": "Clave-larga-123"}
        )
        self.assertEqual(respuesta.status_code, 200)
        return respuesta.data

    def test_la_renovacion_rota_el_token(self):
        antiguo = self.iniciar()["refresh"]

        nuevo = self.client.post("/api/token/refresh/", {"refresh": antiguo})
        self.assertEqual(nuevo.status_code, 200)
        self.assertIn("access", nuevo.data)
        self.assertNotEqual(nuevo.data["refresh"], antiguo)

        # El token anterior ya no sirve.
        repetido = self.client.post("/api/token/refresh/", {"refresh": antiguo})
        self.assertEqual(repetido.status_code, 401)

    def test_cerrar_sesion_revoca_el_token(self):
        refresh = self.iniciar()["refresh"]

        salida = self.client.post("/api/token/logout/", {"refresh": refresh})
        self.assertEqual(salida.status_code, 204)

        renovar = self.client.post("/api/token/refresh/", {"refresh": refresh})
        self.assertEqual(renovar.status_code, 401)

    def test_cerrar_sesion_es_tolerante(self):
        for cuerpo in ({}, {"refresh": "basura"}):
            with self.subTest(cuerpo=cuerpo):
                respuesta = self.client.post("/api/token/logout/", cuerpo)
                self.assertEqual(respuesta.status_code, 204)
