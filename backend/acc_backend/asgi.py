import os
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'acc_backend.settings')

from django.core.asgi import get_asgi_application

application = get_asgi_application()
