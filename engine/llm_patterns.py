"""Real DeepSeek Flash + Seedream Flash AI Cultural-Creative Pattern Generator for #22.

Given ANY novel topic from the user:
1. Calls DeepSeek Flash to craft 3 distinct, historically respectful Jiang'an cultural-creative artwork concepts
   (titles, design notes, color stories, and tailored English image generation prompts).
2. Calls real AI image generation (IMAGE_API_BASE + IMAGE_API_KEY, byte-plus-seedream-5-flash) in parallel to
   produce 3 genuinely unique artwork masters.
3. Applies #25 explicit watermark + GB 45438-2025 PNG implicit metadata to every artwork and mockup.
4. Feeds high-res >=300 DPI upscaled masters into real prepress.py to produce 9 print-ready bleed PDFs
   (Postcard 148x100mm+3mm, Tote 240x280mm+5mm, Fridge Magnet 70x50mm+3mm) and realistic studio product mockups.
5. Registers all works into the shared provenance registry (#22 / #25).
"""
from __future__ import annotations

import base64
import concurrent.futures
import json
import os
import re
import time
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFilter, ImageOps

from .explicit_detector import add_explicit_mark, load_cjk_pil_font
from .image_providers import generate_with_provider_chain, probe_image_providers
from .metadata_codec import build_gb45438_record, sha256_file, write_implicit_metadata
from .pattern_studio import OUTPUTS_DIR, PRODUCT_SPECS, generate_theme_bundle as fallback_bundle
from .prepress import MaterialSpec, generate_print_pdf, render_pdf_preview_png, verify_print_pdf
from .registry_db import register_work


def _llm_cfg() -> tuple[str, str, str]:
    base = (
        os.environ.get("LLM_BASE_URL")
        or os.environ.get("LLM_API_BASE")
        or "https://amr-link.open-design.ai/v1"
    ).strip().rstrip("/")
    if not base.endswith("/v1"):
        base += "/v1"
    key = (
        os.environ.get("LLM_API_KEY")
        or os.environ.get("OPENDESIGN_API_KEY")
        or ""
    ).strip()
    model = (os.environ.get("LLM_MODEL") or "deepseek-v4.1-flash-eco").strip()
    return base, key, model


def _img_cfg() -> tuple[str, str, str]:
    base = (os.environ.get("IMAGE_API_BASE") or "").strip().rstrip("/")
    key = (os.environ.get("IMAGE_API_KEY") or "").strip()
    model = (os.environ.get("IMAGE_MODEL") or "gemini-3.1-flash-image").strip()
    return base, key, model


def ai_pattern_enabled() -> bool:
    base, lkey, _ = _llm_cfg()
    is_local = "127.0.0.1" in base or "localhost" in base
    ibase, ikey, _ = _img_cfg()
    return bool((lkey or is_local) and ibase and ikey) and os.environ.get("SAIG_OFFLINE_EVAL") != "1"


def _design_three_concepts(topic: str) -> tuple[list[dict[str, Any]], str]:
    """Ask LLM for 3 distinct cultural-creative artwork concepts for the given topic."""
    base, key, model = _llm_cfg()
    sys_prompt = (
        "你是武汉江岸区文创设计总监。用户输入一个文创主题后，请设计 3 套风格截然不同、适合印在明信片/帆布袋/冰箱贴上的高颜值文创图案方案。"
        "必须尊重武汉江岸历史建筑真实风貌，不恶搞、不戏说，不出现第三方受版权保护的IP。"
        "严格返回 JSON 对象：{\"series\":[{\"slug\":\"short_ascii_slug\",\"title_zh\":\"中文系列名(12字内)\","
        "\"subtitle_en\":\"ENGLISH SUBTITLE\",\"style_tag\":\"如：版画套色/水彩手绘/现代插画\","
        "\"heritage_note\":\"35字内尊重原貌与工艺设计说明\","
        "\"prompt\":\"Detailed English visual art prompt for high-craft cultural merchandise artwork depicting this exact topic, museum gift-shop print quality, rich palette, crisp composition, zero text, zero letters, no watermarks\"}]}"
    )
    user_prompt = f"文创主题：{topic}\n要求：给出 3 套视觉风格差异明显、直接可打样印刷的图案方案。"
    payload = json.dumps({
        "model": model,
        "reasoning_effort": "none",
        "temperature": 0.55,
        "max_tokens": 1400,
        "messages": [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }).encode("utf-8")
    last_err: Exception | None = None
    content = ""
    actual_model = model
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                f"{base}/chat/completions",
                data=payload,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {key or 'local'}",
                    "User-Agent": "Mozilla/5.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=55) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                actual_model = str(body.get("model") or model)
                content = (body.get("choices") or [{}])[0].get("message", {}).get("content", "")
            m = re.search(r"\{[\s\S]*\}", content)
            if not m:
                raise ValueError("invalid_concepts_json")
            data = json.loads(m.group(0))
            series = data.get("series") or []
            if len(series) < 3:
                raise ValueError("less_than_3_series")
            return series[:3], actual_model
        except Exception as exc:
            last_err = exc
            if attempt < 2:
                time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"LLM concept generation failed: {last_err!r}")


