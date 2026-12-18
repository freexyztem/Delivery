import datetime
import uuid
from decimal import Decimal

from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models

# ============================================================
# TARIFAS
# ============================================================


class Tarifa(models.Model):
    nombre = models.CharField(max_length=100, unique=True)

    precio_por_libra = models.DecimalField(
        max_digits=10,
        decimal_places=2,
    )

    activa = models.BooleanField(default=True)

    class Meta:
        verbose_name = "Tarifa"
        verbose_name_plural = "Tarifas"
        ordering = ["nombre"]

    def __str__(self):
        return f"{self.nombre} - ${self.precio_por_libra}/lb"


# ============================================================
# USUARIO
# ============================================================


class User(AbstractUser):

    telefono = models.CharField(
        max_length=30,
        blank=True,
    )

    class Moneda(models.TextChoices):
        USD = "USD", "Dólares"
        HNL = "HNL", "Lempiras"

    # Foto de perfil como imagen pequeña en data URL (la reduce el
    # navegador antes de enviarla). El disco de Render es efímero, así
    # que no se guardan archivos; esto evita depender de otro servicio.
    foto = models.TextField(blank=True)

    # En qué moneda quiere ver los importes.
    moneda = models.CharField(
        max_length=3,
        choices=Moneda.choices,
        default=Moneda.USD,
    )

    # Si quiere ver los mensajes nuevos en una ventana emergente al entrar.
    avisos_emergentes = models.BooleanField(default=True)

    # Última tarifa utilizada por el usuario.
    #
    # NO representa historial.
    # Solo sirve para sugerir una tarifa cuando
    # se agregue nuevamente al cliente a un viaje.
    ultima_tarifa = models.ForeignKey(
        Tarifa,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="usuarios_ultima_tarifa",
    )

    class Meta:
        verbose_name = "Usuario"
        verbose_name_plural = "Usuarios"

    def __str__(self):
        return self.username

    @property
    def iniciales(self):
        """Iniciales del nombre y apellido, o del usuario si faltan."""
        if self.first_name and self.last_name:
            return f"{self.first_name[:1]}{self.last_name[:1]}".upper()
        return self.username[:2].upper()


# ============================================================
# VIAJE
# ============================================================


class Viaje(models.Model):

    nombre = models.CharField(
        max_length=150,
        blank=True,
    )

    fecha = models.DateField()

    tipo_cambio_lps = models.DecimalField(
        "tipo de cambio (Lempiras por dólar)",
        max_digits=8,
        decimal_places=4,
        default=Decimal("27.1000"),
    )

    # Tarifa por defecto de los productos que se añadan a este viaje.
    # Cada envío guarda la suya, que se puede cambiar al crearlo.
    tarifa = models.ForeignKey(
        "Tarifa",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="viajes",
    )

    creado_en = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        verbose_name = "Viaje"
        verbose_name_plural = "Viajes"
        ordering = ["-fecha", "-id"]

    def __str__(self):

        if self.nombre:
            return f"{self.nombre} - {self.fecha}"

        return f"Viaje #{self.id} - {self.fecha}"

    def envios_validos(self):
        """
        Productos que cuentan en los totales: ni rechazados ni
        desactivados.
        """

        return self.envios.filter(activo=True, rechazado=False)

    @property
    def peso_total(self):
        """
        Peso total de todos los envíos del viaje.

        Incluye:
        - productos regulares
        - productos electrónicos

        Aunque los electrónicos se cobran por precio fijo,
        su peso SI cuenta para el peso total del viaje.
        """

        return sum(
            (envio.peso for envio in self.envios_validos()),
            Decimal("0.00"),
        )

    @property
    def ingresos_totales(self):
        """
        Total cobrado a los clientes en este viaje.
        """

        return sum(
            (envio.monto_total for envio in self.envios_validos()),
            Decimal("0.00"),
        )

    @property
    def gastos_totales(self):
        """
        Todo lo que cuesta el viaje:
        - costos de cada envío (compra, fees y gastos de empresa)
        - gastos del propio viaje (pasaje, propina, etc.)
        """

        de_envios = sum(
            (envio.costos for envio in self.envios_validos()),
            Decimal("0.00"),
        )

        del_viaje = sum(
            (gasto.monto for gasto in self.gastos.all()),
            Decimal("0.00"),
        )

        return de_envios + del_viaje

    @property
    def fees_totales(self):
        """
        Suma de los fees cobrados en los envíos del viaje.
        """

        return sum(
            (envio.fee_total for envio in self.envios_validos()),
            Decimal("0.00"),
        )

    @property
    def cantidad_envios(self):
        return self.envios_validos().count()

    @property
    def ganancia(self):
        """
        Ganancia = ingresos - gastos.
        """

        return self.ingresos_totales - self.gastos_totales


