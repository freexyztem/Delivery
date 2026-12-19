import os
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.apps import apps
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from rest_framework.test import APITestCase

from .bootstrap import crear_administrador_inicial
from .models import (
    Conexion,
    Envio,
    MarcaEnvio,
    RegistroCambio,
    Mensaje,
    Producto,
    StaffViaje,
    Tarifa,
    User,
    Viaje,
)
from .services import calcular_monto_envio, recalcular_envio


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
            aprobado=True,
            tarifa=cls.tarifa,
            peso=Decimal("5.00"),
            extra_fee=Decimal("5.00"),
        )
        cls.envio_luis = Envio.objects.create(
            viaje=cls.viaje_luis,
            producto=cls.telefono,
            aprobado=True,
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
                if recurso == "viajes":
                    # Los clientes ven todos los viajes, aunque no tengan
                    # productos en ellos.
                    self.assertEqual(self.ids(self.ana, recurso), {de_ana, de_luis})
                    self.assertEqual(self.ids(self.luis, recurso), {de_ana, de_luis})
                    continue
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
            "costo_compra": "0",
            "fee_tarjeta": "0",
            "fee_cuenta_premium": "0",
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
            {"costo_compra": "-1"},
            {"fee_tarjeta": "-1"},
            {"fee_cuenta_premium": "-1"},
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


class HojaDeCalculoTest(APITestCase):
    """
    Reproduce la hoja de cálculo original con el comando de ejemplo.
    Los números esperados salen de esa hoja.
    """

    @classmethod
    def setUpTestData(cls):
        with patch("builtins.print"):
            call_command("cargar_ejemplo", stdout=StringIO())
        cls.viaje = Viaje.objects.get(nombre="Viaje de ejemplo")

    def envio_de(self, pedido):
        return Envio.objects.get(producto__nombre=pedido)

    def test_totales_por_fila(self):
        esperado = {
            "Compra de ropa (solo compra)": "32.85",
            "Compra de calzado": "23.18",
            "Pedido grande con peso": "332.52",
            "Pedido para la sobrina": "65.78",
            "Dos artículos": "63.69",
            "Un artículo": "49.99",
            "Tres artículos con peso": "252.64",
            "Juguetes (solo peso)": "120.00",
            "Reembolso de fees": "300.00",
        }
        for pedido, total in esperado.items():
            with self.subTest(pedido=pedido):
                self.assertEqual(self.envio_de(pedido).monto_total, Decimal(total))

    def test_ganancia_por_fila_es_peso_por_tarifa(self):
        self.assertEqual(
            self.envio_de("Pedido grande con peso").ganancia, Decimal("120.00")
        )
        self.assertEqual(self.envio_de("Compra de calzado").ganancia, Decimal("0.00"))
        self.assertEqual(self.envio_de("Reembolso de fees").ganancia, Decimal("0.00"))

    def test_totales_del_viaje(self):
        self.assertEqual(self.viaje.peso_total, Decimal("42.00"))
        self.assertEqual(self.viaje.ingresos_totales, Decimal("1300.65"))
        # 420 de peso x tarifa menos 265 de pasaje y propina
        self.assertEqual(self.viaje.ganancia, Decimal("155.00"))

    def test_estados_de_pago(self):
        self.assertEqual(
            self.envio_de("Pedido grande con peso").estado_pago, "PAGADO"
        )
        self.assertEqual(self.envio_de("Reembolso de fees").estado_pago, "PENDIENTE")

    def test_lempiras_como_en_la_hoja(self):
        self.client.force_authenticate(
            User.objects.create_superuser("jefe", "j@x.com", "Clave-larga-123")
        )
        respuesta = self.client.get("/api/envios/")
        lempiras = {
            fila["sku"]: fila["monto_total_lps"] for fila in respuesta.json()
        }
        grande = self.envio_de("Pedido grande con peso")
        solo_compra = self.envio_de("Compra de ropa (solo compra)")
        calzado = self.envio_de("Compra de calzado")
        self.assertEqual(lempiras[grande.sku], "9011.29")
        self.assertEqual(lempiras[solo_compra.sku], "890.24")
        self.assertEqual(lempiras[calzado.sku], "628.18")

    def test_no_se_carga_dos_veces(self):
        with self.assertRaises(CommandError):
            call_command("cargar_ejemplo", stdout=StringIO())

    def test_un_cliente_no_ve_ganancias(self):
        self.client.force_authenticate(User.objects.get(username="demo_ana"))
        filas = self.client.get("/api/envios/").json()
        self.assertEqual(len(filas), 4)
        self.assertNotIn("ganancia", filas[0])
        self.assertNotIn("gastos_empresa", filas[0])
        self.assertIn("monto_total_lps", filas[0])


class DatosParaLaPantallaTest(DatosBase, APITestCase):

    def test_precio_sin_fees(self):
        recalcular_envio(self.envio_ana)
        self.client.force_authenticate(self.ana)
        fila = self.client.get("/api/envios/").json()[0]
        # 5 lb x $10 + $5 de extra: el extra se muestra como fee
        self.assertEqual(fila["subtotal"], "50.00")
        self.assertEqual(fila["fee_total"], "5.00")
        self.assertEqual(fila["monto_total"], "55.00")

    def test_las_seis_etapas_del_envio(self):
        etapas = [valor for valor, _ in Envio.EstadoEntrega.choices]
        self.assertEqual(
            etapas,
            ["PENDIENTE", "EMPACANDO", "ENVIADO", "RECIBIDO", "ENTREGANDO", "ENTREGADO"],
        )

    def test_iniciales_del_usuario(self):
        self.client.force_authenticate(self.ana)
        self.assertEqual(self.client.get("/api/usuario/").json()["iniciales"], "AN")

        self.ana.first_name, self.ana.last_name = "Ana", "Gómez"
        self.ana.save()
        self.assertEqual(self.client.get("/api/usuario/").json()["iniciales"], "AG")



class PerfilTest(DatosBase, APITestCase):

    FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="

    def test_ver_y_editar_el_propio_perfil(self):
        self.client.force_authenticate(self.ana)

        datos = self.client.get("/api/usuario/").data
        self.assertEqual(datos["moneda"], "USD")
        self.assertEqual(datos["rol"], "cliente")

        respuesta = self.client.patch(
            "/api/usuario/",
            {
                "first_name": "Ana",
                "last_name": "Gómez",
                "email": "ana@ejemplo.com",
                "telefono": "+504 9999-0000",
                "moneda": "HNL",
                "foto": self.FOTO,
            },
            format="json",
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta.data["iniciales"], "AG")
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.moneda, "HNL")
        self.assertEqual(self.ana.telefono, "+504 9999-0000")

    def test_iniciales_sin_nombre_usan_el_usuario(self):
        self.client.force_authenticate(self.ana)
        self.assertEqual(
            self.client.get("/api/usuario/").data["iniciales"],
            self.ana.username[:2].upper(),
        )

    def test_datos_invalidos(self):
        self.client.force_authenticate(self.ana)
        invalidos = [
            {"moneda": "EUR"},
            {"email": "no-es-un-correo"},
            {"telefono": "abc"},
            {"foto": "http://sitio.com/foto.jpg"},
            {"foto": "data:image/jpeg;base64," + "A" * 300_001},
        ]
        for datos in invalidos:
            with self.subTest(datos=datos):
                respuesta = self.client.patch("/api/usuario/", datos, format="json")
                self.assertEqual(respuesta.status_code, 400)

    def test_no_se_puede_cambiar_rol_ni_usuario(self):
        self.client.force_authenticate(self.ana)
        self.client.patch(
            "/api/usuario/",
            {"is_superuser": True, "is_staff": True, "username": "otro"},
            format="json",
        )
        self.ana.refresh_from_db()
        self.assertFalse(self.ana.is_superuser)
        self.assertFalse(self.ana.is_staff)
        self.assertNotEqual(self.ana.username, "otro")

    def test_requiere_sesion(self):
        self.assertEqual(self.client.get("/api/usuario/").status_code, 401)


