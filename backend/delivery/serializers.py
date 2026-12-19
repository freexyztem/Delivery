from decimal import ROUND_HALF_UP, Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.core.exceptions import ValidationError as ErrorDjango
from rest_framework import serializers

from .models import (
    Conexion,
    RegistroCambio,
    MENSAJE_PESO,
    exige_peso,
    GastoViaje,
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
            "avisos_emergentes",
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

    # Además de lo anterior, el personal (staff) no ve estos campos
    # (precios), aunque el cliente sí vea los suyos.
    campos_ocultos_staff = ()

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get("request")

        if not (request and request.user.is_superuser):
            for nombre in self.campos_solo_admin:
                fields.pop(nombre, None)

            if request and request.user.is_staff:
                for nombre in self.campos_ocultos_staff:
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
        "fees_totales",
        "ganancia",
        "tarifa",
    )

    fees_totales = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )

    cantidad_envios = serializers.IntegerField(read_only=True)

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
            "tarifa",
            "creado_en",
            "peso_total",
            "ingresos_totales",
            "gastos_totales",
            "fees_totales",
            "cantidad_envios",
            "ganancia",
        ]

        read_only_fields = [
            "id",
            "creado_en",
            "peso_total",
            "ingresos_totales",
            "gastos_totales",
            "fees_totales",
            "cantidad_envios",
            "ganancia",
        ]

    def validate_tarifa(self, tarifa):
        if tarifa is not None and not tarifa.activa:
            raise serializers.ValidationError("La tarifa está inactiva.")
        return tarifa

    def validate_tipo_cambio_lps(self, valor):
        if valor <= 0:
            raise serializers.ValidationError("El tipo de cambio debe ser mayor que cero.")
        return valor


class GastoViajeSerializer(serializers.ModelSerializer):

    class Meta:
        model = GastoViaje
        fields = ["id", "viaje", "concepto", "monto"]
        read_only_fields = ["id"]

    def validate_monto(self, valor):
        if valor < 0:
            raise serializers.ValidationError("El monto no puede ser negativo.")
        return valor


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


def cobro_segun_rubro(rubro):
    """Los electrónicos llevan precio fijo; el resto se cobra por peso."""
    if rubro == Producto.Rubro.ELECTRONICO:
        return Producto.Categoria.ELECTRONICO
    return Producto.Categoria.REGULAR


class ProductoSerializer(serializers.ModelSerializer):

    class Meta:
        model = Producto

        fields = [
            "id",
            "nombre",
            "cliente",
            "cantidad_items",
            "descripcion",
            "rubro",
            "categoria",
            "creado_en",
        ]

        # "categoria" (forma de cobrar) se deduce de la categoría.
        read_only_fields = [
            "id",
            "categoria",
            "creado_en",
        ]

    def create(self, validated_data):
        validated_data["categoria"] = cobro_segun_rubro(
            validated_data.get("rubro", Producto.Rubro.OTROS)
        )
        return super().create(validated_data)

    def validate_cantidad_items(self, valor):
        if valor < 1:
            raise serializers.ValidationError("La cantidad debe ser al menos 1.")
        return valor

    def validate_nombre(self, valor):
        valor = valor.strip()
        if not valor:
            raise serializers.ValidationError("Escribe el nombre del producto.")
        return valor

    @transaction.atomic
    def update(self, instance, validated_data):

        cobro_anterior = instance.categoria

        if "rubro" in validated_data:
            validated_data["categoria"] = cobro_segun_rubro(validated_data["rubro"])

        instance = super().update(instance, validated_data)

        # Si cambia la forma de cobrar (peso / precio fijo), se
        # recalculan sus envíos; el precio fijo solo vale para electrónicos.
        if instance.categoria != cobro_anterior:
            for envio in instance.envios.all():
                if instance.categoria == Producto.Categoria.REGULAR:
                    envio.precio_fijo = Decimal("0.00")
                    envio.save(update_fields=["precio_fijo", "actualizado_en"])
                recalcular_envio(envio)

        return instance


# ============================================================
# ENVIO
# ============================================================


