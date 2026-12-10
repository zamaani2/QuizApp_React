import hashlib
import ipaddress

from django.conf import settings
from django.core.cache import cache


AUTH_RATE_LIMITS = {
    "login": {
        "user": (settings.AUTH_LOGIN_USER_LIMIT, settings.AUTH_WINDOW_SECONDS),
        "ip": (settings.AUTH_LOGIN_IP_LIMIT, settings.AUTH_WINDOW_SECONDS),
    },
    "password_reset": {
        "ip": (20, 60 * 60),
    },
    "password_change": {
        "ip": (5, 15 * 60),
    },
}


def _cache_key(action, dimension, value):
    digest = hashlib.sha256(value.encode("utf-8")).hexdigest()
    return f"auth-rate-limit:{action}:{dimension}:{digest}"


def _login_user_cache_key(request, identifier):
    value = f"{identifier.strip().casefold()}\0{get_client_ip(request)}"
    return _cache_key("login", "user_ip", value)


def _limits_for_action(action):
    if action == "login":
        return {
            "user": (settings.AUTH_LOGIN_USER_LIMIT, settings.AUTH_WINDOW_SECONDS),
            "ip": (settings.AUTH_LOGIN_IP_LIMIT, settings.AUTH_WINDOW_SECONDS),
        }
    return AUTH_RATE_LIMITS[action]


def get_client_ip(request):
    ip_address = request.META.get("REMOTE_ADDR", "").strip()
    trusted_header = getattr(settings, "TRUSTED_PROXY_HEADER", "").strip().upper()
    if trusted_header:
        raw_value = request.META.get(trusted_header, "").strip()
        if trusted_header == "HTTP_CF_CONNECTING_IP":
            # Cloudflare sets CF-Connecting-IP to a single visitor IP; reject comma-separated chains.
            candidate = raw_value
        else:
            candidate = raw_value.split(",", 1)[0].strip()
        try:
            parsed_ip = ipaddress.ip_address(candidate)
        except ValueError:
            pass
        else:
            return str(parsed_ip)
    return ip_address or "unknown"


def is_auth_rate_limited(request, action, identifier):
    limits = _limits_for_action(action)
    client_ip = get_client_ip(request)
    ip_limited = cache.get(_cache_key(action, "ip", client_ip), 0) >= limits["ip"][0]
    if action != "login":
        return ip_limited

    user_limited = (
        cache.get(_login_user_cache_key(request, identifier), 0)
        >= limits["user"][0]
    )
    return user_limited or ip_limited


def record_auth_attempt(request, action, identifier):
    limits = _limits_for_action(action)
    keys = [(_cache_key(action, "ip", get_client_ip(request)), limits["ip"][1])]
    if action == "login":
        keys.append((_login_user_cache_key(request, identifier), limits["user"][1]))

    for key, timeout in keys:
        if not cache.add(key, 1, timeout=timeout):
            try:
                cache.incr(key)
            except ValueError:
                cache.add(key, 1, timeout=timeout)


def clear_auth_attempt(request, action, identifier):
    if action == "login":
        cache.delete(_login_user_cache_key(request, identifier))

QUIZ_PASSWORD_LIMIT = 5
QUIZ_PASSWORD_WINDOW_SECONDS = 600  # 10 minutes


def _quiz_password_cache_key(student_id, quiz_id):
    return _cache_key("quiz_password", "student_quiz", f"{student_id}:{quiz_id}")


def is_quiz_password_rate_limited(student_id, quiz_id):
    """Check if wrong quiz password attempts for (student, quiz) have reached or exceeded the limit."""
    key = _quiz_password_cache_key(student_id, quiz_id)
    return (cache.get(key) or 0) >= QUIZ_PASSWORD_LIMIT


def record_quiz_password_failure(student_id, quiz_id):
    """Record an incorrect quiz password attempt for (student, quiz). Returns the new failure count."""
    key = _quiz_password_cache_key(student_id, quiz_id)
    if not cache.add(key, 1, timeout=QUIZ_PASSWORD_WINDOW_SECONDS):
        try:
            return cache.incr(key)
        except ValueError:
            cache.set(key, 1, timeout=QUIZ_PASSWORD_WINDOW_SECONDS)
            return 1
    return 1


def clear_quiz_password_failures(student_id, quiz_id):
    """Clear failed attempts on successful password verification."""
    key = _quiz_password_cache_key(student_id, quiz_id)
    cache.delete(key)
