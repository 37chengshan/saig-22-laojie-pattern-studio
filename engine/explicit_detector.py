"""Explicit AIGC visible watermark renderer & multi-region offline OCR detector (#25).

Uses macOS native Apple Vision (VNRecognizeTextRequest, zh-Hans + en-US) with
multi-scale corner + strip scanning for high accuracy on small/low-contrast
corner AI watermarks, with automatic tesseract fallback on non-macOS systems.
"""
from __future__ import annotations

import io
import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

# Explicit AI watermark patterns (Chinese & English mainstream platforms + GB 45438-2025 wording)
EXPLICIT_AI_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?:由\s*)?A\s*[I1l|]\s*(?:生\s*成|合\s*成|作\s*图|绘\s*图|绘\s*制|创\s*作|辅\s*助)", re.I), "中文 AI 生成/合成标识"),
    (re.compile(r"人\s*工\s*智\s*能\s*(?:生\s*成|合\s*成)", re.I), "人工智能生成/合成标识"),
    (re.compile(r"A\s*[I1l|]\s*G\s*C", re.I), "AI 生成标识"),
    (re.compile(r"(?:(?:豆\s*包|即\s*梦|可\s*灵|海\s*螺|智\s*谱|混\s*元)\s*(?:A\s*[I1l|]|生\s*成|绘\s*画)|通\s*义\s*万\s*相|文\s*心\s*一\s*格|即\s*梦\s*A\s*[I1l|]?)", re.I), "AI 平台角标"),
    (re.compile(r"(?:A\s*[I1l|][\s\-]*Generated|Generated\s+(?:by|with)\s+A\s*[I1l|]|Made\s+with\s+A\s*[I1l|]|Created\s+(?:by|with)\s+A\s*[I1l|]|A\s*[I1l|][\s\-]*Synthesized|Synthetic\s+Media|A\s*[I1l|]\s+Artwork)\b", re.I), "English explicit AI mark"),
    (re.compile(r"\b(?:Nano\s*Banana|Midjourney|DALL[\-\s]?E|Stable\s*Diffusion|Imagen\s*[234]?|Recraft\s*A[I1l]|Flux\s*A[I1l])\b", re.I), "AI platform explicit watermark"),
    (re.compile(r"本\s*图\s*(?:由|为)\s*A\s*[I1l|]", re.I), "中文“本图由AI”声明"),
    (re.compile(r"仅\s*供\s*示\s*意.*A\s*[I1l|]|A\s*[I1l|].*示\s*意", re.I), "AI 示意标识"),
]


def load_cjk_pil_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        ("/System/Library/Fonts/STHeiti Medium.ttc", 0),
        ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),
        ("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", 0),
        ("/System/Library/Fonts/STHeiti Light.ttc", 0),
    ]
    for path_str, idx in candidates:
        p = Path(path_str)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size, index=idx)
            except Exception:
                continue
    return ImageFont.load_default()