class EnvioSerializer(CamposSoloAdminMixin, serializers.ModelSerializer):

    campos_solo_admin = ("gastos_empresa", "ganancia")

    campos_ocultos_staff = (
        "tarifa",
        "extra_fee",
        "costo_compra",
        "fee_tarjeta",
        "fee_cuenta_premium",
        "precio_fijo",
        "estado_pago",
        "subtotal",
        "fee_total",
        "monto_total",
        "monto_total_lps",
        "monto_pagado",
    )

    cliente = serializers.IntegerField(
        source="producto.cliente_id",
        read_only=True,
    )

    cliente_nombre = serializers.SerializerMethodField()

    # Roles que ya marcaron el check de este producto.
    marcas = serializers.SerializerMethodField()

    def get_marcas(self, envio):
        return [m.rol for m in envio.marcas.all()]

    def get_cliente_nombre(self, envio):
        cliente = envio.producto.cliente
        return cliente.get_full_name().strip() or cliente.username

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
            "cliente_nombre",
            "marcas",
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
            "activo",
            "rechazado",
            "motivo_rechazo",
            "qr_impreso",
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
            "cliente_nombre",
            "marcas",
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

        # Rechazar deja el producto sin aprobar y en su primera etapa.
        if attrs.get("rechazado"):
            attrs["aprobado"] = False
            attrs["estado_entrega"] = Envio.EstadoEntrega.PENDIENTE
        elif attrs.get("aprobado") and self.instance and self.instance.rechazado:
            # Aprobar un producto rechazado lo vuelve a aceptar.
            attrs["rechazado"] = False
            attrs["motivo_rechazo"] = ""

        if attrs.get("rechazado") is False:
            attrs.setdefault("motivo_rechazo", "")

        # No se envía a Honduras sin peso, aunque el precio sea fijo.
        estado_final = attrs.get(
            "estado_entrega",
            self.instance.estado_entrega if self.instance else Envio.EstadoEntrega.PENDIENTE,
        )
        peso_final = attrs.get("peso", self.instance.peso if self.instance else 0)

        if exige_peso(estado_final) and not peso_final > 0:
            campo = "peso" if "peso" in attrs else "estado_entrega"
            raise serializers.ValidationError({campo: MENSAJE_PESO})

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

        # Para aprobar hay que haberlo pesado o puesto precio.
        se_aprueba_ahora = aprobado and not (self.instance and self.instance.aprobado)
        if se_aprueba_ahora:
            cobrable = (
                (datos.get("peso") or 0)
                or (datos.get("precio_fijo") or 0)
                or (datos.get("costo_compra") or 0)
            )
            if not cobrable:
                raise serializers.ValidationError(
                    {"peso": "Para aprobar indica el peso o el precio."}
                )

            tarifa = attrs.get("tarifa", self.instance.tarifa if self.instance else None)
            categoria = self.instance.producto.categoria if self.instance else None
            if tarifa is None and categoria == "REGULAR":
                raise serializers.ValidationError(
                    {"tarifa": "Elige la tarifa para aprobar el producto."}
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


IMAGEN_MAX_CARACTERES = 1_500_000
IMAGEN_PREFIJOS = (
    "data:image/jpeg;base64,",
    "data:image/png;base64,",
    "data:image/webp;base64,",
    "data:image/gif;base64,",
)


class MensajeSerializer(serializers.ModelSerializer):

    tiene_imagen = serializers.SerializerMethodField()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # En los listados ligeros (conteo, panel) no se envía la imagen.
        if self.context.get("sin_imagen"):
            self.fields.pop("imagen", None)

    def get_tiene_imagen(self, mensaje):
        return bool(mensaje.imagen)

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
            "imagen",
            "tiene_imagen",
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
            "imagen",
            "creado_en",
        ]


class NuevoMensajeSerializer(serializers.Serializer):
    """Un texto para uno o varios destinatarios."""

    destinatarios = serializers.ListField(
        child=serializers.IntegerField(),
        min_length=1,
        max_length=200,
    )

    texto = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")

    imagen = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_texto(self, valor):
        return valor.strip()

    def validate_imagen(self, valor):
        if valor == "":
            return valor
        if not valor.startswith(IMAGEN_PREFIJOS):
            raise serializers.ValidationError("La imagen debe ser JPG, PNG, WebP o GIF.")
        if len(valor) > IMAGEN_MAX_CARACTERES:
            raise serializers.ValidationError("La imagen es demasiado grande.")
        return valor

    def validate(self, datos):
        if not datos["texto"] and not datos["imagen"]:
            raise serializers.ValidationError({"texto": "Escribe un mensaje o añade una imagen."})
        return datos

    def validate_destinatarios(self, ids):
        ids = set(ids)
        usuarios = User.objects.filter(id__in=ids, is_active=True)
        if usuarios.count() != len(ids):
            raise serializers.ValidationError("Algún destinatario no existe.")
        if self.context["request"].user.id in ids:
            raise serializers.ValidationError("No puedes enviarte mensajes a ti mismo.")
        return list(usuarios)


# ============================================================
# ALTA DE USUARIOS (administrador)
# ============================================================


