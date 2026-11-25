from django.http import JsonResponse
from django.urls import include, path


def root_view(_request):
    return JsonResponse({
        'service': 'Advocates Complaints Commission (ACC) — Dejury Unified Django API',
        'status': 'online',
        'docs_hint': '/api/health',
    })


urlpatterns = [
    path('', root_view),
    path('api/', include('api.urls')),
]
