"""
Registro de cambios: quién, cuándo y qué se cambió.

Se guarda a partir de las señales de los modelos, siempre que se sepa
qué usuario hace el cambio (API con sesión o panel de Django).
"""

from decimal import Decimal

from django.db.models.signals import post_delete, post_save, pre_save

from .actividad import usuario_actual


# Campos que no se registran (internos, calculados o demasiado grandes).
IGNORAR = {
    "actualizado_en",
    "creado_en",
    "qr_token",
    "sku",
    "monto_total",
    "last_login",
    "ultima_tarifa",
    "date_joined",
}


def _nombre_de(usuario):
    completo = usuario.get_full_name().strip()
    return f"{completo} ({usuario.username})" if completo else usuario.username


def _texto(valor, campo):
    """Valor de un campo en texto legible."""

    if valor is None or valor == "":
        return "—"

    if campo.choices:
        return str(dict(campo.flatchoices).get(valor, valor))

    if isinstance(valor, bool):
        return "Sí" if valor else "No"

    if isinstance(valor, Decimal):
        texto = format(valor.normalize(), "f")
        return texto if "." not in texto else texto.rstrip("0").rstrip(".")

    if campo.is_relation:
        return str(getattr(valor, "pk", valor))

    return str(valor)


def _valor(instancia, campo):
    if campo.is_relation:
        try:
            return getattr(instancia, campo.name)
        except Exception:
            return getattr(instancia, campo.attname)
    return getattr(instancia, campo.attname)


def _objeto(instancia):
    try:
        return str(instancia)[:200]
    except Exception:
        return f"#{instancia.pk}"


def _guardar(instancia, accion, detalle=""):

    from .models import RegistroCambio

    usuario = usuario_actual()

    if usuario is None:
        return

    RegistroCambio.objects.create(
        usuario=usuario,
        usuario_nombre=_nombre_de(usuario)[:150],
        accion=accion,
        entidad=str(instancia._meta.verbose_name).capitalize()[:60],
        objeto=_objeto(instancia),
        detalle=detalle,
    )


def _diferencias(antes, despues, update_fields):

    cambios = []

    for campo in despues._meta.concrete_fields:

        if campo.primary_key or campo.name in IGNORAR:
            continue

        if update_fields is not None and campo.name not in update_fields \
                and campo.attname not in update_fields:
            continue

        if campo.attname == "password":
            if antes.password != despues.password:
                cambios.append("Contraseña: cambiada")
            continue

        if campo.name == "foto":
            if antes.foto != despues.foto:
                cambios.append("Foto de perfil: cambiada")
            continue

        viejo = getattr(antes, campo.attname)
        nuevo = getattr(despues, campo.attname)

        if viejo == nuevo:
            continue

        etiqueta = str(campo.verbose_name).capitalize()

        cambios.append(
            f"{etiqueta}: {_texto(_valor(antes, campo), campo)}"
            f" → {_texto(_valor(despues, campo), campo)}"
        )

    return cambios


def _antes_de_guardar(sender, instance, raw=False, update_fields=None, **kwargs):

    instance._cambios_auditoria = []

    if raw or instance.pk is None or usuario_actual() is None:
        return

    antes = sender._default_manager.filter(pk=instance.pk).first()

    if antes is not None:
        instance._cambios_auditoria = _diferencias(antes, instance, update_fields)


def _despues_de_guardar(sender, instance, created, raw=False, **kwargs):

    if raw:
        return

    if sender.__name__ == "MarcaEnvio":
        if created:
            _guardar(instance, "MARCAR", f"Marcó el check de {instance.get_rol_display()}")
        return

    if created:
        _guardar(instance, "CREAR")
        return

    cambios = getattr(instance, "_cambios_auditoria", [])

    if cambios:
        _guardar(instance, "EDITAR", "\n".join(cambios))


def _despues_de_borrar(sender, instance, **kwargs):

    if sender.__name__ == "MarcaEnvio":
        _guardar(instance, "DESMARCAR", f"Quitó el check de {instance.get_rol_display()}")
        return

    _guardar(instance, "ELIMINAR")


def conectar_auditoria():

    from .models import (
        Envio,
        GastoViaje,
        MarcaEnvio,
        Producto,
        StaffViaje,
        Tarifa,
        User,
        Viaje,
    )

    for modelo in (Tarifa, User, Viaje, GastoViaje, StaffViaje, Producto, Envio, MarcaEnvio):
        pre_save.connect(_antes_de_guardar, sender=modelo, dispatch_uid=f"aud_pre_{modelo.__name__}")
        post_save.connect(_despues_de_guardar, sender=modelo, dispatch_uid=f"aud_post_{modelo.__name__}")
        post_delete.connect(_despues_de_borrar, sender=modelo, dispatch_uid=f"aud_del_{modelo.__name__}")
