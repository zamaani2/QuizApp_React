"""
URL configuration for quiz_system project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.0/topics/http/urls/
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
import re

from django.contrib import admin
from django.http import Http404
from django.urls import path, include, re_path
from django.conf import settings
from django.views.static import serve as serve_static_file

from quiz_app.media_access import can_access_uploaded_media


def serve_uploaded_media(request, path):
    if (
        settings.MEDIA_STORAGE_BACKEND != "filesystem"
        or not settings.MEDIA_SERVE_FROM_DJANGO
        or not can_access_uploaded_media(request, path)
    ):
        raise Http404
    return serve_static_file(request, path, document_root=settings.MEDIA_ROOT)


media_url_path = settings.MEDIA_URL.lstrip("/")
if not media_url_path.endswith("/"):
    media_url_path += "/"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", include("quiz_app.urls")),
    re_path(
        rf"^{re.escape(media_url_path)}(?P<path>.*)$",
        serve_uploaded_media,
        name="uploaded_media",
    ),
]
