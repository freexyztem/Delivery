"""
Creación del primer administrador sin acceso a una consola.

Se ejecuta después de "migrate". Toma los datos de las variables
DJANGO_SUPERUSER_USERNAME, DJANGO_SUPERUSER_EMAIL y
DJANGO_SUPERUSER_PASSWORD. Si el usuario ya existe, no lo modifica.
"""

import os

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError


def crear_administrador_inicial(sender, using, **kwargs):
    username = os.environ.get("DJANGO_SUPERUSER_USERNAME")
    password = os.environ.get("DJANGO_SUPERUSER_PASSWORD")
    email = os.environ.get("DJANGO_SUPERUSER_EMAIL", "")

    if not username or not password:
        return

    User = get_user_model()
    usuarios = User.objects.db_manager(using)

    if usuarios.filter(username=username).exists():
        return

    try:
        validate_password(password, User(username=username, email=email))
    except ValidationError as error:
        print(f"No se creó el administrador: {' '.join(error.messages)}")
        return

    usuarios.create_superuser(username=username, email=email, password=password)
    print(f"Administrador '{username}' creado.")
