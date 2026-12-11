import json
from functools import lru_cache
from pathlib import Path

from django import template
from django.conf import settings
from django.templatetags.static import static

register = template.Library()


@lru_cache(maxsize=2)
def _read_manifest(path: str, modified_ns: int) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _manifest_entry(entrypoint: str) -> dict | None:
    manifest_path = settings.BASE_DIR / "quiz_app" / "static" / "react" / ".vite" / "manifest.json"
    try:
        modified_ns = manifest_path.stat().st_mtime_ns
    except FileNotFoundError:
        return None

    manifest = _read_manifest(str(manifest_path), modified_ns)
    if not isinstance(manifest, dict):
        raise ValueError(f"Vite manifest at {manifest_path} must contain a JSON object.")
    if entrypoint not in manifest:
        raise KeyError(f"Vite manifest is missing entrypoint {entrypoint!r}.")

    entry = manifest[entrypoint]
    if not isinstance(entry, dict):
        raise ValueError(f"Vite manifest entry {entrypoint!r} must contain an object.")
    return entry


@register.simple_tag
def vite_asset(entrypoint: str) -> str:
    entry = _manifest_entry(entrypoint)
    if entry is None:
        return static(f"react/assets/{Path(entrypoint).stem}.js")

    asset_path = entry.get("file")
    if not isinstance(asset_path, str):
        raise ValueError(f"Vite manifest entry {entrypoint!r} has no file path.")
    return static(f"react/{asset_path}")


@register.simple_tag
def vite_styles(entrypoint: str) -> list[str]:
    entry = _manifest_entry(entrypoint)
    if entry is None:
        return [static(f"react/assets/{Path(entrypoint).stem}.css")]

    styles = entry.get("css", [])
    if not isinstance(styles, list) or not all(isinstance(style, str) for style in styles):
        raise ValueError(f"Vite manifest entry {entrypoint!r} has invalid CSS paths.")
    return [static(f"react/{style}") for style in styles]