class CrearUsuarioSerializer(serializers.Serializer):

    ROLES = ("cliente", "staff", "admin")

    username = serializers.RegexField(
        r"^[\w.@+-]+$",
        max_length=150,
        error_messages={"invalid": "Solo letras, números y @ . + - _"},
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    rol = serializers.ChoiceField(choices=ROLES)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    telefono = serializers.RegexField(
        r"^[0-9+\-\s()]*$",
        max_length=30,
        required=False,
        allow_blank=True,
        error_messages={"invalid": "Usa solo números, espacios, + - ( )."},
    )

    def validate_username(self, valor):
        if User.objects.filter(username__iexact=valor).exists():
            raise serializers.ValidationError("Ese usuario ya existe.")
        return valor

    def validate(self, attrs):
        usuario = User(
            username=attrs["username"],
            first_name=attrs.get("first_name", ""),
            last_name=attrs.get("last_name", ""),
            email=attrs.get("email", ""),
        )
        try:
            validate_password(attrs["password"], usuario)
        except ErrorDjango as error:
            raise serializers.ValidationError({"password": list(error.messages)})
        return attrs

    def create(self, datos):
        rol = datos.pop("rol")
        password = datos.pop("password")
        return User.objects.create_user(
            password=password,
            is_staff=rol in ("staff", "admin"),
            is_superuser=rol == "admin",
            **datos,
        )


# ============================================================
# SOLICITUD DE PRODUCTO
# ============================================================


class SolicitudProductoSerializer(serializers.Serializer):
    """
    Producto nuevo en un viaje. Lo piden el cliente (para sí mismo) o
    el administrador (para un cliente). El peso y los precios los pone
    el administrador al aprobarlo.
    """

    nombre = serializers.CharField(max_length=200)
    rubro = serializers.ChoiceField(choices=Producto.Rubro.choices)
    cantidad_items = serializers.IntegerField(min_value=1, max_value=99, default=1)
    descripcion = serializers.CharField(max_length=500, required=False, allow_blank=True)
    viaje = serializers.PrimaryKeyRelatedField(
        queryset=Viaje.objects.all(), required=False
    )
    cliente = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(), required=False
    )
    # Solo el administrador la puede elegir; si no, se usa la del viaje.
    tarifa = serializers.PrimaryKeyRelatedField(
        queryset=Tarifa.objects.all(), required=False
    )

    def validate_nombre(self, valor):
        valor = valor.strip()
        if not valor:
            raise serializers.ValidationError("Escribe el nombre del producto.")
        return valor

    def validate(self, attrs):

        usuario = self.context["request"].user

        if usuario.is_superuser:
            cliente = attrs.get("cliente")
            if cliente is None:
                raise serializers.ValidationError({"cliente": "Elige el cliente."})
        else:
            if usuario.is_staff:
                raise serializers.ValidationError(
                    "El personal no puede añadir productos."
                )
            if attrs.get("cliente") not in (None, usuario):
                raise serializers.ValidationError(
                    {"cliente": "Solo puedes añadir productos para ti."}
                )
            cliente = usuario

        if cliente.is_staff or not cliente.is_active:
            raise serializers.ValidationError(
                {"cliente": "El usuario elegido no es un cliente activo."}
            )

        actual = Viaje.objects.order_by("-fecha", "-id").first()
        viaje = attrs.get("viaje") or actual

        if viaje is None:
            raise serializers.ValidationError("Todavía no hay viajes disponibles.")

        # Los clientes solo añaden al viaje actual (el más reciente).
        if not usuario.is_superuser and viaje != actual:
            raise serializers.ValidationError(
                {"viaje": "Solo puedes añadir productos al viaje actual."}
            )

        elegida = attrs.get("tarifa")

        if elegida is not None and not usuario.is_superuser:
            raise serializers.ValidationError(
                {"tarifa": "Solo el administrador puede elegir la tarifa."}
            )

        # Prioridad: la elegida > la del viaje > la última del cliente
        # > la primera tarifa activa.
        candidatas = [elegida, viaje.tarifa, cliente.ultima_tarifa]
        tarifa = next((t for t in candidatas if t is not None and t.activa), None)

        if tarifa is None:
            tarifa = Tarifa.objects.filter(activa=True).order_by("id").first()

        if elegida is not None and not elegida.activa:
            raise serializers.ValidationError(
                {"tarifa": "La tarifa elegida está inactiva."}
            )

        # Sin tarifas configuradas el producto se crea igual; el
        # administrador fija la tarifa al aprobarlo.

        attrs.update(cliente=cliente, viaje=viaje, tarifa=tarifa)

        return attrs

    @transaction.atomic
    def create(self, datos):

        producto = Producto.objects.create(
            nombre=datos["nombre"],
            cliente=datos["cliente"],
            rubro=datos["rubro"],
            categoria=cobro_segun_rubro(datos["rubro"]),
            cantidad_items=datos["cantidad_items"],
            descripcion=datos.get("descripcion", ""),
        )

        # Sin aprobar, sin peso y sin precio: los pone el administrador.
        envio = Envio.objects.create(
            viaje=datos["viaje"],
            producto=producto,
            tarifa=datos["tarifa"],
            peso=Decimal("0.00"),
        )

        recalcular_envio(envio)

        # Se recuerda para sugerirla la próxima vez.
        cliente = datos["cliente"]
        if datos["tarifa"] and cliente.ultima_tarifa_id != datos["tarifa"].id:
            cliente.ultima_tarifa = datos["tarifa"]
            cliente.save(update_fields=["ultima_tarifa"])

        return envio