# ============================================================
# GASTOS DEL VIAJE
# ============================================================


class GastoViaje(models.Model):
    """
    Gastos que no pertenecen a un cliente: pasaje, propina, etc.
    """

    viaje = models.ForeignKey(
        Viaje,
        on_delete=models.CASCADE,
        related_name="gastos",
    )

    concepto = models.CharField(max_length=150)

    monto = models.DecimalField(
        max_digits=10,
        decimal_places=2,
    )

    class Meta:
        verbose_name = "Gasto del viaje"
        verbose_name_plural = "Gastos del viaje"

    def __str__(self):
        return f"{self.concepto} - ${self.monto}"

    def clean(self):
        if self.monto is not None and self.monto < Decimal("0.00"):
            raise ValidationError({"monto": "El monto no puede ser negativo."})


# ============================================================
# STAFF DEL VIAJE
# ============================================================


class StaffViaje(models.Model):

    class Rol(models.TextChoices):
        EMPACADOR = "EMPACADOR", "Empacador"
        VIAJERO = "VIAJERO", "Viajero"
        DISTRIBUIDOR = "DISTRIBUIDOR", "Distribuidor"
        REPARTIDOR = "REPARTIDOR", "Repartidor"

    viaje = models.ForeignKey(
        Viaje,
        on_delete=models.PROTECT,
        related_name="staff",
    )

    usuario = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="staff_viajes",
    )

    rol = models.CharField(
        max_length=20,
        choices=Rol.choices,
    )

    class Meta:
        verbose_name = "Staff del Viaje"
        verbose_name_plural = "Staff del Viaje"

        constraints = [
            models.UniqueConstraint(
                fields=["viaje", "usuario", "rol"],
                name="unique_usuario_rol_viaje",
            )
        ]

    def __str__(self):
        return f"{self.usuario} - {self.rol} - {self.viaje}"


# ============================================================
# PRODUCTO
# ============================================================


class Producto(models.Model):

    class Categoria(models.TextChoices):
        REGULAR = "REGULAR", "Regular"
        ELECTRONICO = "ELECTRONICO", "Electrónico"

    # Categoría que ve el usuario (con su icono). No confundir con
    # "categoria", que es la forma de cobrar: electrónico (precio fijo)
    # o regular (por peso). Máximo 10 categorías.
    class Rubro(models.TextChoices):
        CALZADO = "CALZADO", "Calzado"
        ROPA = "ROPA", "Ropa"
        ELECTRONICO = "ELECTRONICO", "Electrónico"
        ACCESORIOS = "ACCESORIOS", "Accesorios"
        BELLEZA = "BELLEZA", "Belleza"
        JUGUETES = "JUGUETES", "Juguetes"
        HOGAR = "HOGAR", "Hogar"
        LIBROS = "LIBROS", "Libros"
        DEPORTES = "DEPORTES", "Deportes"
        OTROS = "OTROS", "Otros"

    nombre = models.CharField(
        max_length=200,
    )

    rubro = models.CharField(
        "categoría",
        max_length=20,
        choices=Rubro.choices,
        default=Rubro.OTROS,
    )

    # El cliente ahora es directamente un User.
    #
    # Ya no existe el modelo Cliente.
    cliente = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="productos",
    )

    cantidad_items = models.PositiveIntegerField(
        "cantidad de artículos",
        default=1,
    )

    descripcion = models.TextField(
        blank=True,
    )

    categoria = models.CharField(
        max_length=20,
        choices=Categoria.choices,
        default=Categoria.REGULAR,
    )

    creado_en = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        verbose_name = "Producto"
        verbose_name_plural = "Productos"
        ordering = ["-id"]

    def __str__(self):
        return f"{self.nombre} - {self.cliente}"


