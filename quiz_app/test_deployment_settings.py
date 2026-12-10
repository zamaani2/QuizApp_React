import os
import subprocess
import sys
from pathlib import Path

from django.test import SimpleTestCase


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class DeploymentSettingsValidationTests(SimpleTestCase):
    def run_settings_import(self, **overrides):
        environment = os.environ.copy()
        environment.update(
            {
                "DEBUG": "False",
                "DEPLOYMENT_ENV": "local",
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
            [sys.executable, "-c", "import quiz_system.settings"],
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
