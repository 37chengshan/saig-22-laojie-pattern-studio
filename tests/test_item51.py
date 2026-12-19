"""Automated acceptance test suite for SAIG item51 (#25 AIGC Mark/Audit & #22 Cultural Patterns)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from aigc_mark import inspect_single, main as cli_main  # noqa: E402
from engine.explicit_detector import add_explicit_mark, detect_explicit_mark, load_cjk_pil_font  # noqa: E402
from engine.image_providers import generate_with_provider_chain, probe_image_providers  # noqa: E402
from engine.metadata_codec import build_gb45438_record, read_implicit_metadata, write_implicit_metadata  # noqa: E402
from engine.pattern_studio import OUTPUTS_DIR, generate_theme_bundle  # noqa: E402
from engine.registry_db import export_registry  # noqa: E402
from server import api_inspect_batch, api_pattern_providers  # noqa: E402

FIXTURES_DIR = ROOT / "tests" / "fixtures_20"


def _make_scene(bg_rgb: tuple[int, int, int], accent_rgb: tuple[int, int, int], w: int = 800, h: int = 600) -> Image.Image:
    img = Image.new("RGB", (w, h), bg_rgb)
    d = ImageDraw.Draw(img)
    # Draw simple architectural blocks so images aren't blank flat colors
    d.rectangle([80, 180, 720, 500], fill=accent_rgb, outline=(40, 35, 32), width=3)
    for x in range(130, 670, 90):
        d.rectangle([x, 230, x + 50, 330], fill=bg_rgb, outline=(40, 35, 32), width=2)
    return img


def build_20_test_images() -> list[tuple[Path, bool, str]]:
    """Generate 20 diverse test images (10 positive explicit AI marks + 10 negative non-AI images)."""
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    cases: list[tuple[Path, bool, str]] = []

    positives = [
        ("pos_01_cn_br.png", "AI生成 · SAIG", "br", (245, 240, 232), (143, 45, 27)),
        ("pos_02_doubao_bl.jpg", "豆包AI生成", "bl", (34, 42, 56), (92, 118, 138)),
        ("pos_03_jimeng_tr.png", "即梦AI", "tr", (235, 228, 215), (168, 92, 60)),
        ("pos_04_tongyi_tl.jpg", "通义万相 · AI合成", "tl", (48, 38, 36), (132, 70, 52)),
        ("pos_05_aigc_bc.png", "AIGC 作品", "bc", (248, 246, 240), (74, 96, 88)),
        ("pos_06_en_gen_br.jpg", "AI Generated", "br", (28, 34, 42), (76, 98, 120)),
        ("pos_07_en_made_bl.png", "Made with AI", "bl", (240, 234, 224), (156, 72, 48)),
        ("pos_08_nanobanana_tr.jpg", "Nano Banana", "tr", (22, 24, 28), (110, 62, 46)),
        ("pos_09_fullcn_br.png", "人工智能生成合成", "br", (246, 242, 236), (62, 86, 98)),
        ("pos_10_byai_bl.jpg", "图片由AI生成", "bl", (40, 36, 34), (140, 82, 58)),
    ]

    for fname, label, pos, bg, acc in positives:
        p = FIXTURES_DIR / fname
        img = _make_scene(bg, acc)
        marked = add_explicit_mark(img, label_text=label, position=pos)
        marked.save(p, quality=90 if p.suffix == ".jpg" else None)
        cases.append((p, True, label))

    negatives = [
        ("neg_01_clean_bagong.png", None, (244, 238, 228), (143, 45, 27)),
        ("neg_02_clean_street.jpg", None, (36, 48, 60), (105, 124, 136)),
        ("neg_03_wuhan_caption.png", "武汉江岸老街 1910", (246, 242, 234), (132, 56, 38)),
        ("neg_04_photo_credit.jpg", "摄影：江岸文化档案", (42, 46, 52), (120, 90, 66)),
        ("neg_05_airport_tricky.png", "AIRPORT EXPRESS", (238, 234, 226), (52, 76, 96)),
        ("neg_06_daily_coffee.jpg", "DAILY COFFEE SHOP", (245, 240, 230), (148, 96, 56)),
        ("neg_07_museum_sign.png", "黎黄陂路街头博物馆 604M", (240, 236, 228), (74, 96, 84)),
        ("neg_08_year_stamp.jpg", "HANKOU HERITAGE 1905", (32, 36, 40), (134, 62, 44)),
        ("neg_09_plain_dark.png", None, (24, 28, 34), (66, 82, 98)),
        ("neg_10_painting_tricky.jpg", "OIL PAINTING ARCHIVE", (242, 238, 230), (118, 84, 54)),
    ]

    for fname, caption, bg, acc in negatives:
        p = FIXTURES_DIR / fname
        img = _make_scene(bg, acc)
        if caption:
            d = ImageDraw.Draw(img)
            f = load_cjk_pil_font(22)
            d.text((40, 540), caption, font=f, fill=(35, 30, 28) if bg[0] > 120 else (238, 232, 224))
        img.save(p, quality=90 if p.suffix == ".jpg" else None)
        cases.append((p, False, caption or "no-text"))

    return cases


def run_all() -> None:
    report: dict = {}

    # 1. #25 — 20-image batch concurrent inspection (/api/aigc/inspect-batch -> detect_explicit_mark + read_implicit_metadata)
    import asyncio
    from io import BytesIO
    from fastapi import UploadFile

    cases = build_20_test_images()
    prov_data = api_pattern_providers()
    assert len(prov_data["chain"]) == 4

    uploads = [UploadFile(filename=p.name, file=BytesIO(p.read_bytes())) for p, _, _ in cases]
    b_data = asyncio.run(api_inspect_batch(files=uploads, live_diagnosis=False))
    correct = 0
    details = []
    for item, (path, expected, desc) in zip(b_data["items"], cases):
        got = bool(item["has_explicit_mark"])
        ok = got == expected
        if ok:
            correct += 1
        details.append({"file": path.name, "expected": expected, "got": got, "ok": ok, "desc": desc, "hits": item["explicit"]["hits"]})
    report["order_25_20img_accuracy"] = {"correct": correct, "total": len(cases), "rate": round(correct / len(cases), 3)}
    report["order_25_batch_api_summary"] = b_data["summary"]
    assert b_data["summary"]["total"] == 20 and correct >= 18

    # 1c. #22 — Pluggable ImageGenProvider chain + CC0 archival woodcut verification
    pstatus = probe_image_providers()
    cc0_img, cc0_meta = generate_with_provider_chain(
        "Bagong House 1910 red-brick heritage corner",
        index=0,
        topic="巴公房子红砖",
        preferred_provider="cc0_archival",
    )
    assert cc0_img.size == (1600, 1600) and cc0_meta["provider_id"] == "cc0_archival"
    report["order_22_provider_chain_ok"] = len(pstatus["chain"]) == 4

    # 2. #25 — Implicit metadata write + readback (PNG & JPEG) + anti-overwrite preservation
    meta_dir = ROOT / "tests" / "_tmp_meta"
    meta_dir.mkdir(exist_ok=True)
    src_img = _make_scene((245, 240, 232), (143, 45, 27))
    png_out = meta_dir / "roundtrip.png"
    jpg_out = meta_dir / "roundtrip.jpg"
    jpg_reprop = meta_dir / "roundtrip_reprop.jpg"

    rec1 = build_gb45438_record(producer="OrigProducer-A", produce_id="PROD-ORIG-001", model="TestModel")
    write_implicit_metadata(src_img, png_out, rec1)
    write_implicit_metadata(src_img, jpg_out, rec1)
    r_png = read_implicit_metadata(png_out)
    r_jpg = read_implicit_metadata(jpg_out)

    # Re-mark jpg_out as propagator B and verify OrigProducer-A is PRESERVED (redline!)
    rec2 = build_gb45438_record(producer="Propagator-B", propagator="Propagator-B")
    write_implicit_metadata(src_img, jpg_reprop, rec2, existing_source_path=jpg_out)
    r_reprop = read_implicit_metadata(jpg_reprop)

    meta_ok = (
        r_png["gb45438_compliant"]
        and r_png["aigc"]["ContentProducer"] == "OrigProducer-A"
        and r_jpg["gb45438_compliant"]
        and r_jpg["aigc"]["ContentProducer"] == "OrigProducer-A"
        and r_reprop["gb45438_compliant"]
        and r_reprop["aigc"]["ContentProducer"] == "OrigProducer-A"
        and r_reprop["aigc"]["ContentPropagator"] == "Propagator-B"
    )
    report["order_25_metadata_roundtrip_ok"] = meta_ok

    # 3. #25 — CLI redline block test (forbid stripping marks) + CLI mark/verify + manifest
    rc_strip = cli_main(["--strip", str(png_out)])
    manifest_path = meta_dir / "ai-labels.json"
    cli_marked = meta_dir / "cli_marked.png"
    rc_mark = cli_main(
        [
            "mark",
            str(FIXTURES_DIR / "neg_01_clean_bagong.png"),
            str(cli_marked),
            "--producer",
            "SAIG-CLI-Test",
            "--label",
            "AI生成 · SAIG",
            "--register",
            "--order-id",
            "#25",
            "--manifest",
            str(manifest_path),
        ]
    )
    rc_verify = cli_main(["verify", str(cli_marked)])
    report["order_25_cli_redline_strip_blocked"] = rc_strip == 42
    report["order_25_cli_mark_verify_ok"] = (rc_mark == 0 and rc_verify == 0 and manifest_path.exists())

    # 4. #22 — Generate 3 heritage cultural-creative patterns + 9 print PDFs + verify all 9 PDFs + AI marks
    bundle = generate_theme_bundle(custom_topic=None, out_root=OUTPUTS_DIR)
    pdf_checks = []
    mark_checks = []
    for pat in bundle["patterns"]:
        m_res = inspect_single(Path(pat["pattern_path"]))
        mark_checks.append({"file": Path(pat["pattern_path"]).name, "dual_pass": m_res["dual_mark_pass"]})
        for prod in pat["products"]:
            pdf_checks.append(
                {
                    "id": prod["material_id"],
                    "product": prod["product_name"],
                    "trim_mm": prod["verify"]["trim_mm"],
                    "bleed_mm": prod["verify"]["bleed_mm"],
                    "dpi": prod["verify"]["embedded_dpi"],
                    "all_passed": prod["verify"]["all_passed"],
                }
            )

    # 5. Registry export (CSV + JSON + MD)
    csv_out = export_registry("csv")
    json_out = export_registry("json")
    md_out = export_registry("md")
    registry_ok = ("work_id" in csv_out and "WC22-P01" in csv_out and json.loads(json_out)["count"] >= 3 and "巴公房子" in md_out)

    # Save provenance table directly into outputs for delivery
    (OUTPUTS_DIR / "素材来源与版权登记表.csv").write_text(csv_out, encoding="utf-8")
    (OUTPUTS_DIR / "素材来源与版权登记表.md").write_text(md_out, encoding="utf-8")

    report["order_22_patterns_count"] = len(bundle["patterns"])
    report["order_22_pdfs_passed"] = sum(1 for x in pdf_checks if x["all_passed"])
    report["order_22_pdfs_total"] = len(pdf_checks)
    report["order_22_ai_marks_passed"] = sum(1 for x in mark_checks if x["dual_pass"])
    report["order_22_ai_marks_total"] = len(mark_checks)
    report["registry_export_ok"] = registry_ok
    report["pdf_checks"] = pdf_checks

    print(json.dumps(report, ensure_ascii=False, indent=2))

    # Strict assertions matching SAIG manual scoring >= 90
    assert correct >= 18, f"Expected >=18/20, got {correct}/20: {[d for d in details if not d['ok']]}"
    assert meta_ok, "Metadata round-trip or producer preservation failed"
    assert rc_strip == 42, "Redline strip block failed"
    assert report["order_25_cli_mark_verify_ok"], "CLI mark/verify failed"
    assert report["order_22_patterns_count"] == 3, "Must output 3 patterns"
    assert report["order_22_pdfs_passed"] == 9, f"Not all 9 PDFs passed: {pdf_checks}"
    assert report["order_22_ai_marks_passed"] == 3, f"Not all 3 master patterns passed AI mark check: {mark_checks}"
    assert registry_ok, "Registry export failed"
    print("ALL ITEM51 ACCEPTANCE TESTS PASSED.")


if __name__ == "__main__":
    run_all()
