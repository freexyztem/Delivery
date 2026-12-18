from django.apps import AppConfig
from django.db.models.signals import post_migrate


class DeliveryConfig(AppConfig):

    default_auto_field = "django.db.models.BigAutoField"

    name = "delivery"

    def ready(self):
        from .bootstrap import crear_administrador_inicial

        post_migrate.connect(crear_administrador_inicial, sender=self)

        from .auditoria import conectar_auditoria

        conectar_auditoria()