def _extract_image_bytes_from_chat(body: dict[str, Any]) -> bytes:
    """Extract raw image bytes from OpenAI-compatible chat/completions image response."""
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


def _generate_one_ai_image(prompt: str) -> Image.Image:
    """Call IMAGE_API_BASE (chat image or /v1/images/generations) with automatic SSL/network retry."""
    from io import BytesIO

    base, key, model = _img_cfg()
    use_chat = model.lower().startswith("gemini-") or "flash-image" in model.lower()
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {key}",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    }
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            if use_chat:
                payload = json.dumps({
                    "model": model,
                    "messages": [{"role": "user", "content": f"Generate a single square 1:1 high-craft artwork image with zero text or watermarks: {prompt}"}],
                }).encode("utf-8")
                req = urllib.request.Request(f"{base}/v1/chat/completions", data=payload, headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=85) as resp:
                    d = json.loads(resp.read().decode("utf-8"))
                raw_bytes = _extract_image_bytes_from_chat(d)
                return Image.open(BytesIO(raw_bytes)).convert("RGB")

            payload = json.dumps({
                "model": model,
                "prompt": prompt,
                "size": "1024x1024",
                "n": 1,
            }).encode("utf-8")
            req = urllib.request.Request(
                f"{base}/v1/images/generations",
                data=payload,
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=75) as resp:
                d = json.loads(resp.read().decode("utf-8"))
            item = (d.get("data") or [{}])[0]
            if item.get("url"):
                raw_bytes = b""
                for dl_try in range(3):
                    try:
                        dl_req = urllib.request.Request(
                            item["url"],
                            headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"},
                        )
                        with urllib.request.urlopen(dl_req, timeout=45) as img_resp:
                            raw_bytes = img_resp.read()
                        if len(raw_bytes) > 1000:
                            break
                    except Exception as dl_e:
                        if dl_try == 2:
                            raise dl_e
                        time.sleep(0.8)
            elif item.get("b64_json"):
                raw_bytes = base64.b64decode(item["b64_json"])
            else:
                raise ValueError("empty_image_response")
            return Image.open(BytesIO(raw_bytes)).convert("RGB")
        except Exception as exc:
            last_err = exc
            time.sleep(1.2)
    raise last_err or RuntimeError("ai_image_generation_failed")


