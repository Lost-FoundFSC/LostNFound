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
from . import auth_views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health/', health_check, name='health-check'),
    path('api/reports/', include('reports.urls')),
    # Temporary browser login for testing the API until real sign-in exists.
    path('api-auth/', include('rest_framework.urls')),
    path('api/', include('matching.urls')),
   
   # Authentication endpoints
    path('api/auth/csrf/', auth_views.csrf_token),
    path('api/auth/login/', auth_views.login_view),
    path('api/auth/logout/', auth_views.logout_view),
    path('api/auth/me/', auth_views.current_user),
]

