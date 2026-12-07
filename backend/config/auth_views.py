import json
import re

from django.contrib.auth import authenticate, login, logout, get_user_model
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from reports.permissions import is_campus_security


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


@require_POST
@csrf_protect
def login_view(request):
    try:
        data = json.loads(request.body)
        login_id = data.get("loginId", "").strip()
        password = data.get("password", "")
        role = data.get("role", "")
    except (ValueError, AttributeError, TypeError):
        return JsonResponse(
            {"error": "Invalid request."}, status=400
        )

    if not login_id or not password:
        return JsonResponse(
            {"error": "Login ID and password are required."},
            status=400
        )

    User = get_user_model()

    if re.fullmatch(r"[^@\s]+@farmingdale\.edu", login_id, re.I):
        users = User.objects.filter(email__iexact=login_id)
    elif re.fullmatch(r"R[0-9]{8}", login_id, re.I) and role == "student":
        users = User.objects.filter(username__iexact=login_id)
    else:
        return JsonResponse(
            {"error": "Enter a valid FSC email or RAM ID."},
            status=400
        )

    if users.count() != 1:
        return JsonResponse(
            {"error": "Invalid login credentials."},
            status=401
        )

    account = users.first()

    user = authenticate(
        request,
        username=account.get_username(),
        password=password
    )

    if user is None:
        return JsonResponse(
            {"error": "Invalid login credentials."},
            status=401
        )

    if not re.fullmatch(
        r"[^@\s]+@farmingdale\.edu", user.email or "", re.I
    ):
        return JsonResponse(
            {"error": "An FSC email is required."},
            status=403
        )

    actual_role = (
        "campus-security"
        if is_campus_security(user)
        else "student"
    )

    if role != actual_role:
        return JsonResponse(
            {"error": "Incorrect account role."},
            status=403
        )

    login(request, user)

    return JsonResponse({
        "message": "Login successful.",
        "username": user.get_username(),
        "email": user.email,
        "role": actual_role
    })


@require_POST
@csrf_protect
def logout_view(request):
    logout(request)
    return JsonResponse({"message": "Logout successful."})


@require_GET
def current_user(request):
    if not request.user.is_authenticated:
        return JsonResponse({"authenticated": False})

    return JsonResponse({
        "authenticated": True,
        "username": request.user.get_username(),
        "email": request.user.email,
        "role": (
            "campus-security"
            if is_campus_security(request.user)
            else "student"
        )
    })