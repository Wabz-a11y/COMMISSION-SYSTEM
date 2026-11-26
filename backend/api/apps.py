import os
import sys
from django.apps import AppConfig


class ApiConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'api'

    def ready(self):
        # Avoid double-starting under Django's autoreloader parent process or management commands
        if os.environ.get('RUN_MAIN') == 'false':
            return
        if any(cmd in sys.argv for cmd in ('migrate', 'makemigrations', 'collectstatic', 'check', 'shell')):
            return
        try:
            from services.delivery_queue import start_delivery_retry_worker
            start_delivery_retry_worker(interval_seconds=60)
        except Exception:
            pass