class AprobacionTest(DatosBase, APITestCase):

    def nuevo_envio(self):
        return Envio.objects.create(
            viaje=self.viaje_ana,
            producto=Producto.objects.create(nombre="Gafas", cliente=self.ana),
            tarifa=self.tarifa,
            peso=Decimal("1.00"),
        )

    def test_producto_nuevo_nace_sin_aprobar_y_el_staff_no_lo_ve(self):
        envio = self.nuevo_envio()
        self.assertFalse(envio.aprobado)

        self.client.force_authenticate(self.staff)
        ids = {fila["id"] for fila in self.client.get("/api/envios/").data}
        self.assertNotIn(envio.id, ids)
        self.assertIn(self.envio_ana.id, ids)

        # El cliente sí lo ve, con su marca de aprobación.
        self.client.force_authenticate(self.ana)
        filas = {f["id"]: f for f in self.client.get("/api/envios/").data}
        self.assertFalse(filas[envio.id]["aprobado"])

    def test_el_admin_aprueba_y_cambia_el_estado(self):
        envio = self.nuevo_envio()
        self.client.force_authenticate(self.admin)

        # Sin aprobar no puede avanzar.
        respuesta = self.client.patch(
            f"/api/envios/{envio.id}/", {"estado_entrega": "ENVIADO"}, format="json"
        )
        self.assertEqual(respuesta.status_code, 400)

        # Aprobar y avanzar en la misma petición.
        respuesta = self.client.patch(
            f"/api/envios/{envio.id}/",
            {"aprobado": True, "estado_entrega": "ENVIADO"},
            format="json",
        )
        self.assertEqual(respuesta.status_code, 200)
        envio.refresh_from_db()
        self.assertTrue(envio.aprobado)
        self.assertEqual(envio.estado_entrega, "ENVIADO")

    def test_nadie_mas_aprueba(self):
        envio = self.nuevo_envio()
        for usuario in (self.staff, self.ana):
            self.client.force_authenticate(usuario)
            respuesta = self.client.patch(
                f"/api/envios/{envio.id}/", {"aprobado": True}, format="json"
            )
            self.assertEqual(respuesta.status_code, 403)

    def test_el_admin_asigna_viajes_al_staff(self):
        self.client.force_authenticate(self.admin)
        respuesta = self.client.post(
            "/api/staff/",
            {
                "viaje": self.viaje_luis.id,
                "usuario": self.staff.id,
                "rol": "REPARTIDOR",
            },
            format="json",
        )
        self.assertEqual(respuesta.status_code, 201)

        self.client.force_authenticate(self.staff)
        ids = {fila["id"] for fila in self.client.get("/api/viajes/").data}
        self.assertIn(self.viaje_luis.id, ids)


class MensajesTest(DatosBase, APITestCase):

    def test_el_admin_envia_a_varios(self):
        self.client.force_authenticate(self.admin)
        respuesta = self.client.post(
            "/api/mensajes/",
            {"destinatarios": [self.ana.id, self.staff.id], "texto": "  Hola  "},
            format="json",
        )
        self.assertEqual(respuesta.status_code, 201)
        self.assertEqual(respuesta.data["enviados"], 2)
        self.assertEqual(Mensaje.objects.filter(texto="Hola").count(), 2)

        # El admin ve lo que envió.
        self.assertEqual(len(self.client.get("/api/mensajes/").data), 2)

    def test_cada_uno_lee_solo_los_suyos_y_los_marca(self):
        Mensaje.objects.create(remitente=self.admin, destinatario=self.ana, texto="Para Ana")
        mensaje_luis = Mensaje.objects.create(
            remitente=self.admin, destinatario=self.luis, texto="Para Luis"
        )

        self.client.force_authenticate(self.ana)
        filas = self.client.get("/api/mensajes/").data
        self.assertEqual([f["texto"] for f in filas], ["Para Ana"])

        # Ana no puede tocar el de Luis (ni verlo).
        respuesta = self.client.patch(
            f"/api/mensajes/{mensaje_luis.id}/", {"leido": True}, format="json"
        )
        self.assertEqual(respuesta.status_code, 404)

        respuesta = self.client.patch(
            f"/api/mensajes/{filas[0]['id']}/", {"leido": True}, format="json"
        )
        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(Mensaje.objects.get(id=filas[0]["id"]).leido)

    def test_solo_el_admin_envia_y_el_texto_no_se_edita(self):
        self.client.force_authenticate(self.ana)
        respuesta = self.client.post(
            "/api/mensajes/",
            {"destinatarios": [self.luis.id], "texto": "Hola"},
            format="json",
        )
        self.assertEqual(respuesta.status_code, 403)

        mensaje = Mensaje.objects.create(
            remitente=self.admin, destinatario=self.ana, texto="Original"
        )
        self.client.patch(
            f"/api/mensajes/{mensaje.id}/", {"texto": "Cambiado"}, format="json"
        )
        mensaje.refresh_from_db()
        self.assertEqual(mensaje.texto, "Original")

    def test_datos_invalidos(self):
        self.client.force_authenticate(self.admin)
        invalidos = [
            {"destinatarios": [], "texto": "Hola"},
            {"destinatarios": [self.ana.id], "texto": "   "},
            {"destinatarios": [self.ana.id], "texto": "x" * 1001},
            {"destinatarios": [99999], "texto": "Hola"},
            {"destinatarios": [self.admin.id], "texto": "Hola"},
        ]
        for datos in invalidos:
            with self.subTest(datos=datos):
                respuesta = self.client.post("/api/mensajes/", datos, format="json")
                self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(Mensaje.objects.count(), 0)

    def test_requiere_sesion(self):
        self.assertEqual(self.client.get("/api/mensajes/").status_code, 401)


