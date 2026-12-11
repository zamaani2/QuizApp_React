import os
import subprocess
import sys
from pathlib import Path

from django.test import SimpleTestCase


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class DeploymentSettingsValidationTests(SimpleTestCase):
    def run_settings_import(self, python_code="import quiz_system.settings", **overrides):
        environment = os.environ.copy()
        environment.update(
            {
                "DEBUG": "False",
                "DEPLOYMENT_ENV": "local",
                "LAN_HTTP_MODE": "False",
                "SECRET_KEY": "test-only-secret-key",
                "ALLOWED_HOSTS": "quiz.example.test",
                "CSRF_TRUSTED_ORIGINS": "https://quiz.example.test",
                "DATABASE_URL": "",
                "DB_NAME": "quiz_system_db",
                "DB_USER": "postgres",
                "DB_PASSWORD": "test-only-password",
                "DB_HOST": "localhost",
                "DB_PORT": "5432",
                "REDIS_URL": "redis://localhost:6379/1",
                "SITE_URL": "http://quiz.example.test",
                "SESSION_COOKIE_SECURE": "True",
                "CSRF_COOKIE_SECURE": "True",
                "SECURE_PROXY_SSL_HEADER": "",
                "SECURE_SSL_REDIRECT": "False",
                "SECURE_HSTS_SECONDS": "0",
                "EMAIL_USE_TLS": "False",
                "EMAIL_USE_SSL": "False",
                "PYTHON_DOTENV_DISABLED": "true",
                "DJANGO_SETTINGS_MODULE": "quiz_system.settings",
            }
        )
        environment.update(overrides)
        python_path = environment.get("PYTHONPATH", "")
        environment["PYTHONPATH"] = os.pathsep.join(
            value for value in (str(PROJECT_ROOT), python_path) if value
        )
        return subprocess.run(
            [sys.executable, "-c", python_code],
            cwd=PROJECT_ROOT,
            env=environment,
            capture_output=True,
            text=True,
            check=False,
        )

    def test_https_site_rejects_insecure_cookies(self):
        result = self.run_settings_import(
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="False",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("HTTPS SITE_URL requires", result.stderr)

    def test_ssl_redirect_requires_proxy_ssl_header(self):
        result = self.run_settings_import(SECURE_SSL_REDIRECT="True")

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SECURE_SSL_REDIRECT requires SECURE_PROXY_SSL_HEADER", result.stderr)

    def test_email_tls_modes_are_mutually_exclusive(self):
        result = self.run_settings_import(
            EMAIL_USE_TLS="True",
            EMAIL_USE_SSL="True",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("EMAIL_USE_TLS and EMAIL_USE_SSL cannot both be enabled", result.stderr)

    def test_valid_https_proxy_configuration_loads(self):
        result = self.run_settings_import(
            SITE_URL="https://quiz.example.test",
            SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
            SECURE_SSL_REDIRECT="True",
        )

        self.assertEqual(result.returncode, 0, result.stderr)

    def test_production_rejects_debug_mode(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            DEBUG="True",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DEBUG must be False in production", result.stderr)

    def test_production_rejects_wildcard_hosts(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            SECRET_KEY="x" * 64,
            ALLOWED_HOSTS="quiz.example.test,*",
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="True",
            CSRF_COOKIE_SECURE="True",
            SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("explicit public hostnames", result.stderr)

    def test_valid_production_configuration_loads(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            SECRET_KEY="x" * 64,
            ALLOWED_HOSTS="quiz.example.test",
            CSRF_TRUSTED_ORIGINS="https://quiz.example.test",
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="True",
            CSRF_COOKIE_SECURE="True",
            SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
        )

        self.assertEqual(result.returncode, 0, result.stderr)

    def test_production_requires_https_csrf_origins(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            SECRET_KEY="x" * 64,
            ALLOWED_HOSTS="quiz.example.test",
            CSRF_TRUSTED_ORIGINS="http://quiz.example.test",
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="True",
            CSRF_COOKIE_SECURE="True",
            SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("exact HTTPS origins", result.stderr)

    def test_production_requires_expected_proxy_ssl_header(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            SECRET_KEY="x" * 64,
            ALLOWED_HOSTS="quiz.example.test",
            CSRF_TRUSTED_ORIGINS="https://quiz.example.test",
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="True",
            CSRF_COOKIE_SECURE="True",
            SECURE_PROXY_SSL_HEADER="HTTP_X_CUSTOM_SCHEME,https",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("HTTP_X_FORWARDED_PROTO,https", result.stderr)

    def test_production_accepts_allowed_trusted_proxy_headers(self):
        for header in ("HTTP_X_FORWARDED_FOR", "HTTP_CF_CONNECTING_IP"):
            with self.subTest(header=header):
                result = self.run_settings_import(
                    DEPLOYMENT_ENV="production",
                    SECRET_KEY="x" * 64,
                    ALLOWED_HOSTS="quiz.example.test",
                    CSRF_TRUSTED_ORIGINS="https://quiz.example.test",
                    SITE_URL="https://quiz.example.test",
                    SESSION_COOKIE_SECURE="True",
                    CSRF_COOKIE_SECURE="True",
                    SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
                    TRUSTED_PROXY_HEADER=header,
                )

                self.assertEqual(result.returncode, 0, result.stderr)

    def test_production_rejects_arbitrary_trusted_proxy_header(self):
        for header in ("HTTP_X_REAL_IP", "HTTP_TRUE_CLIENT_IP"):
            with self.subTest(header=header):
                result = self.run_settings_import(
                    DEPLOYMENT_ENV="production",
                    SECRET_KEY="x" * 64,
                    ALLOWED_HOSTS="quiz.example.test",
                    CSRF_TRUSTED_ORIGINS="https://quiz.example.test",
                    SITE_URL="https://quiz.example.test",
                    SESSION_COOKIE_SECURE="True",
                    CSRF_COOKIE_SECURE="True",
                    SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
                    TRUSTED_PROXY_HEADER=header,
                )

                self.assertNotEqual(result.returncode, 0)
                self.assertIn(
                    "HTTP_X_FORWARDED_FOR or HTTP_CF_CONNECTING_IP",
                    result.stderr,
                )

    def test_compose_cloudflare_preflight_wiring_keeps_token_optional_outside_profile(self):
        compose_text = (PROJECT_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
        self.assertIn("cloudflared-preflight:", compose_text)
        self.assertIn("condition: service_completed_successfully", compose_text)
        self.assertIn("CLOUDFLARE_TUNNEL_TOKEN is missing or blank", compose_text)
        self.assertIn("CLOUDFLARE_TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN:-}", compose_text)

    def test_pgadmin_is_optional_and_bound_to_localhost(self):
        compose_text = (PROJECT_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
        self.assertIn("pgadmin:", compose_text)
        self.assertIn("      - database-ui", compose_text)
        self.assertIn('"127.0.0.1:${PGADMIN_PORT:-5050}:80"', compose_text)
        self.assertIn("PGADMIN_DEFAULT_PASSWORD: ${PGADMIN_DEFAULT_PASSWORD:-}", compose_text)
        self.assertIn("pgadmin_data:/var/lib/pgadmin", compose_text)

    def test_lan_http_mode_is_opt_in_and_isolates_session_cache(self):
        result = self.run_settings_import(
            python_code=(
                "import quiz_system.settings as settings; "
                "assert settings.LAN_HTTP_MODE; "
                "assert settings.SESSION_ENGINE == "
                "'django.contrib.sessions.backends.cache'; "
                "assert settings.SESSION_CACHE_ALIAS == 'lan_sessions'; "
                "assert settings.SESSION_COOKIE_NAME == 'quiz_lan_sessionid'; "
                "assert settings.CACHES['lan_sessions']['KEY_PREFIX'] == "
                "'quizapp-lan-sessions'"
            ),
            LAN_HTTP_MODE="True",
        )

        self.assertEqual(result.returncode, 0, result.stderr)

    def test_lan_http_mode_is_rejected_in_production(self):
        result = self.run_settings_import(
            DEPLOYMENT_ENV="production",
            SECRET_KEY="x" * 64,
            ALLOWED_HOSTS="quiz.example.test",
            CSRF_TRUSTED_ORIGINS="https://quiz.example.test",
            SITE_URL="https://quiz.example.test",
            SESSION_COOKIE_SECURE="True",
            CSRF_COOKIE_SECURE="True",
            SECURE_PROXY_SSL_HEADER="HTTP_X_FORWARDED_PROTO,https",
            LAN_HTTP_MODE="True",
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("LAN_HTTP_MODE cannot be enabled in production", result.stderr)

    def test_lan_http_service_is_optional_and_binds_to_a_specific_address(self):
        compose_text = (PROJECT_ROOT / "docker-compose.yml").read_text(encoding="utf-8")

        self.assertIn("web-lan:", compose_text)
        self.assertIn("      - lan-http", compose_text)
        self.assertIn(
            '"${LAN_HTTP_BIND_ADDRESS:-127.0.0.1}:${LAN_HTTP_PORT:-8001}:${PORT:-8000}"',
            compose_text,
        )
        self.assertIn(
            'ALLOWED_HOSTS: "${ALLOWED_HOSTS:-localhost,127.0.0.1},'
            '${LAN_HTTP_HOSTNAME:-localhost},${LAN_HTTP_EXTRA_ALLOWED_HOSTS:-}"',
            compose_text,
        )
        self.assertIn(
            'SITE_URL: "http://${LAN_HTTP_HOSTNAME:-localhost}:${LAN_HTTP_PORT:-8001}"',
            compose_text,
        )
        self.assertIn(
            'CSRF_TRUSTED_ORIGINS: "${CSRF_TRUSTED_ORIGINS:-http://localhost:${APP_PORT:-8000}},'
            'http://${LAN_HTTP_HOSTNAME:-localhost}:${LAN_HTTP_PORT:-8001}"',
            compose_text,
        )
        self.assertIn('SESSION_COOKIE_SECURE: "False"', compose_text)
        self.assertIn('CSRF_COOKIE_SECURE: "False"', compose_text)
        self.assertIn('LAN_HTTP_MODE: "True"', compose_text)