# ============================================================
# ENVÍO
# ============================================================


def codigo_cliente(cliente_id):
    """Código corto y estable del cliente (por su número de cuenta)."""

    return f"C{cliente_id:04d}"


def generar_sku(envio):
    """
    SKU = fecha del viaje + código del cliente + número del producto.

    Ejemplo: 20261228-C0002-003 (tercer producto del cliente 2 en el
    viaje del 28/12/2026). El número no se reutiliza si se borra uno.
    """

    fecha = envio.viaje.fecha

    if isinstance(fecha, str):
        fecha = datetime.date.fromisoformat(fecha)

    prefijo = f"{fecha:%Y%m%d}-{codigo_cliente(envio.producto.cliente_id)}"

    numeros = [
        int(sku.rsplit("-", 1)[1])
        for sku in Envio.objects.filter(sku__startswith=f"{prefijo}-").values_list(
            "sku", flat=True
        )
        if sku.rsplit("-", 1)[1].isdigit()
    ]

    return f"{prefijo}-{max(numeros, default=0) + 1:03d}"


class Envio(models.Model):

    # --------------------------------------------------------
    # ESTADO DE ENTREGA
    # --------------------------------------------------------

    class EstadoEntrega(models.TextChoices):
        # El orden de esta lista es el de las etapas del envío.
        PENDIENTE = "PENDIENTE", "Pedido recibido"
        EMPACANDO = "EMPACANDO", "Empacando en USA"
        ENVIADO = "ENVIADO", "Enviando a Honduras"
        RECIBIDO = "RECIBIDO", "Recibido en Honduras"
        ENTREGANDO = "ENTREGANDO", "Entregando"
        ENTREGADO = "ENTREGADO", "Entregado"

    # --------------------------------------------------------
    # ESTADO DE PAGO
    # --------------------------------------------------------

    class EstadoPago(models.TextChoices):
        PAGADO = "PAGADO", "Pagado"
        PARCIAL = "PARCIAL", "Pago parcial"
        PENDIENTE = "PENDIENTE", "Pendiente de pago"
        CREDITO = "CREDITO", "Crédito del cliente"

    # --------------------------------------------------------
    # RELACIONES
    # --------------------------------------------------------

    viaje = models.ForeignKey(
        Viaje,
        on_delete=models.PROTECT,
        related_name="envios",
    )

    producto = models.ForeignKey(
        Producto,
        on_delete=models.PROTECT,
        related_name="envios",
    )

    # Puede faltar si aún no hay tarifas; hay que fijarla antes de aprobar.
    tarifa = models.ForeignKey(
        Tarifa,
        on_delete=models.PROTECT,
        related_name="envios",
        null=True,
        blank=True,
    )

    # --------------------------------------------------------
    # IDENTIFICACIÓN
    # --------------------------------------------------------

    sku = models.CharField(
        max_length=50,
        unique=True,
        editable=False,
    )

    qr_token = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
    )

    # --------------------------------------------------------
    # INFORMACIÓN DEL PRODUCTO EN ESTE VIAJE
    # --------------------------------------------------------

    peso = models.DecimalField(
        max_digits=10,
        decimal_places=2,
    )

    gastos_empresa = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    extra_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # Lo que Sendu pagó al comprar el pedido; se cobra al cliente.
    costo_compra = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # Fee por usar la tarjeta de César.
    fee_tarjeta = models.DecimalField(
        "fee tarjeta (César)",
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # Fee por usar la cuenta premium de Francis.
    fee_cuenta_premium = models.DecimalField(
        "fee cuenta premium (Francis)",
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # --------------------------------------------------------
    # PRECIO FIJO PARA ELECTRÓNICOS
    # --------------------------------------------------------

    precio_fijo = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # --------------------------------------------------------
    # ESTADOS
    # --------------------------------------------------------

    # Un producto que añade el cliente no se envía hasta que el
    # administrador lo aprueba.
    aprobado = models.BooleanField(default=False)

    # Un producto desactivado deja de aparecer a clientes y staff y no
    # cuenta en los totales; el administrador puede reactivarlo.
    activo = models.BooleanField(default=True)

    # Un producto rechazado no se envía; el cliente ve el motivo.
    rechazado = models.BooleanField(default=False)

    motivo_rechazo = models.CharField(max_length=200, blank=True)

    # Se activa cuando el administrador imprime el QR al menos una vez.
    qr_impreso = models.BooleanField(default=False)

    estado_entrega = models.CharField(
        max_length=20,
        choices=EstadoEntrega.choices,
        default=EstadoEntrega.PENDIENTE,
    )

    estado_pago = models.CharField(
        max_length=20,
        choices=EstadoPago.choices,
        default=EstadoPago.PENDIENTE,
    )

    # --------------------------------------------------------
    # INFORMACIÓN ECONÓMICA
    # --------------------------------------------------------

    monto_total = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    monto_pagado = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    # --------------------------------------------------------
    # FECHAS
    # --------------------------------------------------------

    creado_en = models.DateTimeField(
        auto_now_add=True,
    )

    actualizado_en = models.DateTimeField(
        auto_now=True,
    )

    class Meta:
        verbose_name = "Envío"
        verbose_name_plural = "Envíos"

        constraints = [
            models.UniqueConstraint(
                fields=["viaje", "producto"],
                name="unique_producto_por_viaje",
            )
        ]

        ordering = ["-id"]

    def __str__(self):
        return f"{self.sku} - {self.producto.nombre}"

    @property
    def fee_total(self):
        """
        Lo que se cobra aparte del precio del artículo:
        fees de tarjeta y de cuenta premium, más el extra.
        """

        return self.fee_tarjeta + self.fee_cuenta_premium + self.extra_fee

    @property
    def subtotal(self):
        """
        Precio del artículo, sin fees.
        """

        return self.monto_total - self.fee_total

    @property
    def costos(self):
        """
        Lo que le cuesta a Sendu este envío. Se cobra al cliente,
        pero no es ganancia.
        """

        return (
            self.costo_compra
            + self.fee_tarjeta
            + self.fee_cuenta_premium
            + self.gastos_empresa
        )

    @property
    def ganancia(self):
        return self.monto_total - self.costos

    def clean(self):
        """
        Reglas de negocio. Las usan el panel de administración
        y la API, para que ambos rechacen los mismos datos.
        """

        errores = {}

        # Un envío puede ser solo una compra, sin peso.
        if self.peso is not None and self.peso < Decimal("0.00"):
            errores["peso"] = "El peso no puede ser negativo."

        for campo, nombre in (
            ("extra_fee", "El extra fee"),
            ("costo_compra", "El costo de compra"),
            ("fee_tarjeta", "El fee de tarjeta"),
            ("fee_cuenta_premium", "El fee de cuenta premium"),
            ("gastos_empresa", "Los gastos de empresa"),
            ("monto_pagado", "El monto pagado"),
        ):
            valor = getattr(self, campo)

            if valor is not None and valor < Decimal("0.00"):
                errores[campo] = f"{nombre} no puede ser negativo."

        if self.producto_id:
            if not self.producto.cliente.is_active:
                errores["producto"] = "El cliente está inactivo."

            precio_fijo = self.precio_fijo or Decimal("0.00")

            if self.producto.categoria == Producto.Categoria.ELECTRONICO:
                if precio_fijo <= Decimal("0.00"):
                    errores["precio_fijo"] = (
                        "Los productos electrónicos deben tener "
                        "un precio fijo mayor que cero."
                    )

            elif precio_fijo != Decimal("0.00"):
                errores["precio_fijo"] = (
                    "Los productos regulares no utilizan precio fijo."
                )

        if self.tarifa_id and not self.tarifa.activa:
            errores["tarifa"] = "La tarifa seleccionada está inactiva."

        if errores:
            raise ValidationError(errores)

    def save(self, *args, **kwargs):

        if not self.sku:
            self.sku = generar_sku(self)

        super().save(*args, **kwargs)


# ============================================================
# MENSAJES
# ============================================================


class Mensaje(models.Model):
    """Mensaje interno de la aplicación, de un usuario a otro."""

    remitente = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="mensajes_enviados",
    )

    destinatario = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="mensajes_recibidos",
    )

    texto = models.TextField(max_length=1000, blank=True)

    # Imagen opcional (promociones), guardada como data URL igual que la foto.
    imagen = models.TextField(blank=True)

    leido = models.BooleanField(default=False)

    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-creado_en", "-id"]
        verbose_name = "Mensaje"
        verbose_name_plural = "Mensajes"

    def __str__(self):
        return f"{self.remitente} → {self.destinatario}: {self.texto[:30]}"