class CrearUsuariosTest(DatosBase, APITestCase):

    DATOS = {
        "username": "nuevo",
        "password": "Clave-segura-2026",
        "first_name": "Nora",
        "last_name": "Pérez",
        "email": "nora@ejemplo.com",
        "telefono": "+504 3333-4444",
    }

    def crear(self, **extra):
        self.client.force_authenticate(self.admin)
        return self.client.post("/api/usuarios/", {**self.DATOS, **extra}, format="json")

    def test_cada_rol_queda_con_sus_permisos(self):
        esperado = {
            "cliente": (False, False),
            "staff": (True, False),
            "admin": (True, True),
        }
        for rol, (es_staff, es_super) in esperado.items():
            with self.subTest(rol=rol):
                respuesta = self.crear(username=f"u_{rol}", rol=rol)
                self.assertEqual(respuesta.status_code, 201)
                self.assertEqual(respuesta.data["rol"], rol)
                self.assertNotIn("password", respuesta.data)
                usuario = User.objects.get(username=f"u_{rol}")
                self.assertEqual((usuario.is_staff, usuario.is_superuser), (es_staff, es_super))
                self.assertTrue(usuario.check_password(self.DATOS["password"]))

    def test_datos_invalidos(self):
        invalidos = [
            {"rol": "dios"},
            {"rol": "cliente", "password": "123"},
            {"rol": "cliente", "password": "password"},
            {"rol": "cliente", "username": "ANA"},
            {"rol": "cliente", "username": "con espacios"},
            {"rol": "cliente", "email": "malo"},
            {"rol": "cliente", "telefono": "abc"},
        ]
        for datos in invalidos:
            with self.subTest(datos=datos):
                self.assertEqual(self.crear(**datos).status_code, 400)
        self.assertFalse(User.objects.filter(username="nuevo").exists())

    def test_solo_el_administrador_crea(self):
        for usuario in (self.staff, self.ana):
            self.client.force_authenticate(usuario)
            respuesta = self.client.post(
                "/api/usuarios/", {**self.DATOS, "rol": "admin"}, format="json"
            )
            self.assertEqual(respuesta.status_code, 403)