def add_explicit_mark(
    img: Image.Image,
    label_text: str = "AI生成 · 墨以",
    position: str = "br",
) -> Image.Image:
    """Render GB 45438-2025 compliant visible AI watermark onto a copy of the image."""
    base = img.convert("RGBA")
    w, h = base.size
    short_edge = min(w, h)
    # GB 45438-2025 recommends clearly perceptible size (~3.2%–4.5% of shortest edge, min 18px)
    font_size = max(18, min(56, int(round(short_edge * 0.036))))
    font = load_cjk_pil_font(font_size)

    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    bbox = draw.textbbox((0, 0), label_text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]

    pad_x = max(10, int(font_size * 0.55))
    pad_y = max(6, int(font_size * 0.34))
    box_w = tw + pad_x * 2
    box_h = th + pad_y * 2
    margin = max(14, int(short_edge * 0.025))

    pos_map = {
        "br": (w - box_w - margin, h - box_h - margin),
        "bl": (margin, h - box_h - margin),
        "tr": (w - box_w - margin, margin),
        "tl": (margin, margin),
        "bc": ((w - box_w) // 2, h - box_h - margin),
    }
    x, y = pos_map.get(position, pos_map["br"])
    x = max(6, min(x, w - box_w - 6))
    y = max(6, min(y, h - box_h - 6))

    # Adaptive contrast: sample underlying brightness
    sample_crop = base.crop((x, y, min(w, x + box_w), min(h, y + box_h))).convert("L")
    avg_luma = sum(sample_crop.getdata()) / max(1, sample_crop.width * sample_crop.height)

    radius = max(6, int(box_h * 0.22))
    if avg_luma > 135:
        bg_fill = (255, 252, 247, 215)
        border_col = (143, 45, 27, 155)
        text_col = (42, 26, 22, 245)
    else:
        bg_fill = (22, 20, 19, 195)
        border_col = (242, 232, 220, 145)
        text_col = (250, 246, 240, 248)

    draw.rounded_rectangle([x, y, x + box_w, y + box_h], radius=radius, fill=bg_fill, outline=border_col, width=max(1, font_size // 18))
    draw.text((x + pad_x - bbox[0], y + pad_y - bbox[1]), label_text, font=font, fill=text_col)

    composed = Image.alpha_composite(base, overlay)
    return composed.convert(img.mode if img.mode in ("RGB", "RGBA") else "RGB")


_VISION_AVAILABLE: bool | None = None
_VISION_LOCK = threading.Lock()


def _ocr_with_apple_vision(pil_img: Image.Image) -> list[dict[str, Any]]:
    """Run offline macOS Apple Vision OCR on a PIL image (serialized via lock to prevent PyObjC XPC deadlock)."""
    global _VISION_AVAILABLE
    if _VISION_AVAILABLE is False:
        raise RuntimeError("Apple Vision unavailable in current environment")

    with _VISION_LOCK:
        import Vision  # type: ignore
        from Foundation import NSData  # type: ignore

        buf = io.BytesIO()
        pil_img.convert("RGB").save(buf, format="PNG")
        data = NSData.dataWithBytes_length_(buf.getvalue(), len(buf.getvalue()))

        handler = Vision.VNImageRequestHandler.alloc().initWithData_options_(data, None)
        request = Vision.VNRecognizeTextRequest.alloc().init()
        request.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
        request.setRecognitionLanguages_(["zh-Hans", "en-US"])
        request.setUsesLanguageCorrection_(False)

        ok, err = handler.performRequests_error_([request], None)
        if not ok or err is not None:
            _VISION_AVAILABLE = False
            raise RuntimeError(f"Apple Vision failed: {err}")

        _VISION_AVAILABLE = True
        results = []
        for obs in request.results() or []:
            cands = obs.topCandidates_(1)
            if not cands:
                continue
            top = cands[0]
            text = str(top.string()).strip()
            conf = float(top.confidence())
            if text:
                results.append({"text": text, "confidence": round(conf, 3)})
        return results


def _ocr_with_tesseract(pil_img: Image.Image) -> list[dict[str, Any]]:
    if not shutil.which("tesseract"):
        return []

    def _run_one(gray_img: Image.Image) -> list[dict[str, Any]]:
        padded = ImageOps.expand(ImageOps.autocontrast(gray_img, cutoff=1), border=20, fill=255)
        buf = io.BytesIO()
        padded.save(buf, format="PNG")
        proc = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "chi_sim+eng", "--psm", "11"],
            input=buf.getvalue(),
            capture_output=True,
            timeout=15,
        )
        text_out = proc.stdout.decode("utf-8", errors="ignore")
        lines = [ln.strip() for ln in text_out.splitlines() if ln.strip()]
        return [{"text": ln, "confidence": 0.80} for ln in lines]

    gray = pil_img.convert("L")
    avg = sum(gray.getdata()) / max(1, gray.width * gray.height)
    # Try polarity matching background first, then opposite polarity if no AI match found
    first = ImageOps.invert(gray) if avg < 115 else gray
    res1 = _run_one(first)
    if _match_ai_patterns(res1):
        return res1
    second = gray if avg < 115 else ImageOps.invert(gray)
    res2 = _run_one(second)
    return res1 + res2


def _run_ocr(pil_img: Image.Image) -> tuple[str, list[dict[str, Any]]]:
    global _VISION_AVAILABLE
    if _VISION_AVAILABLE is not False:
        try:
            return "apple_vision", _ocr_with_apple_vision(pil_img)
        except Exception:
            _VISION_AVAILABLE = False
    return "tesseract", _ocr_with_tesseract(pil_img)


def _match_ai_patterns(ocr_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    hits = []
    # Check individual lines + joined text (handles split lines like "AI\n生成")
    joined = " ".join(item["text"] for item in ocr_items)
    candidates = [(item["text"], item["confidence"]) for item in ocr_items]
    if joined and len(ocr_items) > 1:
        candidates.append((joined, max(i["confidence"] for i in ocr_items)))

    seen = set()
    for text, conf in candidates:
        for regex, rule_name in EXPLICIT_AI_PATTERNS:
            m = regex.search(text)
            if m:
                key = (m.group(0).lower(), rule_name)
                if key not in seen:
                    seen.add(key)
                    hits.append(
                        {
                            "matched_text": m.group(0),
                            "raw_ocr": text,
                            "rule": rule_name,
                            "confidence": conf,
                        }
                    )
    return hits


def _prep_crop_for_ocr(crop: Image.Image) -> Image.Image:
    w, h = crop.size
    scale = 2 if min(w, h) < 420 else 1
    if scale > 1:
        crop = crop.resize((w * scale, h * scale), Image.Resampling.BICUBIC)
    crop = ImageOps.autocontrast(crop.convert("RGB"), cutoff=1)
    crop = ImageEnhance.Sharpness(crop).enhance(1.5)
    return crop


def _stack_grayscale_sheet(crops: list[Image.Image], invert_mode: bool = False) -> Image.Image:
    """Normalize crops to dark-on-light (or inverted polarity) and stack into one vertical OCR sheet."""
    rows: list[Image.Image] = []
    for c in crops:
        g = ImageOps.autocontrast(c.convert("L"), cutoff=1)
        hist = g.histogram()
        total_px = max(1, g.width * g.height)
        avg = sum(i * cnt for i, cnt in enumerate(hist)) / total_px
        norm = ImageOps.invert(g) if avg < 115 else g
        rows.append(ImageOps.invert(norm) if invert_mode else norm)
    mw = max(r.width for r in rows) + 40
    mh = sum(r.height for r in rows) + 24 * (len(rows) + 1)
    sheet = Image.new("L", (mw, mh), 255)
    y = 20
    for r in rows:
        sheet.paste(r, (20, y))
        y += r.height + 24
    return sheet


def _tesseract_exec(gray_sheet: Image.Image, psm: str = "11") -> list[dict[str, Any]]:
    buf = io.BytesIO()
    gray_sheet.save(buf, format="PNG")
    env = {**os.environ, "OMP_THREAD_LIMIT": "1"}
    proc = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "chi_sim+eng", "--psm", psm],
        input=buf.getvalue(),
        capture_output=True,
        timeout=18,
        env=env,
    )
    text_out = proc.stdout.decode("utf-8", errors="ignore")
    return [{"text": ln.strip(), "confidence": 0.85} for ln in text_out.splitlines() if ln.strip()]


