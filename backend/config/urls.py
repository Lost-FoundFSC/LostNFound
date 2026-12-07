"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""

from django.contrib import admin
from django.urls import include, path

from .views import health_check
from .auth_views import csrf_token, sign_in, sign_out, session_status

urlpatterns = [
    path('api/auth/session/', session_status, name='auth-session'),
    path('api/auth/me/', session_status, name='auth-me'),
    path('api/auth/csrf/', csrf_token, name='auth-csrf'),
    path('api/auth/login/', sign_in, name='auth-login'),
    path('api/auth/logout/', sign_out, name='auth-logout'),
    path('admin/', admin.site.urls),
    path('api/health/', health_check, name='health-check'),
    path('api/reports/', include('reports.urls')),
    # Temporary browser login for testing the API until real sign-in exists.
    path('api-auth/', include('rest_framework.urls')),
    path('api/', include('matching.urls')),
]