class SolicitudProductoTest(DatosBase, APITestCase):

    URL = "/api/solicitar-producto/"

    def pedir(self, usuario, **datos):
        self.client.force_authenticate(usuario)
        base = {"nombre": "Tenis", "rubro": "CALZADO"}
        return self.client.post(self.URL, {**base, **datos}, format="json")

    def test_el_cliente_anade_al_viaje_actual(self):
        respuesta = self.pedir(self.ana, cantidad_items=2)
        self.assertEqual(respuesta.status_code, 201)

        envio = Envio.objects.get(id=respuesta.data["id"])
        self.assertEqual(envio.viaje, self.viaje_luis)  # el más reciente
        self.assertEqual(envio.producto.cliente, self.ana)
        self.assertEqual(envio.producto.rubro, "CALZADO")
        self.assertEqual(envio.producto.categoria, "REGULAR")
        self.assertEqual(envio.producto.cantidad_items, 2)
        self.assertFalse(envio.aprobado)
        self.assertEqual(envio.peso, Decimal("0.00"))

    def test_electronico_se_cobra_con_precio_fijo(self):
        respuesta = self.pedir(self.ana, nombre="Laptop", rubro="ELECTRONICO")
        producto = Envio.objects.get(id=respuesta.data["id"]).producto
        self.assertEqual(producto.categoria, "ELECTRONICO")

    def test_el_cliente_no_puede_salirse_de_lo_suyo(self):
        # Otro viaje que no es el actual.
        self.assertEqual(
            self.pedir(self.ana, viaje=self.viaje_ana.id).status_code, 400
        )
        # Para otro cliente.
        self.assertEqual(
            self.pedir(self.ana, cliente=self.luis.id).status_code, 400
        )
        # El personal no añade productos.
        self.assertEqual(self.pedir(self.staff).status_code, 400)
        self.assertEqual(Producto.objects.filter(nombre="Tenis").count(), 0)

    def test_el_admin_anade_para_un_cliente_en_cualquier_viaje(self):
        sin_cliente = self.pedir(self.admin)
        self.assertEqual(sin_cliente.status_code, 400)

        respuesta = self.pedir(
            self.admin, cliente=self.luis.id, viaje=self.viaje_ana.id
        )
        self.assertEqual(respuesta.status_code, 201)
        envio = Envio.objects.get(id=respuesta.data["id"])
        self.assertEqual((envio.producto.cliente, envio.viaje), (self.luis, self.viaje_ana))

        # No se puede para el personal ni para otro admin.
        for destino in (self.staff, self.admin):
            self.assertEqual(self.pedir(self.admin, cliente=destino.id).status_code, 400)

    def test_datos_invalidos(self):
        invalidos = [
            {"nombre": "   "},
            {"rubro": "MUEBLES"},
            {"cantidad_items": 0},
            {"cantidad_items": 100},
            {"descripcion": "x" * 501},
        ]
        for datos in invalidos:
            with self.subTest(datos=datos):
                self.assertEqual(self.pedir(self.ana, **datos).status_code, 400)

    def test_sin_tarifas_se_crea_y_se_exige_al_aprobar(self):
        Tarifa.objects.update(activa=False)
        respuesta = self.pedir(self.ana)
        self.assertEqual(respuesta.status_code, 201)
        envio = Envio.objects.get(id=respuesta.data["id"])
        self.assertIsNone(envio.tarifa)

        self.client.force_authenticate(self.admin)
        url = f"/api/envios/{envio.id}/"
        r = self.client.patch(url, {"aprobado": True, "peso": "2"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("tarifa", r.data)

        nueva = Tarifa.objects.create(nombre="Nueva", precio_por_libra=Decimal("8.00"))
        r = self.client.patch(
            url, {"aprobado": True, "peso": "2", "tarifa": nueva.id}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(Decimal(r.data["monto_total"]), Decimal("16.00"))

    def test_la_tarifa_del_viaje_se_usa_por_defecto(self):
        cara = Tarifa.objects.create(nombre="Cara", precio_por_libra=Decimal("15.00"))
        self.viaje_luis.tarifa = cara
        self.viaje_luis.save()
        r = self.pedir(self.ana)
        self.assertEqual(Envio.objects.get(id=r.data["id"]).tarifa, cara)
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.ultima_tarifa, cara)

    def test_sin_tarifa_de_viaje_se_usa_la_ultima_del_cliente(self):
        otra = Tarifa.objects.create(nombre="Otra", precio_por_libra=Decimal("12.00"))
        self.ana.ultima_tarifa = otra
        self.ana.save()
        r = self.pedir(self.ana)
        self.assertEqual(Envio.objects.get(id=r.data["id"]).tarifa, otra)

    def test_el_admin_elige_la_tarifa_y_el_cliente_no(self):
        otra = Tarifa.objects.create(nombre="Otra", precio_por_libra=Decimal("12.00"))
        r = self.pedir(self.admin, cliente=self.ana.id, tarifa=otra.id)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Envio.objects.get(id=r.data["id"]).tarifa, otra)
        self.assertEqual(self.pedir(self.ana, tarifa=otra.id).status_code, 400)
        otra.activa = False
        otra.save()
        self.assertEqual(
            self.pedir(self.admin, cliente=self.ana.id, tarifa=otra.id).status_code, 400
        )

    def test_el_admin_fija_la_tarifa_del_viaje(self):
        self.client.force_authenticate(self.admin)
        r = self.client.patch(
            f"/api/viajes/{self.viaje_luis.id}/", {"tarifa": self.tarifa.id}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["tarifa"], self.tarifa.id)
        self.client.force_authenticate(self.ana)
        r = self.client.get(f"/api/viajes/{self.viaje_luis.id}/")
        self.assertNotIn("tarifa", r.data)

    def test_requiere_sesion(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(self.URL, {}, format="json").status_code, 401)

    def test_el_admin_aprueba_con_peso_y_precio(self):
        envio_id = self.pedir(self.ana).data["id"]
        self.client.force_authenticate(self.admin)
        url = f"/api/envios/{envio_id}/"

        # Sin peso ni precio no se aprueba.
        self.assertEqual(
            self.client.patch(url, {"aprobado": True}, format="json").status_code, 400
        )

        respuesta = self.client.patch(
            url, {"aprobado": True, "peso": "3.50"}, format="json"
        )
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(Decimal(respuesta.data["monto_total"]), Decimal("35.00"))

    def test_electronico_exige_precio_fijo_al_aprobar(self):
        envio_id = self.pedir(self.ana, nombre="Laptop", rubro="ELECTRONICO").data["id"]
        self.client.force_authenticate(self.admin)
        url = f"/api/envios/{envio_id}/"

        # Solo con peso: no, porque se cobra con precio fijo.
        self.assertEqual(
            self.client.patch(url, {"aprobado": True, "peso": "5"}, format="json").status_code,
            400,
        )

        respuesta = self.client.patch(
            url,
            {"aprobado": True, "peso": "5", "precio_fijo": "100.00"},
            format="json",
        )
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(Decimal(respuesta.data["monto_total"]), Decimal("100.00"))


class GestionUsuariosTest(DatosBase, APITestCase):

    def setUp(self):
        self.client.force_authenticate(self.admin)

    def test_editar_datos_y_rol(self):
        r = self.client.patch(
            f"/api/usuarios/{self.ana.id}/",
            {"first_name": "Ana", "email": "ana@example.com", "rol": "staff"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["rol"], "staff")
        self.ana.refresh_from_db()
        self.assertTrue(self.ana.is_staff)
        self.assertFalse(self.ana.is_superuser)
        self.assertEqual(self.ana.first_name, "Ana")

    def test_usuario_repetido_y_clave_debil(self):
        url = f"/api/usuarios/{self.ana.id}/"
        r = self.client.patch(url, {"username": "LUIS"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.patch(url, {"password": "123"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.patch(url, {"password": "Otra-clave-segura-9"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.ana.refresh_from_db()
        self.assertTrue(self.ana.check_password("Otra-clave-segura-9"))

    def test_desactivar_bloquea_acceso(self):
        r = self.client.patch(
            f"/api/usuarios/{self.ana.id}/", {"is_active": False}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.data["is_active"])

        self.client.force_authenticate(None)
        login = self.client.post(
            "/api/token/",
            {"username": "ana", "password": "Clave-larga-123"},
            format="json",
        )
        self.assertEqual(login.status_code, 401)

        self.client.force_authenticate(self.admin)
        self.client.patch(
            f"/api/usuarios/{self.ana.id}/", {"is_active": True}, format="json"
        )
        self.client.force_authenticate(None)
        login = self.client.post(
            "/api/token/",
            {"username": "ana", "password": "Clave-larga-123"},
            format="json",
        )
        self.assertEqual(login.status_code, 200)

    def test_no_puede_dañarse_a_si_mismo(self):
        url = f"/api/usuarios/{self.admin.id}/"
        self.assertEqual(
            self.client.patch(url, {"is_active": False}, format="json").status_code, 400
        )
        self.assertEqual(
            self.client.patch(url, {"rol": "cliente"}, format="json").status_code, 400
        )
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertTrue(User.objects.filter(pk=self.admin.pk).exists())

    def test_eliminar(self):
        # Con productos: no se puede.
        r = self.client.delete(f"/api/usuarios/{self.ana.id}/")
        self.assertEqual(r.status_code, 409)
        self.assertTrue(User.objects.filter(pk=self.ana.pk).exists())

        # Sin datos asociados: sí.
        nuevo = User.objects.create_user("nuevo", password="Clave-larga-123")
        r = self.client.delete(f"/api/usuarios/{nuevo.id}/")
        self.assertEqual(r.status_code, 204)
        self.assertFalse(User.objects.filter(pk=nuevo.pk).exists())

    def test_solo_admin(self):
        for quien in (self.staff, self.ana):
            self.client.force_authenticate(quien)
            self.assertEqual(
                self.client.patch(
                    f"/api/usuarios/{self.luis.id}/", {"is_active": False}, format="json"
                ).status_code,
                403,
            )
            self.assertEqual(self.client.delete(f"/api/usuarios/{self.luis.id}/").status_code, 403)


class GestionViajesTest(DatosBase, APITestCase):

    def setUp(self):
        self.client.force_authenticate(self.admin)

    def test_crear_y_editar_viaje(self):
        r = self.client.post(
            "/api/viajes/", {"fecha": "2027-01-10", "nombre": "Enero"}, format="json"
        )
        self.assertEqual(r.status_code, 201)
        r2 = self.client.patch(
            f"/api/viajes/{r.data['id']}/", {"fecha": "2027-01-12"}, format="json"
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.data["fecha"], "2027-01-12")
        bad = self.client.patch(
            f"/api/viajes/{r.data['id']}/", {"tipo_cambio_lps": "0"}, format="json"
        )
        self.assertEqual(bad.status_code, 400)

    def test_resumen_con_fees_y_gastos(self):
        recalcular_envio(self.envio_ana)
        self.client.post(
            "/api/gastos/",
            {"viaje": self.viaje_ana.id, "concepto": "Pasaje", "monto": "20.00"},
            format="json",
        )
        r = self.client.get(f"/api/viajes/{self.viaje_ana.id}/")
        self.assertEqual(Decimal(r.data["peso_total"]), Decimal("5.00"))
        self.assertEqual(Decimal(r.data["ingresos_totales"]), Decimal("55.00"))
        self.assertEqual(Decimal(r.data["fees_totales"]), self.envio_ana.fee_total)
        self.assertEqual(
            Decimal(r.data["gastos_totales"]),
            self.envio_ana.costos + Decimal("20.00"),
        )
        self.assertEqual(r.data["cantidad_envios"], 1)

    def test_fees_ocultos_al_staff_y_cliente(self):
        for quien in (self.staff, self.ana):
            self.client.force_authenticate(quien)
            r = self.client.get(f"/api/viajes/{self.viaje_ana.id}/")
            self.assertNotIn("fees_totales", r.data)
            self.assertNotIn("ganancia", r.data)
            self.assertEqual(self.client.get("/api/gastos/").status_code, 403)

    def test_gasto_negativo_y_borrado(self):
        r = self.client.post(
            "/api/gastos/",
            {"viaje": self.viaje_ana.id, "concepto": "X", "monto": "-1"},
            format="json",
        )
        self.assertEqual(r.status_code, 400)
        r = self.client.post(
            "/api/gastos/",
            {"viaje": self.viaje_ana.id, "concepto": "Propina", "monto": "5"},
            format="json",
        )
        self.assertEqual(self.client.delete(f"/api/gastos/{r.data['id']}/").status_code, 204)

    def test_eliminar_viaje(self):
        # Con productos: no.
        r = self.client.delete(f"/api/viajes/{self.viaje_ana.id}/")
        self.assertEqual(r.status_code, 409)
        # Vacío con staff asignado: sí.
        vacio = Viaje.objects.create(fecha="2027-02-01")
        StaffViaje.objects.create(viaje=vacio, usuario=self.staff, rol="VIAJERO")
        r = self.client.delete(f"/api/viajes/{vacio.id}/")
        self.assertEqual(r.status_code, 204)
        self.assertFalse(Viaje.objects.filter(pk=vacio.pk).exists())


class StaffSinPreciosTest(DatosBase, APITestCase):

    PRECIOS = (
        "tarifa", "extra_fee", "costo_compra", "fee_tarjeta", "fee_cuenta_premium",
        "precio_fijo", "estado_pago", "subtotal", "fee_total", "monto_total",
        "monto_total_lps", "monto_pagado", "gastos_empresa", "ganancia",
    )

    def test_el_staff_no_ve_precios_pero_si_cliente_y_estado(self):
        self.client.force_authenticate(self.staff)
        filas = self.client.get("/api/envios/").data
        self.assertEqual(len(filas), 1)
        fila = filas[0]
        for campo in self.PRECIOS:
            self.assertNotIn(campo, fila)
        self.assertEqual(fila["cliente_nombre"], "ana")
        self.assertEqual(fila["estado_entrega"], "PENDIENTE")
        self.assertEqual(self.client.get("/api/tarifas/").data, [])
        viaje = self.client.get(f"/api/viajes/{self.viaje_ana.id}/").data
        self.assertNotIn("ganancia", viaje)
        self.assertNotIn("tarifa", viaje)

    def test_cliente_y_admin_siguen_viendo_precios(self):
        for quien in (self.ana, self.admin):
            self.client.force_authenticate(quien)
            fila = self.client.get("/api/envios/").data[0]
            self.assertIn("monto_total", fila)
        self.client.force_authenticate(self.admin)
        self.assertEqual(len(self.client.get("/api/tarifas/").data), 1)


class RechazarDesactivarEliminarTest(DatosBase, APITestCase):

    def setUp(self):
        self.client.force_authenticate(self.admin)
        self.url = f"/api/envios/{self.envio_ana.id}/"

    def test_rechazar_con_motivo(self):
        r = self.client.patch(
            self.url, {"rechazado": True, "motivo_rechazo": "Prohibido"}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["rechazado"])
        self.assertFalse(r.data["aprobado"])
        self.assertEqual(r.data["estado_entrega"], "PENDIENTE")
        # El cliente lo ve rechazado con su motivo.
        self.client.force_authenticate(self.ana)
        fila = self.client.get("/api/envios/").data[0]
        self.assertTrue(fila["rechazado"])
        self.assertEqual(fila["motivo_rechazo"], "Prohibido")
        # El staff ya no lo ve.
        self.client.force_authenticate(self.staff)
        self.assertEqual(self.client.get("/api/envios/").data, [])

    def test_aprobar_un_rechazado_lo_reactiva(self):
        self.client.patch(self.url, {"rechazado": True}, format="json")
        r = self.client.patch(self.url, {"aprobado": True, "peso": "2"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.data["rechazado"])
        self.assertTrue(r.data["aprobado"])

    def test_desactivar_oculta_y_no_cuenta(self):
        antes = self.client.get(f"/api/viajes/{self.viaje_ana.id}/").data
        self.assertEqual(antes["cantidad_envios"], 1)
        r = self.client.patch(self.url, {"activo": False}, format="json")
        self.assertEqual(r.status_code, 200)
        despues = self.client.get(f"/api/viajes/{self.viaje_ana.id}/").data
        self.assertEqual(despues["cantidad_envios"], 0)
        self.assertEqual(Decimal(despues["peso_total"]), Decimal("0"))
        # El admin sigue viéndolo; cliente y staff no.
        self.assertEqual(len(self.client.get("/api/envios/").data), 2)
        for quien in (self.ana, self.staff):
            self.client.force_authenticate(quien)
            ids = [e["id"] for e in self.client.get("/api/envios/").data]
            self.assertNotIn(self.envio_ana.id, ids)
        # Reactivar.
        self.client.force_authenticate(self.admin)
        self.client.patch(self.url, {"activo": True}, format="json")
        self.assertEqual(
            self.client.get(f"/api/viajes/{self.viaje_ana.id}/").data["cantidad_envios"], 1
        )

    def test_eliminar_borra_envio_y_producto(self):
        producto = self.envio_ana.producto
        r = self.client.delete(self.url)
        self.assertEqual(r.status_code, 204)
        self.assertFalse(Envio.objects.filter(pk=self.envio_ana.pk).exists())
        self.assertFalse(Producto.objects.filter(pk=producto.pk).exists())

    def test_solo_el_admin_modifica_o_borra(self):
        for quien in (self.staff, self.ana):
            self.client.force_authenticate(quien)
            self.assertEqual(
                self.client.patch(self.url, {"activo": False}, format="json").status_code, 403
            )
            self.assertEqual(self.client.delete(self.url).status_code, 403)


class MarcasYEscaneoTest(DatosBase, APITestCase):

    def setUp(self):
        # El staff del fixture tiene el viaje de Ana como EMPACADOR.
        self.sku = self.envio_ana.sku
        StaffViaje.objects.get_or_create(
            viaje=self.viaje_ana, usuario=self.staff, rol="EMPACADOR"
        )
        self.url = f"/api/envios/{self.envio_ana.id}/marcar/"

    def marcar(self, quien, rol="EMPACADOR", marcado=True, url=None):
        self.client.force_authenticate(quien)
        return self.client.post(
            url or self.url, {"rol": rol, "marcado": marcado}, format="json"
        )

    def test_staff_marca_y_desmarca_a_mano(self):
        r = self.marcar(self.staff)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["marcas"], ["EMPACADOR"])
        self.assertEqual(r.data["estado_entrega"], "EMPACANDO")
        self.assertNotIn("monto_total", r.data)

        r = self.marcar(self.staff, marcado=False)
        self.assertEqual(r.data["marcas"], [])
        self.assertEqual(r.data["estado_entrega"], "PENDIENTE")

    def test_marcar_dos_veces_no_duplica(self):
        self.marcar(self.staff)
        r = self.marcar(self.staff)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(MarcaEnvio.objects.filter(envio=self.envio_ana).count(), 1)

    def test_el_staff_solo_marca_su_rol(self):
        self.assertEqual(self.marcar(self.staff, rol="VIAJERO").status_code, 403)

    def test_el_staff_no_marca_viajes_ajenos(self):
        otra = f"/api/envios/{self.envio_luis.id}/marcar/"
        self.assertEqual(self.marcar(self.staff, url=otra).status_code, 404)

    def test_cliente_no_puede(self):
        self.assertEqual(self.marcar(self.ana).status_code, 403)

    def test_admin_marca_un_paso_y_se_marcan_todos_los_anteriores(self):
        r = self.marcar(self.admin, rol="REPARTIDOR")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(
            set(r.data["marcas"]),
            {"EMPACADOR", "VIAJERO", "DISTRIBUIDOR", "REPARTIDOR"},
        )
        self.assertEqual(r.data["estado_entrega"], "ENTREGADO")

    def test_admin_quita_un_paso_y_se_quitan_los_posteriores(self):
        self.marcar(self.admin, rol="DISTRIBUIDOR")
        r = self.marcar(self.admin, rol="VIAJERO", marcado=False)
        self.assertEqual(r.data["marcas"], ["EMPACADOR"])
        self.assertEqual(r.data["estado_entrega"], "EMPACANDO")
        r = self.marcar(self.admin, rol="EMPACADOR", marcado=False)
        self.assertEqual(r.data["marcas"], [])
        self.assertEqual(r.data["estado_entrega"], "PENDIENTE")

    def test_staff_no_puede_saltarse_un_paso(self):
        StaffViaje.objects.create(
            viaje=self.viaje_ana, usuario=self.staff, rol="VIAJERO"
        )
        r = self.marcar(self.staff, rol="VIAJERO")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Empacador", r.data["detail"])
        self.assertEqual(MarcaEnvio.objects.filter(envio=self.envio_ana).count(), 0)
        # El repartidor del fixture tampoco, sin los pasos previos.
        r = self.marcar(self.staff, rol="REPARTIDOR")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Empacador, Viajero, Distribuidor", r.data["detail"])
        self.assertEqual(self.envio_ana.estado_entrega, "PENDIENTE")

    def test_staff_marca_en_orden(self):
        for rol in ("EMPACADOR", "VIAJERO", "DISTRIBUIDOR", "REPARTIDOR"):
            StaffViaje.objects.get_or_create(
                viaje=self.viaje_ana, usuario=self.staff, rol=rol
            )
        for rol in ("EMPACADOR", "VIAJERO", "DISTRIBUIDOR", "REPARTIDOR"):
            self.assertEqual(self.marcar(self.staff, rol=rol).status_code, 200)
        self.envio_ana.refresh_from_db()
        self.assertEqual(self.envio_ana.estado_entrega, "ENTREGADO")

    def test_staff_no_quita_un_paso_con_posteriores_marcados(self):
        StaffViaje.objects.create(
            viaje=self.viaje_ana, usuario=self.staff, rol="VIAJERO"
        )
        self.marcar(self.staff, rol="EMPACADOR")
        self.marcar(self.staff, rol="VIAJERO")
        r = self.marcar(self.staff, rol="EMPACADOR", marcado=False)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(MarcaEnvio.objects.filter(envio=self.envio_ana).count(), 2)
        # El último sí se puede quitar y el estado vuelve atrás.
        r = self.marcar(self.staff, rol="VIAJERO", marcado=False)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["estado_entrega"], "EMPACANDO")

    def test_escanear_tampoco_salta_pasos(self):
        StaffViaje.objects.create(
            viaje=self.viaje_ana, usuario=self.staff, rol="VIAJERO"
        )
        self.client.force_authenticate(self.staff)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "VIAJERO"},
            format="json",
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("Empacador", r.data["detail"])
        self.assertEqual(MarcaEnvio.objects.count(), 0)
        # El admin escaneando sí marca también los anteriores.
        self.client.force_authenticate(self.admin)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "VIAJERO"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(set(r.data["envio"]["marcas"]), {"EMPACADOR", "VIAJERO"})

    def test_no_se_marca_un_producto_sin_aprobar_o_desactivado(self):
        self.envio_ana.activo = False
        self.envio_ana.save()
        self.assertEqual(self.marcar(self.admin).status_code, 400)

    def test_escanear_marca_el_producto(self):
        self.client.force_authenticate(self.staff)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "EMPACADOR"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.data["ya_marcado"])
        self.assertEqual(r.data["envio"]["marcas"], ["EMPACADOR"])
        self.assertTrue(MarcaEnvio.objects.get(envio=self.envio_ana).escaneado)
        # Escanearlo otra vez no hace nada nuevo.
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "EMPACADOR"},
            format="json",
        )
        self.assertTrue(r.data["ya_marcado"])

    def test_escanear_codigo_de_otro_viaje_o_desconocido(self):
        self.client.force_authenticate(self.staff)
        for codigo in ("NOEXISTE", self.envio_luis.sku):
            r = self.client.post(
                "/api/envios/escanear/",
                {"codigo": codigo, "viaje": self.viaje_ana.id, "rol": "EMPACADOR"},
                format="json",
            )
            self.assertEqual(r.status_code, 404)

    def test_escanear_exige_rol_asignado(self):
        self.client.force_authenticate(self.staff)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "VIAJERO"},
            format="json",
        )
        self.assertEqual(r.status_code, 403)
        self.client.force_authenticate(self.ana)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.sku, "viaje": self.viaje_ana.id, "rol": "EMPACADOR"},
            format="json",
        )
        self.assertEqual(r.status_code, 403)