# ============================================================
# MARCAS (check de cada rol sobre un producto)
# ============================================================

# Estado al que lleva el check de cada rol. El orden de las etapas
# es el de Envio.EstadoEntrega; ENTREGANDO lo fija el administrador
# a mano si se necesita.
ESTADO_POR_ROL = {
    StaffViaje.Rol.EMPACADOR: Envio.EstadoEntrega.EMPACANDO,
    StaffViaje.Rol.VIAJERO: Envio.EstadoEntrega.ENVIADO,
    StaffViaje.Rol.DISTRIBUIDOR: Envio.EstadoEntrega.RECIBIDO,
    StaffViaje.Rol.REPARTIDOR: Envio.EstadoEntrega.ENTREGADO,
}

_ORDEN_ESTADOS = [valor for valor, _ in Envio.EstadoEntrega.choices]


class MarcaEnvio(models.Model):
    """
    Check de un rol sobre un producto (a mano o escaneando su QR).
    """

    envio = models.ForeignKey(
        Envio,
        on_delete=models.CASCADE,
        related_name="marcas",
    )

    rol = models.CharField(
        max_length=20,
        choices=StaffViaje.Rol.choices,
    )

    # Quién la marcó (se conserva el registro si se borra la cuenta).
    usuario = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="marcas",
    )

    escaneado = models.BooleanField(default=False)

    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Marca"
        verbose_name_plural = "Marcas"
        constraints = [
            models.UniqueConstraint(
                fields=["envio", "rol"],
                name="unica_marca_por_envio_y_rol",
            )
        ]

    def __str__(self):
        return f"{self.envio.sku} · {self.rol}"