def detect_explicit_mark(path: str | Path) -> dict[str, Any]:
    """Scan 4 zoomed corners + bottom-center strip + full image for visible explicit AI watermarks."""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Image not found: {p}")

    with Image.open(p) as raw:
        orig_w, orig_h = raw.size
        img = raw.convert("RGB")
        if max(img.size) > 1280:
            img.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        w, h = img.size

        cw = max(16, int(w * 0.46))
        ch = max(16, int(h * 0.24))
        corner_crops = [
            _prep_crop_for_ocr(img.crop((w - cw, h - ch, w, h))),
            _prep_crop_for_ocr(img.crop((0, h - ch, cw, h))),
            _prep_crop_for_ocr(img.crop((w - cw, 0, w, ch))),
            _prep_crop_for_ocr(img.crop((0, 0, cw, ch))),
            _prep_crop_for_ocr(img.crop((0, int(h * 0.80), w, h))),
        ]

        # Fast path when tesseract is available (thread-safe across 8 workers with OMP_THREAD_LIMIT=1)
        global _VISION_AVAILABLE
        if _VISION_AVAILABLE is None:
            try:
                import Vision  # type: ignore  # noqa: F401
                _VISION_AVAILABLE = True
            except Exception:
                _VISION_AVAILABLE = False

        if not _VISION_AVAILABLE and shutil.which("tesseract"):
            all_texts: list[str] = []
            sheet_norm = _stack_grayscale_sheet(corner_crops, invert_mode=False)
            # A small mark on pale paper can disappear during contrast clipping.
            # Try a raw grayscale enlargement of all four corners as a last pass.
            def raw_corners():
                x, y = max(1, int(w * .32)), max(1, int(h * .18))
                sheet = Image.new('L', (3*x, 12*y), 255)
                for i, (a, b) in enumerate(((0, 0), (0, h-y), (w-x, 0), (w-x, h-y))):
                    crop = img.crop((a, b, a+x, b+y)).convert('L')
                    sheet.paste(crop.resize((3*x, 3*y), Image.Resampling.BICUBIC), (0, 3*y*i))
                return sheet

            for sheet_img, psm, reg_lbl in [
                (sheet_norm, "11", "corners_sheet_norm"),
                (_stack_grayscale_sheet(corner_crops, invert_mode=True), "11", "corners_sheet_inv"),
                (sheet_norm, "6", "corners_sheet_psm6"),
                (None, "11", "corners_raw_3x"),
            ]:
                items = _tesseract_exec(sheet_img if sheet_img is not None else raw_corners(), psm=psm)
                for it in items:
                    if it["text"] not in all_texts:
                        all_texts.append(it["text"])
                hits = _match_ai_patterns(items)
                if hits:
                    for hit in hits:
                        hit["region"] = reg_lbl
                    return {
                        "has_explicit_mark": True,
                        "confidence": round(max((float(x.get("confidence", 0.92)) for x in hits), default=0.92), 2),
                        "engine": "tesseract",
                        "matched_keywords": [x["matched_text"] for x in hits],
                        "hits": hits,
                        "ocr_texts_sample": all_texts[:12],
                        "image_size": [orig_w, orig_h],
                    }
            return {
                "has_explicit_mark": False,
                "confidence": 0.0,
                "engine": "tesseract",
                "matched_keywords": [],
                "hits": [],
                "ocr_texts_sample": all_texts[:12],
                "image_size": [orig_w, orig_h],
            }

        regions: list[tuple[str, Image.Image]] = [
            ("bottom_right", corner_crops[0]),
            ("bottom_left", corner_crops[1]),
            ("top_right", corner_crops[2]),
            ("top_left", corner_crops[3]),
            ("bottom_strip", corner_crops[4]),
        ]
        full_img = img.copy()
        if max(w, h) > 1800:
            full_img.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        regions.append(("full_image", full_img))

        all_texts = []
        all_hits: list[dict[str, Any]] = []
        engine_used = "apple_vision"

        for region_name, region_img in regions:
            engine_used, items = _run_ocr(region_img)
            for it in items:
                if it["text"] not in all_texts:
                    all_texts.append(it["text"])
            hits = _match_ai_patterns(items)
            if hits:
                for hit in hits:
                    hit["region"] = region_name
                    all_hits.append(hit)
                break

        return {
            "has_explicit_mark": len(all_hits) > 0,
            "confidence": round(max((float(x.get("confidence", 0.95)) for x in all_hits), default=0.0), 2),
            "engine": engine_used,
            "matched_keywords": [x["matched_text"] for x in all_hits],
            "hits": all_hits,
            "ocr_texts_sample": all_texts[:12],
            "image_size": [orig_w, orig_h],
        }
