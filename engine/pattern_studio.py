"""#22 老街文创图案设计助手：高精 300 DPI 江岸历史建筑文创图案 + 3 种产品样机 + 与 #29 对齐的带出血印刷 PDF。"""
from __future__ import annotations

import math
import random
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFilter

from .explicit_detector import add_explicit_mark, load_cjk_pil_font
from .metadata_codec import build_gb45438_record, write_implicit_metadata
from .prepress import MaterialSpec, generate_print_pdf, render_pdf_preview_png, verify_print_pdf
from .registry_db import register_work

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUTS_DIR = BASE_DIR / "outputs"

# 3 standard cultural-creative product print specifications (aligned with #29 prepress.py)
PRODUCT_SPECS = [
    {
        "code": "PC",
        "key": "postcard",
        "name_zh": "明信片",
        "width_mm": 148.0,
        "height_mm": 100.0,
        "bleed_mm": 3.0,
        "material": "350g特种哑粉白卡",
        "craft": "双面彩印·覆哑膜·直角裁切",
        "qty": 500,
    },
    {
        "code": "TB",
        "key": "tote_bag",
        "name_zh": "帆布袋印面",
        "width_mm": 240.0,
        "height_mm": 280.0,
        "bleed_mm": 5.0,
        "material": "12安本白纯棉帆布",
        "craft": "丝网印/高清热转印(适配350x400袋身)",
        "qty": 200,
    },
    {
        "code": "FM",
        "key": "fridge_magnet",
        "name_zh": "冰箱贴",
        "width_mm": 70.0,
        "height_mm": 50.0,
        "bleed_mm": 3.0,
        "material": "亚克力滴胶+软磁贴",
        "craft": "UV彩印·3mm圆角模切",
        "qty": 300,
    },
]

PRESET_THEMES: list[dict[str, Any]] = [
    {
        "id": "bagong_redbrick",
        "title_zh": "巴公房子 · 红砖三角印记",
        "subtitle_en": "BAGONG HOUSE · HANKOU 1910",
        "motif": "bagong_turret",
        "palette": {
            "paper": "#F6F0E4",
            "primary": "#8F2D1B",
            "secondary": "#C48A47",
            "ink": "#241D19",
            "accent": "#4A6058",
        },
        "heritage_note": "尊重1910年巴公房子锐角三角形清水红砖立面、尖顶穹顶塔楼与连续拱券窗原貌",
        "source_materials": "自有程序化矢量版画绘制 + 武汉市优秀历史建筑公开立面特征参考（无第三方版权素材）",
    },
    {
        "id": "lihuangpi_museum",
        "title_zh": "黎黄陂路 · 街头博物馆窗影",
        "subtitle_en": "LIHUANGPI STREET MUSEUM · 604M",
        "motif": "lihuangpi_arcade",
        "palette": {
            "paper": "#F4F1EA",
            "primary": "#2A4759",
            "secondary": "#B45C43",
            "ink": "#1D242B",
            "accent": "#6B826D",
        },
        "heritage_note": "尊重黎黄陂路1900年辟筑近代欧式拱廊、山花栏杆与法桐树影街区原貌",
        "source_materials": "自有程序化建筑线稿绘制 + 黎黄陂路国家级旅游休闲街区公开风貌特征参考",
    },
    {
        "id": "pinghe_1905",
        "title_zh": "平和打包厂 · 1905 工业茶韵",
        "subtitle_en": "PINGHE PACKING PLANT · 1905",
        "motif": "pinghe_industrial",
        "palette": {
            "paper": "#F5EFE3",
            "primary": "#9B3D26",
            "secondary": "#323A42",
            "ink": "#1F2328",
            "accent": "#B78A45",
        },
        "heritage_note": "尊重1905年平和打包厂旧址锯齿天窗、大跨度工业拱窗与红砖墙柱工业遗产原貌",
        "source_materials": "自有程序化工业遗产几何绘制 + 武汉市一级工业遗产公开立面档案参考",
    },
]