# Orden en que se cumplen los pasos: nadie puede saltarse uno anterior.
ORDEN_ROLES = [
    StaffViaje.Rol.EMPACADOR,
    StaffViaje.Rol.VIAJERO,
    StaffViaje.Rol.DISTRIBUIDOR,
    StaffViaje.Rol.REPARTIDOR,
]


class PasoFueraDeOrden(Exception):
    """Se intentó marcar o desmarcar saltándose un paso."""


class PesoRequerido(PasoFueraDeOrden):
    """El producto no se puede enviar a Honduras sin peso."""


MENSAJE_PESO = "Pon el peso del producto antes de enviarlo a Honduras (no puede ser 0)."


def exige_peso(estado):
    """Desde 'Enviando a Honduras' en adelante el peso es obligatorio."""

    return _ORDEN_ESTADOS.index(estado) >= _ORDEN_ESTADOS.index(
        Envio.EstadoEntrega.ENVIADO
    )


def _texto_roles(roles):
    return ", ".join(StaffViaje.Rol(r).label for r in roles)


def marcar_envio(envio, rol, usuario, escaneado=False, cascada=False):
    """
    Marca el check del rol. Devuelve False si ya estaba marcado.

    Los pasos van en orden: si falta alguno anterior, el staff recibe
    PasoFueraDeOrden. Con cascada=True (administrador) se marcan también
    los pasos anteriores que faltaran.

    El estado avanza al del rol, pero nunca retrocede.
    """

    if exige_peso(ESTADO_POR_ROL[rol]) and not envio.peso > 0:
        raise PesoRequerido(MENSAJE_PESO)

    marcados = set(envio.marcas.values_list("rol", flat=True))
    previos = ORDEN_ROLES[: ORDEN_ROLES.index(rol)]
    faltan = [r for r in previos if r not in marcados]

    if faltan and not cascada:
        raise PasoFueraDeOrden(
            f"Aún falta el paso anterior: {_texto_roles(faltan)}. "
            "No se puede saltar."
        )

    for r in faltan:
        MarcaEnvio.objects.create(envio=envio, rol=r, usuario=usuario)

    _, creada = MarcaEnvio.objects.get_or_create(
        envio=envio,
        rol=rol,
        defaults={"usuario": usuario, "escaneado": escaneado},
    )

    destino = ESTADO_POR_ROL[rol]

    if _ORDEN_ESTADOS.index(destino) > _ORDEN_ESTADOS.index(envio.estado_entrega):
        envio.estado_entrega = destino
        envio.save(update_fields=["estado_entrega", "actualizado_en"])

    return creada or bool(faltan)


