# Sendu

Gestión de envíos de paquetes. Frontend en React (Vite) y backend en Django REST Framework.

## Variables de entorno del backend

| Variable | Uso |
|---|---|
| `SECRET_KEY` | Obligatoria en producción. |
| `DEBUG` | `True` solo en desarrollo local. |
| `DATABASE_URL` | Conexión a PostgreSQL. Sin ella se usa SQLite. |
| `DJANGO_SUPERUSER_USERNAME`, `DJANGO_SUPERUSER_EMAIL`, `DJANGO_SUPERUSER_PASSWORD` | Opcionales. Crean el primer administrador al ejecutar `migrate`. Borra la contraseña después. |

## Backend en local

```bash
pip install -r requirements.txt
export DEBUG=True
python backend/manage.py migrate
python backend/manage.py test delivery
python backend/manage.py runserver
```
