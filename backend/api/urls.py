from django.urls import path
from . import views

urlpatterns = [
    path('health', views.health_view),
    path('complaints', views.complaints_collection_view),
    path('complaints/upload', views.upload_evidence_view),
    path('complaints/<str:case_id>', views.complaint_detail_view),
    path('media/<str:media_id>', views.serve_media_view),
    path('advocates', views.advocates_collection_view),
    path('advocates/<str:adv_id>', views.advocate_detail_view),
    path('notifications', views.notifications_collection_view),
    path('notifications/mark-all-read', views.notifications_mark_all_read_view),
    path('notifications/clear', views.notifications_clear_view),
    path('notifications/test', views.notifications_test_view),
    path('notifications/<str:notif_id>', views.notification_detail_view),
    path('profile', views.citizen_profile_view),
    path('commission/auth/login', views.commission_login_view),
    path('commission/auth/register', views.commission_register_view),
    path('commission/auth/me', views.commission_me_view),
    path('commission/analytics', views.commission_analytics_view),
    path('agent/chat', views.agent_chat_view),
    path('agent/models', views.agent_models_view),
    path('agent/models/select', views.agent_select_model_view),
    path('agent/triage', views.agent_triage_view),
    path('agent/voice-session', views.agent_voice_session_view),
]
