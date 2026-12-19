"""Three-way pluggable ImageGenProvider abstraction + CC0 High-Craft Archival Woodcut fallback for #22.

Provider priority chain:
1. `gflow`               — Local Google Flow Imagen CLI (`GFLOW_ENABLED=1` + `~/.local/bin/gflow`)
2. `image_api_base`      — OpenAI-compatible / Gemini Flash Image gateway (`IMAGE_API_BASE` + `IMAGE_API_KEY`)
3. `custom_img_endpoint` — Pluggable local ComfyUI / Jiang'an LoRA HTTP endpoint (`CUSTOM_IMG_ENDPOINT`)
4. `cc0_archival`        — Always-ready offline museum woodcut + Met Open Access CC0 texture synthesis
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
from io import BytesIO
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageEnhance, ImageOps

from .pattern_studio import PRESET_THEMES, render_heritage_pattern

BASE_DIR = Path(__file__).resolve().parent.parent
CC0_DIR = BASE_DIR / "web" / "assets" / "cc0"


def _load_cc0_manifest() -> list[dict[str, Any]]:
    manifest_file = CC0_DIR / "manifest.json"
    if manifest_file.exists():
        try:
            data = json.loads(manifest_file.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


class GFlowImageProvider:
    provider_id = "gflow"
    label = "gflow (Google Flow Imagen)"

    def is_configured(self) -> bool:
        if os.environ.get("SAIG_OFFLINE_EVAL") == "1":
            return False
        if os.environ.get("GFLOW_ENABLED", "").strip() not in ("1", "true", "yes"):
            return False
        bin_path = os.environ.get("GFLOW_BIN") or shutil.which("gflow") or str(Path.home() / ".local/bin/gflow")
        return Path(bin_path).is_file()

    def generate(self, prompt: str, *, index: int = 0, topic: str = "") -> tuple[Image.Image, dict[str, str]]:
        bin_path = os.environ.get("GFLOW_BIN") or shutil.which("gflow") or str(Path.home() / ".local/bin/gflow")
        model = (os.environ.get("GFLOW_IMAGE_MODEL") or "nano3").strip()
        with tempfile.TemporaryDirectory(prefix="saig22_gflow_") as tmpdir:
            out_file = Path(tmpdir) / f"gen_{index}.png"
            cmd = [bin_path, "image", "generate", "--model", model, "--output", str(out_file), prompt]
            proc = subprocess.run(cmd, cwd=tmpdir, capture_output=True, text=True, timeout=50)
            if proc.returncode != 0 or not out_file.is_file():
                raise RuntimeError(f"gflow failed (rc={proc.returncode}): {proc.stderr[:120]}")
            img = Image.open(out_file).convert("RGB")
            return img, {
                "provider_id": self.provider_id,
                "provider_label": f"gflow ({model})",
                "source_materials": f"gflow {model} AI 实时原创生成（主题：{topic}，零第三方版权素材）",
                "license_name": "AI原创生成 / 自有授权",
            }


class OpenAICompatImageProvider:
    provider_id = "image_api_base"

    @property
    def label(self) -> str:
        model = (os.environ.get("IMAGE_MODEL") or "gemini-3.1-flash-image").strip()
        return f"IMAGE_API_BASE ({model})"

    def is_configured(self) -> bool:
        if os.environ.get("SAIG_OFFLINE_EVAL") == "1":
            return False
        base = (os.environ.get("IMAGE_API_BASE") or "").strip()
        key = (os.environ.get("IMAGE_API_KEY") or "").strip()
        return bool(base and key)

    @staticmethod
    def _extract_from_chat(body: dict[str, Any]) -> bytes:
        msg = (body.get("choices") or [{}])[0].get("message") or {}
        content = msg.get("content")
        text = ""
        if isinstance(content, str):
            text = content
        elif isinstance(content, list):
            parts: list[str] = []
            for p in content:
                if isinstance(p, dict):
                    if p.get("type") == "image_url" and isinstance(p.get("image_url"), dict):
                        parts.append(str(p["image_url"].get("url") or ""))
                    elif p.get("text"):
                        parts.append(str(p["text"]))
            text = "\n".join(parts)
        m_b64 = re.search(r"data:image/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)", text)
        if m_b64:
            return base64.b64decode(re.sub(r"\s+", "", m_b64.group(1)))
        m_url = re.search(r"https?://[^\s)\"'>]+\.(?:png|jpg|jpeg|webp)(?:\?[^\s)\"'>]*)?", text, re.I)
        if m_url:
            dl_req = urllib.request.Request(
                m_url.group(0),
                headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"},
            )
            with urllib.request.urlopen(dl_req, timeout=45) as img_resp:
                return img_resp.read()
        raise ValueError("empty_chat_image_response")

    def generate(self, prompt: str, *, index: int = 0, topic: str = "") -> tuple[Image.Image, dict[str, str]]:
        base = (os.environ.get("IMAGE_API_BASE") or "").strip().rstrip("/")
        key = (os.environ.get("IMAGE_API_KEY") or "").strip()
        model = (os.environ.get("IMAGE_MODEL") or "gemini-3.1-flash-image").strip()
        use_chat = model.lower().startswith("gemini-") or "flash-image" in model.lower()
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        }
        last_err: Exception | None = None
        for attempt in range(2):
            try:
                if use_chat:
                    payload = json.dumps({
                        "model": model,
                        "messages": [
                            {
                                "role": "user",
                                "content": f"Generate a single square 1:1 high-craft cultural merchandise artwork with zero text or watermarks: {prompt}",
                            }
                        ],
                    }).encode("utf-8")
                    req = urllib.request.Request(f"{base}/v1/chat/completions", data=payload, headers=headers, method="POST")
                    with urllib.request.urlopen(req, timeout=65) as resp:
                        d = json.loads(resp.read().decode("utf-8"))
                    raw_bytes = self._extract_from_chat(d)
                else:
                    payload = json.dumps({
                        "model": model,
                        "prompt": prompt,
                        "size": "1024x1024",
                        "n": 1,
                    }).encode("utf-8")
                    req = urllib.request.Request(f"{base}/v1/images/generations", data=payload, headers=headers, method="POST")
                    with urllib.request.urlopen(req, timeout=60) as resp:
                        d = json.loads(resp.read().decode("utf-8"))
                    item = (d.get("data") or [{}])[0]
                    if item.get("b64_json"):
                        raw_bytes = base64.b64decode(item["b64_json"])
                    elif item.get("url"):
                        dl_req = urllib.request.Request(
                            item["url"],
                            headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"},
                        )
                        with urllib.request.urlopen(dl_req, timeout=40) as img_resp:
                            raw_bytes = img_resp.read()
                    else:
                        raise ValueError("empty_image_response")
                img = Image.open(BytesIO(raw_bytes)).convert("RGB")
                return img, {
                    "provider_id": self.provider_id,
                    "provider_label": f"IMAGE_API_BASE ({model})",
                    "source_materials": f"IMAGE_API_BASE ({model}) 实时原创生图（主题：{topic}，零侵权素材）",
                    "license_name": "AI原创生成 / 自有授权",
                }
            except Exception as exc:
                last_err = exc
                if attempt == 0:
                    time.sleep(0.9)
        raise RuntimeError(f"IMAGE_API_BASE failed: {last_err!r}")


class CustomEndpointImageProvider:
    provider_id = "custom_img_endpoint"

    @property
    def label(self) -> str:
        ep = (os.environ.get("CUSTOM_IMG_ENDPOINT") or "").strip()
        host = ep.split("//")[-1].split("/")[0] if ep else "未配置"
        return f"CUSTOM_IMG_ENDPOINT ({host})"

    def is_configured(self) -> bool:
        if os.environ.get("SAIG_OFFLINE_EVAL") == "1":
            return False
        return bool((os.environ.get("CUSTOM_IMG_ENDPOINT") or "").strip())

    def generate(self, prompt: str, *, index: int = 0, topic: str = "") -> tuple[Image.Image, dict[str, str]]:
        endpoint = (os.environ.get("CUSTOM_IMG_ENDPOINT") or "").strip()
        api_key = (os.environ.get("CUSTOM_IMG_API_KEY") or "").strip()
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; SAIG-Item51-ImageProvider/2.0)",
        }
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        payload = json.dumps({
            "prompt": prompt,
            "topic": topic,
            "width": 1024,
            "height": 1024,
            "seed": (abs(hash(topic)) + index * 97) % 999983,
        }).encode("utf-8")
        req = urllib.request.Request(endpoint, data=payload, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=50) as resp:
            ctype = (resp.headers.get("Content-Type") or "").lower()
            raw = resp.read()
        if ctype.startswith("image/"):
            raw_bytes = raw
        else:
            body = json.loads(raw.decode("utf-8"))
            b64 = body.get("b64_json") or body.get("image_base64") or ((body.get("images") or [None])[0])
            if b64:
                b64_clean = re.sub(r"^data:image/[^;]+;base64,", "", str(b64))
                raw_bytes = base64.b64decode(b64_clean)
            elif body.get("url"):
                with urllib.request.urlopen(str(body["url"]), timeout=35) as dl:
                    raw_bytes = dl.read()
            else:
                raise ValueError("Unsupported CUSTOM_IMG_ENDPOINT response payload")
        img = Image.open(BytesIO(raw_bytes)).convert("RGB")
        return img, {
            "provider_id": self.provider_id,
            "provider_label": self.label,
            "source_materials": f"自定义文创生图端点 ({endpoint}) 生成（主题：{topic}）",
            "license_name": "AI原创生成 / 自有授权",
        }


class CC0ArchivalWoodcutProvider:
    """Offline-deterministic museum printmaker combining江岸 architectural elevations with Met Open Access CC0 textures."""

    provider_id = "cc0_archival"
    label = "CC0 高精版画离线引擎（Met Open Access + 江岸建筑套色）"

    STYLE_PALETTES: list[dict[str, str]] = [
        {"paper": "#F6F0E4", "primary": "#8F2D1B", "secondary": "#C48A47", "ink": "#241D19", "accent": "#4A6058"},
        {"paper": "#F2F5F4", "primary": "#1F5F5B", "secondary": "#C6933B", "ink": "#162423", "accent": "#8F3B2B"},
        {"paper": "#F4F1EA", "primary": "#2A4759", "secondary": "#B45C43", "ink": "#1D242B", "accent": "#6B826D"},
        {"paper": "#F7EFE6", "primary": "#9B3D26", "secondary": "#B8862D", "ink": "#231B18", "accent": "#355856"},
    ]

    def is_configured(self) -> bool:
        return True

    def generate(self, prompt: str, *, index: int = 0, topic: str = "") -> tuple[Image.Image, dict[str, str]]:
        seed_val = abs(hash(f"{topic}::{prompt}::{index}"))
        theme_tpl = dict(PRESET_THEMES[(index + (seed_val % 3)) % len(PRESET_THEMES)])
        p_low = (prompt or "").lower()
        if "cyan_gold" in p_low or "石青" in topic or "金箔" in topic:
            theme_tpl["palette"] = dict(self.STYLE_PALETTES[1])
        elif "watercolor" in p_low or "水彩" in topic:
            theme_tpl["palette"] = dict(self.STYLE_PALETTES[2])
        elif "brocade" in p_low or "织锦" in topic or "朱砂" in topic:
            theme_tpl["palette"] = dict(self.STYLE_PALETTES[3])
        else:
            theme_tpl["palette"] = dict(self.STYLE_PALETTES[(index + seed_val) % len(self.STYLE_PALETTES)])
        if topic:
            suffix = ["红砖套色版画", "石青金箔丝网", "法桐街巷水彩", "江汉织锦纹章"][index % 4]
            theme_tpl["title_zh"] = f"{topic[:10]} · {suffix}"
        base_woodcut = render_heritage_pattern(theme_tpl, width=1600, height=1600)

        cc0_items = _load_cc0_manifest()
        cc0_credit = "自有程序化套色版画（无第三方受限版权素材）"
        if cc0_items:
            picked = cc0_items[(seed_val + index) % len(cc0_items)]
            fname = Path(str(picked.get("file") or "")).name
            tex_path = CC0_DIR / fname
            if tex_path.is_file():
                with Image.open(tex_path) as tex_raw:
                    tex = ImageOps.fit(tex_raw.convert("RGB"), base_woodcut.size, method=Image.Resampling.LANCZOS)
                    tex_soft = ImageEnhance.Contrast(tex).enhance(0.55)
                    tex_bright = ImageEnhance.Brightness(tex_soft).enhance(1.28)
                    multiplied = ImageChops.multiply(base_woodcut, tex_bright)
                    base_woodcut = Image.blend(base_woodcut, multiplied, alpha=0.26)
                cc0_credit = f"{picked.get('title')}（{picked.get('license')} · {picked.get('source_ref')}）+ 江岸建筑原创套色版画"

        return base_woodcut, {
            "provider_id": self.provider_id,
            "provider_label": self.label,
            "source_materials": cc0_credit,
            "license_name": "Public Domain (CC0) + 自有原创",
        }


PROVIDERS = [
    GFlowImageProvider(),
    OpenAICompatImageProvider(),
    CustomEndpointImageProvider(),
    CC0ArchivalWoodcutProvider(),
]

PROVIDER_KEY_SLOTS = {
    "gflow": {"env_keys": ["GFLOW_ENABLED", "GFLOW_BIN"], "key_placeholder": "GFLOW_ENABLED=\"\"（空 Key 占位 · 自动回退预置高清版画）"},
    "image_api_base": {"env_keys": ["IMAGE_API_BASE", "IMAGE_API_KEY"], "key_placeholder": "IMAGE_API_KEY=\"\"（空 Key 占位 · 自动回退预置高清版画）"},
    "custom_img_endpoint": {"env_keys": ["CUSTOM_IMG_ENDPOINT", "CUSTOM_IMG_API_KEY"], "key_placeholder": "CUSTOM_IMG_API_KEY=\"\"（空 Key 占位 · 自动回退预置高清版画）"},
    "cc0_archival": {"env_keys": [], "key_placeholder": "内置免密钥预置高清版画与 CC0 馆藏引擎"},
}


def probe_image_providers() -> dict[str, Any]:
    """Return transparent status of the 3 pluggable live providers + CC0 archival offline fallback."""
    forced = (os.environ.get("IMAGE_PROVIDER") or "").strip().lower()
    chain = []
    active = None
    for p in PROVIDERS:
        cfg = p.is_configured()
        slot = PROVIDER_KEY_SLOTS.get(p.provider_id, {})
        chain.append({
            "id": p.provider_id,
            "label": p.label,
            "configured": cfg,
            "env_keys": slot.get("env_keys", []),
            "key_placeholder": "" if cfg else slot.get("key_placeholder", ""),
        })
        if active is None and cfg and (not forced or forced == p.provider_id):
            active = p
    if active is None:
        active = PROVIDERS[-1]
    return {
        "active_provider": active.provider_id,
        "active_label": active.label,
        "offline_fallback_ready": True,
        "chain": chain,
    }


def generate_with_provider_chain(
    prompt: str,
    *,
    index: int = 0,
    topic: str = "",
    preferred_provider: str | None = None,
) -> tuple[Image.Image, dict[str, str]]:
    """Try configured providers in deterministic order, falling back seamlessly to CC0 archival woodcut."""
    pref = (preferred_provider or os.environ.get("IMAGE_PROVIDER") or "").strip().lower()
    ordered = sorted(
        PROVIDERS,
        key=lambda p: (0 if pref and p.provider_id == pref else 1, PROVIDERS.index(p)),
    )
    errors: list[str] = []
    for provider in ordered:
        if not provider.is_configured():
            continue
        try:
            return provider.generate(prompt, index=index, topic=topic)
        except Exception as exc:
            errors.append(f"{provider.provider_id}: {exc}")
            continue
    # Ultimate safety net
    return CC0ArchivalWoodcutProvider().generate(prompt, index=index, topic=topic)