def _hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _add_paper_grain(img: Image.Image, seed: int = 42, strength: int = 7) -> Image.Image:
    """Add subtle archival fine-art print paper texture (vectorized via NumPy, <20ms)."""
    import numpy as np

    rng = np.random.default_rng(seed)
    arr = np.asarray(img, dtype=np.int16)
    noise = rng.integers(-strength, strength + 1, size=(arr.shape[0], arr.shape[1], 1), dtype=np.int16)
    out = np.clip(arr + noise, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGB")


def _draw_arch_window(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, fill, outline, line_w: int = 3) -> None:
    arch_r = w // 2
    draw.pieslice([x, y, x + w, y + w], 180, 360, fill=fill, outline=outline, width=line_w)
    draw.rectangle([x, y + arch_r, x + w, y + h], fill=fill, outline=outline, width=line_w)
    # Remove seam line between semicircle and rect
    draw.line([(x + line_w, y + arch_r), (x + w - line_w, y + arch_r)], fill=fill, width=line_w + 2)
    # Mullions
    cx = x + w // 2
    draw.line([(cx, y + arch_r // 2), (cx, y + h)], fill=outline, width=max(2, line_w - 1))
    draw.line([(x, y + arch_r + (h - arch_r) // 2), (x + w, y + arch_r + (h - arch_r) // 2)], fill=outline, width=max(2, line_w - 1))


def _draw_bagong_turret(draw: ImageDraw.ImageDraw, w: int, h: int, pal: dict[str, tuple[int, int, int]]) -> None:
    """Respectful architectural woodcut-style elevation of Bagong House's iconic triangular red-brick corner."""
    cx = w // 2
    ground_y = int(h * 0.77)

    # Background sunburst arch halo (subtle Wanli Tea Road compass rose)
    halo_r = int(min(w, h) * 0.34)
    halo_cy = int(h * 0.45)
    draw.ellipse([cx - halo_r, halo_cy - halo_r, cx + halo_r, halo_cy + halo_r], fill=(239, 229, 212), outline=pal["secondary"], width=3)
    draw.ellipse([cx - halo_r + 18, halo_cy - halo_r + 18, cx + halo_r - 18, halo_cy + halo_r - 18], outline=pal["secondary"], width=2)

    # Central acute-angle corner turret (3 stories + iconic monk-hat pointed dome)
    tw = int(w * 0.16)
    th = int(h * 0.44)
    tx0, tx1 = cx - tw // 2, cx + tw // 2
    ty0 = ground_y - th

    # Left wing (Great Bagong) and Right wing (Little Bagong) receding in authentic perspective
    lw = int(w * 0.25)
    lh = int(h * 0.37)
    rw = int(w * 0.23)
    rh = int(h * 0.36)

    # Perspective wing polygons
    left_wing = [(tx0 - lw, ground_y - int(lh * 0.86)), (tx0, ground_y - lh), (tx0, ground_y), (tx0 - lw, ground_y)]
    right_wing = [(tx1, ground_y - rh), (tx1 + rw, ground_y - int(rh * 0.85)), (tx1 + rw, ground_y), (tx1, ground_y)]
    draw.polygon(left_wing, fill=pal["primary"], outline=pal["ink"])
    draw.polygon(right_wing, fill=(118, 37, 22), outline=pal["ink"])

    # Horizontal stone stringcourses & red-brick masonry lines on wings
    for frac in (0.33, 0.66):
        ly_l = ground_y - int(lh * 0.86 * frac)
        ly_r = ground_y - int(lh * frac)
        draw.line([(tx0 - lw, ly_l), (tx0, ly_r)], fill=pal["paper"], width=6)
        ry_l = ground_y - int(rh * frac)
        ry_r = ground_y - int(rh * 0.85 * frac)
        draw.line([(tx1, ry_l), (tx1 + rw, ry_r)], fill=pal["paper"], width=6)

    # Arched window rows on left & right wings
    for row_idx, base_frac in enumerate((0.12, 0.43, 0.72)):
        for col in range(3):
            wx = tx0 - lw + int(lw * (0.14 + col * 0.28))
            wy = ground_y - int(lh * (0.90 - base_frac)) + int((2 - col) * 10)
            _draw_arch_window(draw, wx, wy, int(lw * 0.17), int(lh * 0.18), pal["paper"], pal["ink"], line_w=3)
        for col in range(3):
            wx = tx1 + int(rw * (0.12 + col * 0.28))
            wy = ground_y - int(rh * (0.90 - base_frac)) + int(col * 10)
            _draw_arch_window(draw, wx, wy, int(rw * 0.17), int(rh * 0.18), pal["paper"], pal["ink"], line_w=3)

    # Central corner turret body
    draw.rectangle([tx0, ty0, tx1, ground_y], fill=pal["primary"], outline=pal["ink"], width=5)
    # Brick courses
    for by in range(ty0 + 18, ground_y, 20):
        draw.line([(tx0 + 4, by), (tx1 - 4, by)], fill=(120, 34, 20), width=2)

    # Neoclassical cornice & belt courses
    for frac in (0.0, 0.32, 0.64):
        cy_line = ty0 + int(th * frac)
        draw.rectangle([tx0 - 12, cy_line - 7, tx1 + 12, cy_line + 7], fill=pal["paper"], outline=pal["ink"], width=3)

    # 3 stacked central arched windows / entrance
    for i in range(3):
        wy = ty0 + int(th * (0.07 + i * 0.32))
        ww = int(tw * 0.44)
        wh = int(th * 0.21)
        _draw_arch_window(draw, cx - ww // 2, wy, ww, wh, pal["paper"], pal["ink"], line_w=4)

    # Iconic pointed cupola turret roof (monk-hat dome) + finial spire
    dome_h = int(h * 0.13)
    dome_pts = [
        (tx0 - 14, ty0 - 7),
        (tx0 + tw // 6, ty0 - int(dome_h * 0.62)),
        (cx, ty0 - dome_h),
        (tx1 - tw // 6, ty0 - int(dome_h * 0.62)),
        (tx1 + 14, ty0 - 7),
    ]
    draw.polygon(dome_pts, fill=pal["accent"], outline=pal["ink"])
    draw.line([(cx, ty0 - dome_h), (cx, ty0 - dome_h - int(h * 0.045))], fill=pal["ink"], width=5)
    draw.ellipse([cx - 8, ty0 - dome_h - int(h * 0.052), cx + 8, ty0 - dome_h - int(h * 0.036)], fill=pal["secondary"], outline=pal["ink"], width=2)

    # Ground terrace & cobblestone street baseline
    draw.rectangle([int(w * 0.10), ground_y, int(w * 0.90), ground_y + 12], fill=pal["ink"])
    draw.line([(int(w * 0.12), ground_y + 24), (int(w * 0.88), ground_y + 24)], fill=pal["secondary"], width=3)


def _draw_lihuangpi_arcade(draw: ImageDraw.ImageDraw, w: int, h: int, pal: dict[str, tuple[int, int, int]]) -> None:
    """Editorial architectural elevation of Lihuangpi Road European facades + plane tree leaves."""
    cx = w // 2
    ground_y = int(h * 0.77)

    # Soft framing arch backdrop
    bw = int(w * 0.72)
    bh = int(h * 0.56)
    bx0 = cx - bw // 2
    by0 = ground_y - bh
    draw.rounded_rectangle([bx0, by0, bx0 + bw, ground_y], radius=36, fill=(235, 229, 217), outline=pal["primary"], width=4)

    # 3 European historic mansion bays (Russo-Chinese Bank / YMCA inspired pediment + colonnade)
    facade_w = int(bw * 0.84)
    facade_h = int(bh * 0.72)
    fx0 = cx - facade_w // 2
    fy0 = ground_y - facade_h
    draw.rectangle([fx0, fy0, fx0 + facade_w, ground_y], fill=pal["paper"], outline=pal["ink"], width=4)

    # Classical triangular pediment at center roof
    ped_w = int(facade_w * 0.48)
    ped_h = int(bh * 0.14)
    draw.polygon([(cx - ped_w // 2, fy0), (cx, fy0 - ped_h), (cx + ped_w // 2, fy0)], fill=pal["secondary"], outline=pal["ink"])
    draw.polygon([(cx - ped_w // 2 + 24, fy0 - 8), (cx, fy0 - ped_h + 18), (cx + ped_w // 2 - 24, fy0 - 8)], fill=pal["paper"], outline=pal["ink"])

    # Entablature & balustrade
    draw.rectangle([fx0 - 10, fy0 - 12, fx0 + facade_w + 10, fy0 + 10], fill=pal["primary"], outline=pal["ink"], width=3)

    # 5 arched arcade bays + fluted columns
    bay_w = facade_w // 5
    for i in range(5):
        bx = fx0 + i * bay_w
        # Upper arch window
        _draw_arch_window(draw, bx + int(bay_w * 0.18), fy0 + int(facade_h * 0.12), int(bay_w * 0.64), int(facade_h * 0.34), pal["primary"], pal["ink"], line_w=3)
        # Wrought-iron balcony rail
        bal_y = fy0 + int(facade_h * 0.48)
        draw.rectangle([bx + int(bay_w * 0.12), bal_y, bx + int(bay_w * 0.88), bal_y + 18], fill=pal["paper"], outline=pal["ink"], width=2)
        for rx in range(bx + int(bay_w * 0.18), bx + int(bay_w * 0.86), 14):
            draw.line([(rx, bal_y), (rx, bal_y + 18)], fill=pal["ink"], width=2)
        # Lower arcade opening
        _draw_arch_window(draw, bx + int(bay_w * 0.16), fy0 + int(facade_h * 0.56), int(bay_w * 0.68), int(facade_h * 0.44), (222, 212, 196), pal["ink"], line_w=3)

    # Decorative French sycamore (法桐) leaves framing upper corners
    for side in (-1, 1):
        lx = cx + side * int(bw * 0.43)
        ly = by0 + int(bh * 0.18)
        for ang_deg, dist, sz in [(-35, 0, 56), (15, 58, 44), (-75, 48, 38)]:
            rad = math.radians(ang_deg if side == -1 else 180 - ang_deg)
            px = lx + int(math.cos(rad) * dist)
            py = ly + int(math.sin(rad) * dist)
            pts = []
            for k in range(10):
                a = k * math.pi / 5
                r = sz if k % 2 == 0 else sz * 0.45
                pts.append((px + math.cos(a) * r, py + math.sin(a) * r))
            draw.polygon(pts, fill=pal["accent"], outline=pal["ink"])

    draw.rectangle([int(w * 0.10), ground_y, int(w * 0.90), ground_y + 12], fill=pal["ink"])


def _draw_pinghe_industrial(draw: ImageDraw.ImageDraw, w: int, h: int, pal: dict[str, tuple[int, int, int]]) -> None:
    """Respectful geometric print of 1905 Pinghe Packing Plant sawtooth roofs, brick piers, and tea-port motifs."""
    cx = w // 2
    ground_y = int(h * 0.77)

    # Industrial factory main elevation
    fw = int(w * 0.70)
    fh = int(h * 0.40)
    fx0 = cx - fw // 2
    fy0 = ground_y - fh

    # Sawtooth industrial roof (4 crisp bays honoring 1905 steel truss factory architecture)
    bays = 4
    bay_w = fw // bays
    roof_h = int(h * 0.12)
    for i in range(bays):
        rx0 = fx0 + i * bay_w
        pts = [(rx0, fy0), (rx0 + int(bay_w * 0.30), fy0 - roof_h), (rx0 + bay_w, fy0)]
        draw.polygon(pts, fill=pal["secondary"], outline=pal["ink"])
        # Skylight glazing bars
        draw.line([(rx0 + int(bay_w * 0.30), fy0 - roof_h), (rx0 + int(bay_w * 0.30), fy0)], fill=pal["paper"], width=4)

    # Red brick factory wall
    draw.rectangle([fx0, fy0, fx0 + fw, ground_y], fill=pal["primary"], outline=pal["ink"], width=5)

    # Vertical structural brick pilasters + large steel-grid factory arched windows
    for i in range(bays + 1):
        px = fx0 + i * bay_w
        draw.rectangle([px - 10, fy0, px + 10, ground_y], fill=(128, 48, 30), outline=pal["ink"], width=3)

    for i in range(bays):
        bx = fx0 + i * bay_w + int(bay_w * 0.16)
        ww = int(bay_w * 0.68)
        # Upper multi-pane arched factory window
        _draw_arch_window(draw, bx, fy0 + int(fh * 0.10), ww, int(fh * 0.38), pal["paper"], pal["secondary"], line_w=4)
        # Lower industrial loading bay arch
        _draw_arch_window(draw, bx, fy0 + int(fh * 0.56), ww, int(fh * 0.44), (235, 226, 210), pal["ink"], line_w=4)

    # Stylized Yangtze wave & tea-port medallion above center
    med_r = int(min(w, h) * 0.085)
    med_cy = fy0 - roof_h - med_r + 12
    draw.ellipse([cx - med_r, med_cy - med_r, cx + med_r, med_cy + med_r], fill=pal["accent"], outline=pal["ink"], width=4)
    draw.ellipse([cx - med_r + 12, med_cy - med_r + 12, cx + med_r - 12, med_cy + med_r - 12], fill=pal["paper"], outline=pal["ink"], width=2)
    f_yr = load_cjk_pil_font(max(24, int(med_r * 0.52)))
    tb = draw.textbbox((0, 0), "1905", font=f_yr)
    draw.text((cx - (tb[2] - tb[0]) // 2, med_cy - (tb[3] - tb[1]) // 2 - 4), "1905", font=f_yr, fill=pal["ink"])

    draw.rectangle([int(w * 0.10), ground_y, int(w * 0.90), ground_y + 12], fill=pal["ink"])


def render_heritage_pattern(theme: dict[str, Any], width: int = 2400, height: int = 1680) -> Image.Image:
    """Render a crisp 300-DPI-ready Jiang'an heritage cultural-creative pattern."""
    pal = {k: _hex_rgb(v) for k, v in theme["palette"].items()}
    img = Image.new("RGB", (width, height), pal["paper"])
    draw = ImageDraw.Draw(img)

    # Double editorial print frame border
    m1 = int(min(width, height) * 0.036)
    m2 = m1 + 14
    draw.rectangle([m1, m1, width - m1, height - m1], outline=pal["primary"], width=5)
    draw.rectangle([m2, m2, width - m2, height - m2], outline=pal["secondary"], width=2)

    # Subtle corner geometric ornaments
    csz = 26
    for cx_c, cy_c in [(m2, m2), (width - m2 - csz, m2), (m2, height - m2 - csz), (width - m2 - csz, height - m2 - csz)]:
        draw.rectangle([cx_c, cy_c, cx_c + csz, cy_c + csz], outline=pal["primary"], width=3)

    # Top heritage seal header
    f_sub = load_cjk_pil_font(int(height * 0.022))
    sub_text = theme["subtitle_en"]
    sb = draw.textbbox((0, 0), sub_text, font=f_sub)
    draw.text(((width - (sb[2] - sb[0])) // 2, m2 + 24), sub_text, font=f_sub, fill=pal["secondary"])

    # Architectural centerpiece
    motif = theme.get("motif", "bagong_turret")
    if motif == "bagong_turret":
        _draw_bagong_turret(draw, width, height, pal)
    elif motif == "lihuangpi_arcade":
        _draw_lihuangpi_arcade(draw, width, height, pal)
    else:
        _draw_pinghe_industrial(draw, width, height, pal)

    # Bottom title typography + vermilion seal stamp
    f_title = load_cjk_pil_font(int(height * 0.044))
    title_text = theme["title_zh"]
    tb = draw.textbbox((0, 0), title_text, font=f_title)
    tx = (width - (tb[2] - tb[0])) // 2
    ty = int(height * 0.815)
    draw.text((tx, ty), title_text, font=f_title, fill=pal["ink"])

    f_cap = load_cjk_pil_font(int(height * 0.019))
    cap = "武汉 · 江岸历史风貌区文创系列 · 墨以文化"
    cb = draw.textbbox((0, 0), cap, font=f_cap)
    draw.text(((width - (cb[2] - cb[0])) // 2, ty + int(height * 0.068)), cap, font=f_cap, fill=pal["primary"])

    # Traditional small red seal stamp on left of title
    seal_s = int(height * 0.050)
    sx = max(m2 + 40, tx - seal_s - 28)
    sy = ty + 8
    draw.rounded_rectangle([sx, sy, sx + seal_s, sy + seal_s], radius=6, outline=pal["primary"], width=4)
    f_seal = load_cjk_pil_font(int(seal_s * 0.42))
    draw.text((sx + int(seal_s * 0.14), sy + int(seal_s * 0.08)), "江岸", font=f_seal, fill=pal["primary"])
    draw.text((sx + int(seal_s * 0.14), sy + int(seal_s * 0.50)), "印记", font=f_seal, fill=pal["primary"])

    img = _add_paper_grain(img, seed=abs(hash(theme["id"])) % 10000, strength=6)
    return img


def render_product_mockup(pattern_img: Image.Image, product_key: str, title_zh: str) -> Image.Image:
    """Create a realistic clean studio product mockup for postcard, canvas tote bag, or fridge magnet."""
    w, h = 960, 720
    canvas = Image.new("RGB", (w, h), (242, 237, 229))
    draw = ImageDraw.Draw(canvas)

    if product_key == "postcard":
        # Soft drop shadow + 148:100 postcard
        pw, ph = 620, 420
        px, py = (w - pw) // 2, (h - ph) // 2 - 10
        shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(shadow)
        sd.rounded_rectangle([px + 10, py + 14, px + pw + 10, py + ph + 14], radius=6, fill=(35, 28, 22, 48))
        shadow = shadow.filter(ImageFilter.GaussianBlur(14))
        canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow).convert("RGB")
        draw = ImageDraw.Draw(canvas)
        art = pattern_img.resize((pw, ph), Image.Resampling.LANCZOS)
        canvas.paste(art, (px, py))
        draw.rectangle([px, py, px + pw, py + ph], outline=(190, 180, 166), width=2)
        caption = f"明信片打样示意 · 148×100mm（3mm出血 · 350g白卡）"
    elif product_key == "tote_bag":
        # Clean cotton canvas tote bag body + handles
        bx, by, bw, bh = 290, 210, 380, 430
        # Handles
        draw.arc([370, 75, 590, 320], 180, 360, fill=(224, 214, 198), width=22)
        draw.arc([370, 75, 590, 320], 180, 360, fill=(176, 164, 146), width=2)
        # Bag body
        draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=14, fill=(246, 240, 228), outline=(188, 178, 162), width=3)
        draw.line([(bx + 12, by + 24), (bx + bw - 12, by + 24)], fill=(210, 200, 184), width=2)
        # Center printed area (240x280 aspect)
        aw, ah = 240, 280
        # Crop center square-portrait from pattern
        pw_src, ph_src = pattern_img.size
        crop_w = int(ph_src * (aw / ah))
        left = max(0, (pw_src - crop_w) // 2)
        art = pattern_img.crop((left, 0, min(pw_src, left + crop_w), ph_src)).resize((aw, ah), Image.Resampling.LANCZOS)
        canvas.paste(art, (bx + (bw - aw) // 2, by + 78))
        caption = f"帆布袋打样示意 · 印面 240×280mm（5mm出血 · 12安纯棉）"
    else:
        # Rounded acrylic fridge magnet (70:50 aspect)
        mw, mh = 490, 350
        mx, my = (w - mw) // 2, (h - mh) // 2 - 10
        # Magnet dark base bevel
        draw.rounded_rectangle([mx + 8, my + 12, mx + mw + 8, my + mh + 12], radius=28, fill=(58, 52, 48))
        art = pattern_img.resize((mw, mh), Image.Resampling.LANCZOS)
        mask = Image.new("L", (mw, mh), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, mw, mh], radius=26, fill=255)
        canvas.paste(art, (mx, my), mask)
        draw.rounded_rectangle([mx, my, mx + mw, my + mh], radius=26, outline=(255, 255, 255), width=4)
        caption = f"冰箱贴打样示意 · 70×50mm（3mm出血 · 亚克力滴胶磁贴）"

    f = load_cjk_pil_font(18)
    cb = draw.textbbox((0, 0), caption, font=f)
    draw.text(((w - (cb[2] - cb[0])) // 2, h - 48), caption, font=f, fill=(85, 76, 68))
    return add_explicit_mark(canvas, label_text="AI辅助示意 · 墨以文创", position="br")


def generate_theme_bundle(
    custom_topic: str | None = None,
    out_root: Path = OUTPUTS_DIR,
) -> dict[str, Any]:
    """Generate 3 complete Jiang'an cultural-creative patterns + 9 print PDFs + 9 mockups + provenance registry."""
    out_root.mkdir(parents=True, exist_ok=True)
    patterns_dir = out_root / "patterns"
    mockups_dir = out_root / "mockups"
    pdfs_dir = out_root / "print_pdfs"
    previews_dir = out_root / "pdf_previews"
    for d in (patterns_dir, mockups_dir, pdfs_dir, previews_dir):
        d.mkdir(parents=True, exist_ok=True)

    themes = [dict(t) for t in PRESET_THEMES]
    if custom_topic and custom_topic.strip():
        topic = custom_topic.strip()
        # Tailor 3 distinct series titles to the user's input topic while honoring Jiang'an architectural motifs
        themes[0]["id"] = "custom_series_01"
        themes[0]["title_zh"] = f"{topic} · 红砖拱券版画"
        themes[0]["subtitle_en"] = "JIANG'AN HERITAGE EDITION · I"
        themes[1]["id"] = "custom_series_02"
        themes[1]["title_zh"] = f"{topic} · 街头洋楼窗影"
        themes[1]["subtitle_en"] = "JIANG'AN HERITAGE EDITION · II"
        themes[2]["id"] = "custom_series_03"
        themes[2]["title_zh"] = f"{topic} · 茶港工业印记"
        themes[2]["subtitle_en"] = "JIANG'AN HERITAGE EDITION · III"

    bundle_results = []
    for idx, theme in enumerate(themes, start=1):
        # 1. Render master 300-DPI artwork (3600x2520 ensures >=300 DPI even on 240x280mm tote print!)
        raw_art = render_heritage_pattern(theme, width=3600, height=2520)
        marked_art = add_explicit_mark(raw_art, label_text="AI辅助设计 · 墨以文创", position="br")

        art_path = patterns_dir / f"P0{idx}_{theme['id']}.png"
        aigc_rec = build_gb45438_record(
            producer="江岸区墨以文化·SAIG文创助手",
            model="SAIG-Item51-PatternStudio/1.0",
            reserved1=f"theme={theme['id']};heritage_respect=true",
        )
        write_implicit_metadata(marked_art, art_path, aigc_rec)

        # Register artwork provenance (#22 & #25 shared registry)
        from .metadata_codec import sha256_file

        reg = register_work(
            work_id=f"WC22-P0{idx}-{theme['id'][:10].upper()}",
            order_id="#22",
            title=theme["title_zh"],
            file_path=str(art_path.resolve()),
            sha256=sha256_file(art_path),
            generation_mode="ai_generated",
            model_or_tool="SAIG-Item51-PatternStudio (自有矢量程序化绘制 + AI辅助配色排版)",
            source_materials=theme["source_materials"],
            license_name="自有原创 / 公有领域历史建筑特征参考",
            explicit_marked=True,
            implicit_marked=True,
        )

        # Also create portrait-adapted master (3000x3500) for Tote Bag so DPI >= 300 in both dimensions
        tote_art = render_heritage_pattern(theme, width=3000, height=3500)
        tote_art = add_explicit_mark(tote_art, label_text="AI辅助设计 · 墨以文创", position="br")
        tote_src_path = patterns_dir / f"P0{idx}_{theme['id']}_tote_master.png"
        write_implicit_metadata(tote_art, tote_src_path, aigc_rec)

        products_out = []
        for pspec in PRODUCT_SPECS:
            mat_id = f"WC0{idx}-{pspec['code']}"
            spec = MaterialSpec(
                material_id=mat_id,
                name=f"{theme['title_zh'][:10]}_{pspec['name_zh']}",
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

            # Render PDF preview PNG & Product Mockup PNG
            prev_path = previews_dir / f"{mat_id}_preview.png"
            prev_path.write_bytes(render_pdf_preview_png(pdf_info["output_path"], max_side_px=840))

            mockup_img = render_product_mockup(marked_art, pspec["key"], theme["title_zh"])
            mockup_path = mockups_dir / f"{mat_id}_{pspec['key']}_mockup.png"
            write_implicit_metadata(mockup_img, mockup_path, aigc_rec)

            products_out.append(
                {
                    "product_key": pspec["key"],
                    "product_name": pspec["name_zh"],
                    "material_id": mat_id,
                    "pdf_filename": pdf_info["output_filename"],
                    "pdf_path": pdf_info["output_path"],
                    "pdf_preview_rel": f"pdf_previews/{prev_path.name}",
                    "mockup_rel": f"mockups/{mockup_path.name}",
                    "verify": pdf_verify,
                }
            )

        bundle_results.append(
            {
                "index": idx,
                "id": theme["id"],
                "title_zh": theme["title_zh"],
                "subtitle_en": theme["subtitle_en"],
                "heritage_note": theme["heritage_note"],
                "source_materials": theme["source_materials"],
                "pattern_rel": f"patterns/{art_path.name}",
                "pattern_path": str(art_path),
                "registry_work_id": reg["work_id"],
                "products": products_out,
            }
        )

    return {
        "topic": custom_topic or "江岸老街经典三景（巴公房子 / 黎黄陂路 / 平和打包厂）",
        "count": len(bundle_results),
        "patterns": bundle_results,
    }