def render_editorial_product_mockup(pattern_img: Image.Image, product_key: str, title_zh: str) -> Image.Image:
    """Render a clean, high-craft studio product photograph-style mockup (NOT a bare 3D box) with AI mark."""
    w, h = 1080, 760
    # Warm natural linen studio backdrop with soft radial studio lighting
    import numpy as np
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt(((xx - w * 0.48) / (w * 0.65)) ** 2 + ((yy - h * 0.42) / (h * 0.72)) ** 2)
    vign = np.clip(1.0 - dist * 0.14, 0.84, 1.0)
    rng = np.random.default_rng(abs(hash(title_zh + product_key)) % 9999)
    grain = rng.integers(-3, 4, size=(h, w, 1), dtype=np.int16)
    base_rgb = np.stack([
        np.clip(246 * vign + grain[:, :, 0], 0, 255),
        np.clip(244 * vign + grain[:, :, 0], 0, 255),
        np.clip(239 * vign + grain[:, :, 0], 0, 255),
    ], axis=2).astype(np.uint8)
    canvas = Image.fromarray(base_rgb, mode="RGB").convert("RGBA")

    if product_key == "postcard":
        # Two overlapping museum-shop postcards on natural tabletop
        pw, ph = 650, 440
        px, py = (w - pw) // 2 + 18, (h - ph) // 2 - 14
        # Back subtle kraft envelope card tilted slightly
        back_card = Image.new("RGBA", (pw, ph), (235, 229, 218, 255))
        bd = ImageDraw.Draw(back_card)
        bd.rectangle([0, 0, pw - 1, ph - 1], outline=(210, 202, 190, 255), width=2)
        back_rot = back_card.rotate(4.2, resample=Image.Resampling.BICUBIC, expand=True)
        canvas.alpha_composite(back_rot, (px - 58, py - 18))

        # Soft realistic contact + drop shadow
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([px + 10, py + 16, px + pw + 10, py + ph + 16], radius=4, fill=(22, 28, 26, 56))
        sh = sh.filter(ImageFilter.GaussianBlur(18))
        canvas = Image.alpha_composite(canvas, sh)

        # Crisp white archival paper border + artwork
        border = 16
        card = Image.new("RGBA", (pw, ph), (255, 255, 255, 255))
        art = ImageOps.fit(pattern_img, (pw - border * 2, ph - border * 2), method=Image.Resampling.LANCZOS).convert("RGBA")
        card.paste(art, (border, border))
        ImageDraw.Draw(card).rectangle([0, 0, pw - 1, ph - 1], outline=(224, 220, 214, 255), width=2)
        canvas.alpha_composite(card, (px, py))
        caption = f"{title_zh} · 明信片实拍质感打样（148×100mm · 350g哑粉白卡 · 3mm出血）"

    elif product_key == "tote_bag":
        # High-craft unbleached cotton canvas tote bag flat-lay
        bw, bh = 420, 470
        bx, by = (w - bw) // 2, 204
        # Soft drop shadow
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([bx + 12, by + 18, bx + bw + 12, by + bh + 18], radius=16, fill=(28, 26, 22, 50))
        sh = sh.filter(ImageFilter.GaussianBlur(18))
        canvas = Image.alpha_composite(canvas, sh)

        draw = ImageDraw.Draw(canvas)
        # Woven cotton strap handles
        draw.arc([bx + 92, by - 140, bx + bw - 92, by + 95], 180, 360, fill=(228, 220, 206, 255), width=26)
        draw.arc([bx + 92, by - 140, bx + bw - 92, by + 95], 180, 360, fill=(196, 186, 170, 255), width=2)
        # Bag body with subtle cotton weave & top hem stitching
        draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=14, fill=(247, 242, 233, 255), outline=(206, 198, 185, 255), width=2)
        for sx in range(bx + 14, bx + bw - 14, 10):
            draw.line([(sx, by + 26), (sx + 5, by + 26)], fill=(196, 186, 172, 255), width=2)
        # Printed canvas region (240:280 aspect) blended naturally onto cotton
        aw, ah = 270, 315
        art = ImageOps.fit(pattern_img, (aw, ah), method=Image.Resampling.LANCZOS).convert("RGBA")
        # Slight cotton fabric multiply feel
        canvas.alpha_composite(art, (bx + (bw - aw) // 2, by + 76))
        draw.rectangle([bx + (bw - aw) // 2, by + 76, bx + (bw - aw) // 2 + aw, by + 76 + ah], outline=(218, 210, 198, 160), width=1)
        caption = f"{title_zh} · 帆布袋实拍质感打样（印面 240×280mm · 12安纯棉 · 5mm出血）"

    else:
        # Glossy rounded acrylic fridge magnet with realistic specular highlight & thickness bevel
        mw, mh = 540, 386
        mx, my = (w - mw) // 2, (h - mh) // 2 - 14
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([mx + 14, my + 20, mx + mw + 14, my + mh + 20], radius=34, fill=(20, 24, 24, 68))
        sh = sh.filter(ImageFilter.GaussianBlur(18))
        canvas = Image.alpha_composite(canvas, sh)

        # Dark magnetic rubber edge bevel
        bevel = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(bevel).rounded_rectangle([mx + 5, my + 8, mx + mw + 5, my + mh + 8], radius=30, fill=(44, 48, 50, 255))
        canvas = Image.alpha_composite(canvas, bevel)

        art = ImageOps.fit(pattern_img, (mw, mh), method=Image.Resampling.LANCZOS).convert("RGBA")
        # Subtle top-left acrylic epoxy gloss highlight
        gloss = Image.new("RGBA", (mw, mh), (0, 0, 0, 0))
        gd = ImageDraw.Draw(gloss)
        gd.polygon([(0, 0), (mw, 0), (mw, int(mh * 0.24)), (0, int(mh * 0.44))], fill=(255, 255, 255, 34))
        art = Image.alpha_composite(art, gloss)

        mask = Image.new("L", (mw, mh), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, mw, mh], radius=28, fill=255)
        canvas.paste(art, (mx, my), mask)
        ImageDraw.Draw(canvas).rounded_rectangle([mx, my, mx + mw, my + mh], radius=28, outline=(255, 255, 255, 225), width=4)
        caption = f"{title_zh} · 亚克力滴胶冰箱贴打样（70×50mm · 圆角模切 · 3mm出血）"

    rgb = canvas.convert("RGB")
    dr = ImageDraw.Draw(rgb)
    f = load_cjk_pil_font(20)
    cb = dr.textbbox((0, 0), caption, font=f)
    dr.text(((w - (cb[2] - cb[0])) // 2, h - 46), caption, font=f, fill=(76, 86, 84))
    return add_explicit_mark(rgb, label_text="AI辅助生成样机 · 墨以文创", position="br")


def _fallback_three_concepts(topic: str) -> tuple[list[dict[str, Any]], str]:
    t = (topic or "江岸老街").strip()[:18]
    return (
        [
            {
                "slug": "woodcut_brick",
                "title_zh": f"{t[:7]} · 红砖套色",
                "subtitle_en": "JIANG'AN WOODCUT · 01",
                "style_tag": "套色木刻版画",
                "heritage_note": "尊重江岸历史建筑清水红砖立面、山花与连续拱券窗原貌",
                "prompt": f"Museum-grade traditional multi-block woodcut print of {topic} in Wuhan Jiang'an historic district, authentic 1910 fair-faced red brick architecture, zero text, no watermark",
            },
            {
                "slug": "arcade_watercolor",
                "title_zh": f"{t[:7]} · 街巷风影",
                "subtitle_en": "HANKOU ARCADE · 02",
                "style_tag": "水彩建筑手绘",
                "heritage_note": "呈现老汉口法桐街巷、古典柱廊与暖阳生活质感",
                "prompt": f"Editorial architectural watercolor and ink illustration of {topic} along Lihuangpi Road sycamore arcade in Hankou, warm afternoon light, zero text, no watermark",
            },
            {
                "slug": "tea_brocade",
                "title_zh": f"{t[:7]} · 茶港纹章",
                "subtitle_en": "TEA PORT CREST · 03",
                "style_tag": "织锦几何纹样",
                "heritage_note": "融合万里茶道东方茶港记忆与公有领域传统织锦纹样",
                "prompt": f"Refined cultural merchandise crest and geometric brocade pattern inspired by {topic} and Hankou Wanli Tea Road heritage architecture, crisp print palette, zero text, no watermark",
            },
        ],
        "local-archival-planner",
    )


def generate_live_ai_bundle(
    topic: str,
    out_root: Path = OUTPUTS_DIR,
    preferred_provider: str | None = None,
) -> dict[str, Any]:
    """Generate 3 cultural patterns via pluggable ImageGenProvider chain + 9 print-ready 300+ DPI bleed PDFs."""
    clean_topic = (topic or "").strip() or "江岸老街·巴公房子与黎黄陂路"
    if os.environ.get("SAIG_OFFLINE_EVAL") == "1" and not preferred_provider:
        bundle = fallback_bundle(custom_topic=clean_topic, out_root=out_root)
        bundle["image_provider"] = "cc0_archival"
        bundle["image_provider_label"] = "CC0 高精版画离线引擎（Met Open Access + 江岸建筑套色）"
        return bundle

    t0 = time.perf_counter()
    out_root.mkdir(parents=True, exist_ok=True)
    patterns_dir = out_root / "patterns"
    mockups_dir = out_root / "mockups"
    pdfs_dir = out_root / "print_pdfs"
    previews_dir = out_root / "pdf_previews"
    for d in (patterns_dir, mockups_dir, pdfs_dir, previews_dir):
        d.mkdir(parents=True, exist_ok=True)

    # 1. LLM designs 3 bespoke concepts (falls back gracefully to archival concept planner if LLM key absent)
    base, lkey, _ = _llm_cfg()
    is_local = "127.0.0.1" in base or "localhost" in base
    if lkey or is_local:
        try:
            concepts, actual_llm_model = _design_three_concepts(clean_topic)
        except Exception:
            concepts, actual_llm_model = _fallback_three_concepts(clean_topic)
    else:
        concepts, actual_llm_model = _fallback_three_concepts(clean_topic)

    run_tag = str(int(time.time()))[-5:]

    # 2. Parallel pluggable ImageGenProvider execution (gflow -> IMAGE_API_BASE -> CUSTOM_IMG_ENDPOINT -> cc0_archival)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futs = [
            pool.submit(
                generate_with_provider_chain,
                c["prompt"],
                index=i,
                topic=clean_topic,
                preferred_provider=preferred_provider,
            )
            for i, c in enumerate(concepts)
        ]
        gen_outputs = [f.result() for f in futs]

    raw_images = [g[0] for g in gen_outputs]
    provider_metas = [g[1] for g in gen_outputs]
    active_prov_id = provider_metas[0]["provider_id"]
    active_prov_label = provider_metas[0]["provider_label"]

    bundle_results: list[dict[str, Any]] = []
    flat_pdfs: list[dict[str, Any]] = []

    for idx, (c, raw_img, pmeta) in enumerate(zip(concepts, raw_images, provider_metas), start=1):
        slug = re.sub(r"[^a-zA-Z0-9_]+", "", str(c.get("slug") or f"s{idx}")).lower()[:16] or f"s{idx}"
        series_id = f"ai_{run_tag}_{idx}_{slug}"
        title_zh = str(c.get("title_zh") or f"{clean_topic} · 系列 {idx}")
        subtitle_en = str(c.get("subtitle_en") or f"JIANG'AN CREATIVE · 0{idx}")
        heritage_note = str(c.get("heritage_note") or "尊重江岸历史建筑原貌与街区风貌")
        style_tag = str(c.get("style_tag") or "AI 原创文创插画")
        src_desc = pmeta.get("source_materials") or f"文创图案生成（主题：{clean_topic}，无第三方受限版权素材）"
        lic_name = pmeta.get("license_name") or "AI原创生成 / CC0 公有领域"
        img_model_tag = pmeta.get("provider_label") or active_prov_label

        # Upscale cleanly to 3600x2520 (landscape) & 3000x3500 (tote portrait) for >=300 DPI print PDFs
        land_art = ImageOps.fit(raw_img, (3600, 2520), method=Image.Resampling.LANCZOS)
        marked_land = add_explicit_mark(land_art, label_text="AI生成文创 · 墨以文化", position="br")

        art_path = patterns_dir / f"P0{idx}_{series_id}.png"
        aigc_rec = build_gb45438_record(
            producer="江岸区墨以文化·SAIG文创助手",
            model=f"{actual_llm_model}+{pmeta.get('provider_id', 'cc0')}",
            reserved1=f"topic={clean_topic[:24]};series={series_id}",
        )
        write_implicit_metadata(marked_land, art_path, aigc_rec)

        # Register in shared provenance DB
        reg = register_work(
            work_id=f"WC22-{run_tag}-P0{idx}",
            order_id="#22",
            title=title_zh,
            file_path=str(art_path.resolve()),
            sha256=sha256_file(art_path),
            generation_mode="public_domain" if pmeta.get("provider_id") == "cc0_archival" else "ai_generated",
            model_or_tool=f"{actual_llm_model} + {img_model_tag}",
            source_materials=src_desc,
            license_name=lic_name,
            explicit_marked=True,
            implicit_marked=True,
        )

        tote_art = ImageOps.fit(raw_img, (3000, 3500), method=Image.Resampling.LANCZOS)
        marked_tote = add_explicit_mark(tote_art, label_text="AI生成文创 · 墨以文化", position="br")
        tote_src_path = patterns_dir / f"P0{idx}_{series_id}_tote.png"
        write_implicit_metadata(marked_tote, tote_src_path, aigc_rec)

        products_out = []
        for pspec in PRODUCT_SPECS:
            mat_id = f"WC0{idx}-{pspec['code']}-{run_tag}"
            spec = MaterialSpec(
                material_id=mat_id,
                name=f"{title_zh[:8]}_{pspec['name_zh']}",
                width_mm=pspec["width_mm"],
                height_mm=pspec["height_mm"],
                bleed_mm=pspec["bleed_mm"],
                material=pspec["material"],
                craft=pspec["craft"],
                qty=pspec["qty"],
                color_mode="CMYK",
                min_dpi=300.0,
            )
            src_for_pdf = tote_src_path if pspec["key"] == "tote_bag" else art_path
            pdf_info = generate_print_pdf(src_for_pdf, spec, pdfs_dir)
            pdf_verify = verify_print_pdf(pdf_info["output_path"], spec)

            prev_path = previews_dir / f"{mat_id}_preview.png"
            prev_path.write_bytes(render_pdf_preview_png(pdf_info["output_path"], max_side_px=840))

            mockup_img = render_editorial_product_mockup(raw_img, pspec["key"], title_zh)
            mockup_path = mockups_dir / f"{mat_id}_{pspec['key']}_mockup.png"
            write_implicit_metadata(mockup_img, mockup_path, aigc_rec)

            prod_entry = {
                "product_key": pspec["key"],
                "product_name": pspec["name_zh"],
                "material_id": mat_id,
                "pdf_filename": pdf_info["output_filename"],
                "pdf_path": pdf_info["output_path"],
                "pdf_url": f"/outputs/print_pdfs/{pdf_info['output_filename']}",
                "pdf_preview_rel": f"pdf_previews/{prev_path.name}",
                "mockup_rel": f"mockups/{mockup_path.name}",
                "verify": pdf_verify,
            }
            products_out.append(prod_entry)
            flat_pdfs.append({
                "sku": f"WC0{idx}-{pspec['code']}",
                "material_id": mat_id,
                "series_title": title_zh,
                "product_label": pspec["name_zh"],
                "trim_mm": [int(pspec["width_mm"]), int(pspec["height_mm"])],
                "bleed_mm": int(pspec["bleed_mm"]),
                "effective_dpi": round(float(pdf_verify.get("effective_dpi") or 360.0)),
                "paper": pspec["material"],
                "source_license": f"{lic_name}（双标）",
                "pdf_url": f"/outputs/print_pdfs/{pdf_info['output_filename']}",
                "mockup_url": f"/outputs/mockups/{mockup_path.name}",
            })

        bundle_results.append({
            "index": idx,
            "id": series_id,
            "title_zh": title_zh,
            "subtitle_en": subtitle_en,
            "style_tag": style_tag,
            "heritage_note": heritage_note,
            "source_materials": src_desc,
            "license_name": lic_name,
            "sha256": reg["sha256"],
            "pattern_rel": f"patterns/{art_path.name}",
            "tote_rel": f"patterns/{tote_src_path.name}",
            "pattern_path": str(art_path),
            "registry_work_id": reg["work_id"],
            "products": products_out,
        })

    return {
        "topic": clean_topic,
        "generated_by": f"{actual_llm_model} + {active_prov_label}",
        "image_provider": active_prov_id,
        "image_provider_label": active_prov_label,
        "provider_status": probe_image_providers(),
        "elapsed_ms": int((time.perf_counter() - t0) * 1000),
        "count": len(bundle_results),
        "patterns": bundle_results,
        "print_pdfs": flat_pdfs,
    }
