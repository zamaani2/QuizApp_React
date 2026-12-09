#!/bin/sh
set -e
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
python manage.py collectstatic --noinput
exec gunicorn quiz_system.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-3}" \
  --timeout 120
