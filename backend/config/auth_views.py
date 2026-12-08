
import json
import re

from django.contrib.auth import authenticate, login, logout, get_user_model
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET, require_POST
from django.views.decorators.cache import never_cache

from reports.permissions import is_campus_security


@never_cache
@require_GET
def csrf_token(request):
    return JsonResponse({
        'csrfToken': get_token(request)
    })


@never_cache
@require_POST
@csrf_protect
def sign_in(request):
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({'error': 'Invalid request.'}, status=400)

    if not isinstance(data, dict):
        return JsonResponse({'error': 'Invalid request.'}, status=400)

    login_id = data.get('loginId', '')
    password = data.get('password', '')
    role = data.get('role', '')
    remember_me = data.get('rememberMe', False)

    if not isinstance(login_id, str) or not isinstance(password, str):
        return JsonResponse({'error': 'Invalid credentials.'}, status=400)

    login_id = login_id.strip()

    if role not in ('student', 'campusSecurity'):
        return JsonResponse({'error': 'Invalid account role.'}, status=400)

    if not login_id or not password:
        return JsonResponse({
            'error': 'Enter your login ID and password.'
        }, status=400)

    User = get_user_model()

    if '@' in login_id:
        login_id = login_id.lower()

        if (
            len(login_id) > 254
            or len(login_id.split('@')[0]) > 64
            or not re.fullmatch(
                r'[a-z0-9_%+-]+(\.[a-z0-9_%+-]+)*@farmingdale\.edu',
                login_id
            )
        ):
            return JsonResponse({
                'error': 'Use a valid @farmingdale.edu email address.'
            }, status=400)

        users = User.objects.filter(email__iexact=login_id)

    elif role == 'student' and re.fullmatch(r'R[0-9]{8}', login_id.upper()):
        users = User.objects.filter(username__iexact=login_id.upper())

    else:
        return JsonResponse({
            'error': 'Invalid login ID for the selected role.'
        }, status=400)

    account = users.first() if users.count() == 1 else None

    user = authenticate(
        request,
        username=account.get_username() if account else '',
        password=password
    )

    if user is None or account is None:
        return JsonResponse({
            'error': 'Invalid login ID or password.'
        }, status=401)

    security_user = is_campus_security(user)

    if security_user and not re.fullmatch(
        r"[^@\s]+@farmingdale\.edu", user.email or "", re.I
    ):
        return JsonResponse({
            'error': 'An FSC email is required.'
        }, status=403)
    if (
        (role == 'campusSecurity' and not security_user)
        or (role == 'student' and security_user)
    ):
        return JsonResponse({
            'error': 'Invalid credentials for the selected role.'
        }, status=403)

    login(request, user)

    if remember_me is True:
        request.session.set_expiry(1209600)
    else:
        request.session.set_expiry(0)

    return JsonResponse({
        'message': 'Successfully signed in.',
        'username': user.get_username(),
        'email': user.email,
        'role': 'campusSecurity' if security_user else 'student',
        'csrfToken': get_token(request)
    })


@never_cache
@require_POST
@csrf_protect
def sign_out(request):
    logout(request)

    return JsonResponse({
        'message': 'Successfully signed out.'
    })

@never_cache
@require_GET
def session_status(request):
    user = request.user

    if not user.is_authenticated:
        return JsonResponse({
            'authenticated': False,
            'role': None
        })

    return JsonResponse({
        'authenticated': True,
        'username': user.get_username(),
        'email': user.email,
        'role': (
            'campusSecurity'
            if is_campus_security(user)
            else 'student'
        ),
        'csrfToken': get_token(request)
    })