class PesoAntesDeEnviarTest(DatosBase, APITestCase):

    def setUp(self):
        self.client.force_authenticate(self.admin)
        self.envio_ana.peso = Decimal("0")
        self.envio_ana.save()
        self.url = f"/api/envios/{self.envio_ana.id}/"

    def test_no_se_envia_a_honduras_sin_peso(self):
        r = self.client.patch(self.url, {"estado_entrega": "ENVIADO"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("estado_entrega", r.data)
        # Con peso sí.
        r = self.client.patch(
            self.url, {"estado_entrega": "ENVIADO", "peso": "2"}, format="json"
        )
        self.assertEqual(r.status_code, 200)

    def test_empacar_no_exige_peso(self):
        r = self.client.patch(self.url, {"estado_entrega": "EMPACANDO"}, format="json")
        self.assertEqual(r.status_code, 200)

    def test_precio_fijo_tampoco_exime_del_peso(self):
        r = self.client.patch(
            self.url, {"estado_entrega": "ENTREGADO", "precio_fijo": "40"}, format="json"
        )
        self.assertEqual(r.status_code, 400)

    def test_no_se_pone_peso_cero_si_ya_fue_enviado(self):
        self.client.patch(self.url, {"estado_entrega": "ENVIADO", "peso": "2"}, format="json")
        r = self.client.patch(self.url, {"peso": "0"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("peso", r.data)

    def test_el_check_del_viajero_exige_peso_tambien_al_admin(self):
        for quien in (self.admin,):
            self.client.force_authenticate(quien)
            r = self.client.post(
                f"{self.url}marcar/", {"rol": "VIAJERO", "marcado": True}, format="json"
            )
            self.assertEqual(r.status_code, 400)
            self.assertIn("peso", r.data["detail"].lower())
        self.assertEqual(MarcaEnvio.objects.count(), 0)


class EstadoSincronizaMarcasTest(DatosBase, APITestCase):

    def test_el_selector_de_estado_marca_los_roles(self):
        self.client.force_authenticate(self.admin)
        url = f"/api/envios/{self.envio_ana.id}/"
        casos = {
            "ENTREGADO": {"EMPACADOR", "VIAJERO", "DISTRIBUIDOR", "REPARTIDOR"},
            "ENTREGANDO": {"EMPACADOR", "VIAJERO", "DISTRIBUIDOR"},
            "ENVIADO": {"EMPACADOR", "VIAJERO"},
            "PENDIENTE": set(),
        }
        for estado, esperadas in casos.items():
            r = self.client.patch(url, {"estado_entrega": estado}, format="json")
            self.assertEqual(r.status_code, 200, estado)
            self.assertEqual(set(r.data["marcas"]), esperadas, estado)


class FormatoSkuTest(DatosBase, APITestCase):

    def test_formato_fecha_cliente_numero(self):
        self.assertEqual(
            self.envio_ana.sku, f"20261220-C{self.ana.id:04d}-001"
        )
        self.assertEqual(
            self.envio_luis.sku, f"20261227-C{self.luis.id:04d}-001"
        )

    def test_el_numero_sigue_y_no_se_reutiliza(self):
        def nuevo(nombre):
            p = Producto.objects.create(nombre=nombre, cliente=self.ana)
            return Envio.objects.create(viaje=self.viaje_ana, producto=p, tarifa=self.tarifa, peso=Decimal("1"))

        segundo = nuevo("A")
        tercero = nuevo("B")
        self.assertTrue(segundo.sku.endswith("-002"))
        self.assertTrue(tercero.sku.endswith("-003"))
        segundo.delete()
        cuarto = nuevo("C")
        self.assertTrue(cuarto.sku.endswith("-004"))

    def test_escanear_con_el_nuevo_sku(self):
        StaffViaje.objects.get_or_create(
            viaje=self.viaje_ana, usuario=self.staff, rol="EMPACADOR"
        )
        self.client.force_authenticate(self.staff)
        r = self.client.post(
            "/api/envios/escanear/",
            {"codigo": self.envio_ana.sku, "viaje": self.viaje_ana.id, "rol": "EMPACADOR"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)


class ConexionesTest(DatosBase, APITestCase):

    CLAVE = "Clave-larga-123"

    def setUp(self):
        from delivery import actividad
        actividad._ultima_anotacion.clear()

    def entrar(self, usuario):
        r = self.client.post(
            "/api/token/", {"username": usuario.username, "password": self.CLAVE}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
        return r.data

    def test_el_inicio_de_sesion_queda_registrado_y_se_ve_en_linea(self):
        self.entrar(self.ana)
        self.entrar(self.staff)
        self.client.credentials()
        self.entrar(self.admin)
        r = self.client.get("/api/conexiones/?en_linea=1")
        self.assertEqual(r.status_code, 200)
        self.assertEqual({c["username"] for c in r.data}, {"ana", "staff", "admin"})
        self.assertTrue(all(c["en_linea"] for c in r.data))

        historial = self.client.get("/api/conexiones/").data
        self.assertEqual(len(historial), 3)

    def test_cerrar_sesion_la_cierra_y_la_inactividad_la_apaga(self):
        from datetime import timedelta
        from django.utils import timezone

        tokens = self.entrar(self.ana)
        self.client.credentials()
        self.client.post("/api/token/logout/", {"refresh": tokens["refresh"]}, format="json")
        self.assertIsNotNone(Conexion.objects.get(usuario=self.ana).cerrada_en)

        # Sin actividad en 5 minutos deja de estar en línea.
        self.entrar(self.luis)
        Conexion.objects.filter(usuario=self.luis).update(
            ultimo_acceso=timezone.now() - timedelta(minutes=10)
        )
        self.client.credentials()
        self.entrar(self.admin)
        nombres = {c["username"] for c in self.client.get("/api/conexiones/?en_linea=1").data}
        self.assertEqual(nombres, {"admin"})

    def test_solo_el_admin_ve_las_conexiones(self):
        self.entrar(self.ana)
        self.assertEqual(self.client.get("/api/conexiones/").status_code, 403)

    def test_un_nuevo_inicio_cierra_la_sesion_anterior(self):
        self.entrar(self.ana)
        self.entrar(self.ana)
        self.assertEqual(Conexion.objects.filter(usuario=self.ana).count(), 2)
        self.assertEqual(
            Conexion.objects.filter(usuario=self.ana, cerrada_en__isnull=True).count(), 1
        )


class RegistroCambiosTest(DatosBase, APITestCase):

    CLAVE = "Clave-larga-123"

    def entrar(self, usuario):
        r = self.client.post(
            "/api/token/", {"username": usuario.username, "password": self.CLAVE}, format="json"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")

    def test_registra_quien_cuando_y_que_cambio(self):
        self.entrar(self.admin)
        r = self.client.patch(
            f"/api/envios/{self.envio_ana.id}/", {"peso": "7"}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        fila = self.client.get("/api/cambios/").data[0]
        self.assertEqual(fila["usuario_nombre"], "admin")
        self.assertEqual(fila["accion"], "EDITAR")
        self.assertEqual(fila["entidad"], "Envío")
        self.assertIn("Peso: 5 → 7", fila["detalle"])
        self.assertTrue(fila["momento"])

    def test_registra_creaciones_borrados_y_marcas(self):
        self.entrar(self.admin)
        v = self.client.post("/api/viajes/", {"fecha": "2027-03-01"}, format="json")
        self.client.delete(f"/api/viajes/{v.data['id']}/")
        self.client.post(
            f"/api/envios/{self.envio_ana.id}/marcar/",
            {"rol": "EMPACADOR", "marcado": True},
            format="json",
        )
        acciones = [(f["accion"], f["entidad"]) for f in self.client.get("/api/cambios/").data]
        self.assertIn(("CREAR", "Viaje"), acciones)
        self.assertIn(("ELIMINAR", "Viaje"), acciones)
        self.assertIn(("MARCAR", "Marca"), acciones)

    def test_registra_los_cambios_del_cliente_y_no_guarda_claves(self):
        self.entrar(self.ana)
        self.client.patch("/api/usuario/", {"telefono": "555"}, format="json")
        self.entrar(self.admin)
        self.client.patch(
            f"/api/usuarios/{self.luis.id}/", {"password": "Otra-clave-segura-9"}, format="json"
        )
        filas = self.client.get("/api/cambios/").data
        self.assertTrue(any("Contraseña: cambiada" in f["detalle"] for f in filas))
        self.assertFalse(any("Otra-clave" in f["detalle"] for f in filas))
        self.assertTrue(any(f["usuario_nombre"] == "ana" for f in filas))

    def test_solo_admin_y_sin_usuario_no_se_registra(self):
        RegistroCambio.objects.all().delete()
        Viaje.objects.create(fecha="2027-05-05")  # sin sesión: no se anota
        self.assertEqual(RegistroCambio.objects.count(), 0)
        self.entrar(self.staff)
        self.assertEqual(self.client.get("/api/cambios/").status_code, 403)


class QrImpresoTest(DatosBase, APITestCase):

    def test_admin_marca_impresos_y_se_ignoran_rechazados(self):
        rechazado = self.envio_luis
        rechazado.rechazado = True
        rechazado.save()
        self.client.force_authenticate(self.admin)
        r = self.client.post(
            "/api/envios/marcar-impresos/",
            {"ids": [self.envio_ana.id, rechazado.id]},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.envio_ana.refresh_from_db()
        rechazado.refresh_from_db()
        self.assertTrue(self.envio_ana.qr_impreso)
        self.assertFalse(rechazado.qr_impreso)
        lista = self.client.get("/api/envios/").data
        resultados = lista["results"] if isinstance(lista, dict) else lista
        self.assertTrue(next(e for e in resultados if e["id"] == self.envio_ana.id)["qr_impreso"])

    def test_solo_el_admin_puede(self):
        for u in (self.ana, self.staff):
            self.client.force_authenticate(u)
            r = self.client.post(
                "/api/envios/marcar-impresos/", {"ids": [self.envio_ana.id]}, format="json"
            )
            self.assertEqual(r.status_code, 403)


class MensajesImagenYBorradoTest(DatosBase, APITestCase):

    PIXEL = "data:image/png;base64,iVBORw0KGgo="

    def enviar(self, **extra):
        self.client.force_authenticate(self.admin)
        datos = {"destinatarios": [self.ana.id], **extra}
        return self.client.post("/api/mensajes/", datos, format="json")

    def test_mensaje_con_imagen_sin_texto(self):
        r = self.enviar(imagen=self.PIXEL)
        self.assertEqual(r.status_code, 201)
        self.client.force_authenticate(self.ana)
        lista = self.client.get("/api/mensajes/").data
        lista = lista["results"] if isinstance(lista, dict) else lista
        self.assertEqual(lista[0]["imagen"], self.PIXEL)
        self.assertTrue(lista[0]["tiene_imagen"])

    def test_resumen_no_trae_la_imagen(self):
        self.enviar(texto="Promo", imagen=self.PIXEL)
        self.client.force_authenticate(self.ana)
        lista = self.client.get("/api/mensajes/?resumen=1").data
        lista = lista["results"] if isinstance(lista, dict) else lista
        self.assertNotIn("imagen", lista[0])
        self.assertTrue(lista[0]["tiene_imagen"])

    def test_validaciones(self):
        self.assertEqual(self.enviar().status_code, 400)  # vacío
        self.assertEqual(self.enviar(imagen="http://x/y.png").status_code, 400)
        self.assertEqual(
            self.enviar(imagen="data:image/png;base64," + "A" * 1_600_000).status_code, 400
        )

    def test_borrar(self):
        self.enviar(texto="Hola")
        m = Mensaje.objects.get()
        # Otro cliente no puede borrarlo.
        self.client.force_authenticate(self.luis)
        self.assertEqual(self.client.delete(f"/api/mensajes/{m.id}/").status_code, 404)
        # El destinatario sí.
        self.client.force_authenticate(self.ana)
        self.assertEqual(self.client.delete(f"/api/mensajes/{m.id}/").status_code, 204)
        # El admin borra lo que envió.
        self.enviar(texto="Otro")
        m2 = Mensaje.objects.get()
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.delete(f"/api/mensajes/{m2.id}/").status_code, 204)
        self.assertEqual(Mensaje.objects.count(), 0)

    def test_preferencia_de_ventana_emergente(self):
        self.client.force_authenticate(self.ana)
        self.assertTrue(self.client.get("/api/usuario/").data["avisos_emergentes"])
        r = self.client.patch("/api/usuario/", {"avisos_emergentes": False}, format="json")
        self.assertFalse(r.data["avisos_emergentes"])


class TarifasEditarEliminarTest(DatosBase, APITestCase):

    def test_admin_edita_y_el_resto_no(self):
        self.client.force_authenticate(self.admin)
        r = self.client.patch(
            f"/api/tarifas/{self.tarifa.id}/",
            {"nombre": "Nueva", "precio_por_libra": "6.50"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.tarifa.refresh_from_db()
        self.assertEqual(self.tarifa.nombre, "Nueva")
        self.client.force_authenticate(self.ana)
        r = self.client.patch(f"/api/tarifas/{self.tarifa.id}/", {"nombre": "X"}, format="json")
        self.assertEqual(r.status_code, 403)

    def test_eliminar_libre_y_en_uso(self):
        libre = Tarifa.objects.create(nombre="Libre", precio_por_libra="3")
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.delete(f"/api/tarifas/{libre.id}/").status_code, 204)
        # La de los productos existentes no se puede borrar.
        r = self.client.delete(f"/api/tarifas/{self.envio_ana.tarifa_id}/")
        self.assertEqual(r.status_code, 409)
        self.assertIn("Desactívala", r.data["detail"])


class EditarProductoTest(DatosBase, APITestCase):

    def test_admin_edita_datos_del_producto(self):
        self.client.force_authenticate(self.admin)
        pid = self.envio_ana.producto_id
        r = self.client.patch(
            f"/api/productos/{pid}/",
            {"nombre": "Zapatos nuevos", "rubro": "CALZADO", "cantidad_items": 3, "descripcion": "Talla 9"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        p = Producto.objects.get(pk=pid)
        self.assertEqual((p.nombre, p.cantidad_items, p.descripcion), ("Zapatos nuevos", 3, "Talla 9"))

    def test_validaciones_y_permisos(self):
        pid = self.envio_ana.producto_id
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.patch(f"/api/productos/{pid}/", {"nombre": "  "}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"/api/productos/{pid}/", {"cantidad_items": 0}, format="json").status_code, 400)
        self.client.force_authenticate(self.ana)
        self.assertEqual(self.client.patch(f"/api/productos/{pid}/", {"nombre": "X"}, format="json").status_code, 403)

    def test_cambiar_a_regular_limpia_el_precio_fijo_y_recalcula(self):
        p = self.envio_ana.producto
        p.rubro = "ELECTRONICO"
        p.categoria = "ELECTRONICO"
        p.save()
        e = self.envio_ana
        e.precio_fijo = Decimal("50")
        e.peso = Decimal("2")
        e.save()
        from delivery.services import recalcular_envio
        recalcular_envio(e)
        self.client.force_authenticate(self.admin)
        r = self.client.patch(f"/api/productos/{p.id}/", {"rubro": "ROPA"}, format="json")
        self.assertEqual(r.status_code, 200)
        e.refresh_from_db()
        self.assertEqual(e.precio_fijo, Decimal("0.00"))
        self.assertEqual(
            e.monto_total,
            e.peso * e.tarifa.precio_por_libra + e.costo_compra + e.fee_tarjeta + e.fee_cuenta_premium + e.extra_fee,
        )