# ============================================================
# EDITAR USUARIO (ADMIN)
# ============================================================


class EditarUsuarioSerializer(serializers.Serializer):
    """
    Edición de una cuenta por el administrador. Todos los campos son
    opcionales (PATCH).
    """

    username = serializers.RegexField(
        r"^[\w.@+-]+$",
        max_length=150,
        required=False,
        error_messages={"invalid": "Solo letras, números y @ . + - _"},
    )
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    telefono = serializers.RegexField(
        r"^[0-9+\-\s()]*$",
        max_length=30,
        required=False,
        allow_blank=True,
        error_messages={"invalid": "Usa solo números, espacios, + - ( )."},
    )
    rol = serializers.ChoiceField(choices=CrearUsuarioSerializer.ROLES, required=False)
    is_active = serializers.BooleanField(required=False)
    password = serializers.CharField(
        write_only=True, required=False, trim_whitespace=False
    )

    def validate_username(self, valor):
        otros = User.objects.filter(username__iexact=valor).exclude(pk=self.instance.pk)
        if otros.exists():
            raise serializers.ValidationError("Ese usuario ya existe.")
        return valor

    def validate(self, attrs):
        yo = self.context["request"].user
        es_yo = self.instance.pk == yo.pk

        if es_yo and attrs.get("is_active") is False:
            raise serializers.ValidationError(
                {"is_active": "No puedes desactivar tu propia cuenta."}
            )
        if es_yo and attrs.get("rol", "admin") != "admin":
            raise serializers.ValidationError(
                {"rol": "No puedes quitarte el rol de administrador."}
            )

        if "password" in attrs:
            try:
                validate_password(attrs["password"], self.instance)
            except ErrorDjango as error:
                raise serializers.ValidationError({"password": list(error.messages)})

        return attrs

    def update(self, usuario, datos):
        rol = datos.pop("rol", None)
        password = datos.pop("password", None)

        for campo, valor in datos.items():
            setattr(usuario, campo, valor)

        if rol:
            usuario.is_staff = rol in ("staff", "admin")
            usuario.is_superuser = rol == "admin"

        if password:
            usuario.set_password(password)

        usuario.save()
        return usuario



# ============================================================
# CONEXIONES Y REGISTRO DE CAMBIOS
# ============================================================


def es_en_linea(conexion):
    from datetime import timedelta
    from django.utils import timezone
    from .actividad import TIEMPO_EN_LINEA

    return conexion.cerrada_en is None and conexion.ultimo_acceso >= timezone.now() - timedelta(seconds=TIEMPO_EN_LINEA)


class ConexionSerializer(serializers.ModelSerializer):

    usuario_nombre = serializers.SerializerMethodField()
    username = serializers.CharField(source="usuario.username", read_only=True)
    rol = serializers.SerializerMethodField()
    en_linea = serializers.SerializerMethodField()

    class Meta:
        model = Conexion
        fields = [
            "id",
            "usuario",
            "usuario_nombre",
            "username",
            "rol",
            "inicio",
            "ultimo_acceso",
            "cerrada_en",
            "en_linea",
        ]

    def get_usuario_nombre(self, conexion):
        return conexion.usuario.get_full_name().strip() or conexion.usuario.username

    def get_rol(self, conexion):
        usuario = conexion.usuario
        return "admin" if usuario.is_superuser else "staff" if usuario.is_staff else "cliente"

    def get_en_linea(self, conexion):
        return es_en_linea(conexion)


class RegistroCambioSerializer(serializers.ModelSerializer):

    accion_texto = serializers.CharField(source="get_accion_display", read_only=True)

    class Meta:
        model = RegistroCambio
        fields = [
            "id",
            "usuario",
            "usuario_nombre",
            "momento",
            "accion",
            "accion_texto",
            "entidad",
            "objeto",
            "detalle",
        ]