def sincronizar_marcas(envio, usuario):
    """
    Deja los checks de roles acordes al estado elegido a mano por el
    administrador: están marcados los roles cuyo paso ya se alcanzó.
    """

    indice = _ORDEN_ESTADOS.index(envio.estado_entrega)

    deseados = [
        r for r in ORDEN_ROLES if _ORDEN_ESTADOS.index(ESTADO_POR_ROL[r]) <= indice
    ]

    MarcaEnvio.objects.filter(envio=envio).exclude(rol__in=deseados).delete()

    existentes = set(envio.marcas.values_list("rol", flat=True))

    for r in deseados:
        if r not in existentes:
            MarcaEnvio.objects.create(envio=envio, rol=r, usuario=usuario)


def desmarcar_envio(envio, rol, cascada=False):
    """
    Quita el check del rol. Si ya hay pasos posteriores marcados, el
    staff recibe PasoFueraDeOrden; con cascada=True (administrador) se
    quitan también esos pasos posteriores.

    Si el estado actual era el de un check quitado, vuelve al del check
    anterior que quede (o al primero).
    """

    posteriores = ORDEN_ROLES[ORDEN_ROLES.index(rol) + 1:]
    marcados = set(envio.marcas.values_list("rol", flat=True))
    afectados = [r for r in posteriores if r in marcados]

    if afectados and not cascada:
        raise PasoFueraDeOrden(
            f"No se puede quitar: ya se marcó un paso posterior "
            f"({_texto_roles(afectados)})."
        )

    quitados = [rol, *afectados]

    MarcaEnvio.objects.filter(envio=envio, rol__in=quitados).delete()

    estados_quitados = {ESTADO_POR_ROL[r] for r in quitados}

    if envio.estado_entrega not in estados_quitados:
        return

    restantes = [
        ESTADO_POR_ROL[r]
        for r in MarcaEnvio.objects.filter(envio=envio).values_list("rol", flat=True)
    ]

    envio.estado_entrega = (
        max(restantes, key=_ORDEN_ESTADOS.index)
        if restantes
        else Envio.EstadoEntrega.PENDIENTE
    )
    envio.save(update_fields=["estado_entrega", "actualizado_en"])



# ============================================================
# CONEXIONES (quién entra y cuándo)
# ============================================================


class Conexion(models.Model):

    usuario = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="conexiones",
    )

    inicio = models.DateTimeField()

    # Última petición vista (se actualiza como mucho cada minuto).
    ultimo_acceso = models.DateTimeField()

    # Cuando el usuario cerró la sesión (o entró de nuevo).
    cerrada_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-inicio", "-id"]
        verbose_name = "Conexión"
        verbose_name_plural = "Conexiones"

    def __str__(self):
        return f"{self.usuario} · {self.inicio:%Y-%m-%d %H:%M}"


# ============================================================
# REGISTRO DE CAMBIOS (quién cambió qué y cuándo)
# ============================================================


class RegistroCambio(models.Model):

    class Accion(models.TextChoices):
        CREAR = "CREAR", "Creó"
        EDITAR = "EDITAR", "Modificó"
        ELIMINAR = "ELIMINAR", "Eliminó"
        MARCAR = "MARCAR", "Marcó"
        DESMARCAR = "DESMARCAR", "Quitó la marca"

    usuario = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cambios_hechos",
    )

    # Nombre en el momento del cambio (se conserva si se borra la cuenta).
    usuario_nombre = models.CharField(max_length=150)

    momento = models.DateTimeField(auto_now_add=True, db_index=True)

    accion = models.CharField(max_length=10, choices=Accion.choices)

    entidad = models.CharField(max_length=60)

    objeto = models.CharField(max_length=200)

    detalle = models.TextField(blank=True)

    class Meta:
        ordering = ["-momento", "-id"]
        verbose_name = "Registro de cambio"
        verbose_name_plural = "Registro de cambios"

    def __str__(self):
        return f"{self.usuario_nombre} {self.accion} {self.entidad} {self.objeto}"
