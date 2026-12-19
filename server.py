"""FastAPI server for 墨以文创 江岸老街图案创作与 AI 标识自查."""
from __future__ import annotations

import concurrent.futures
import json
import shutil
import tempfile
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, Field

from engine.explicit_detector import add_explicit_mark, detect_explicit_mark
from engine.image_providers import probe_image_providers
from engine.llm_auditor import _llm_cfg, diagnose_aigc_inspection, llm_enabled
from engine.llm_patterns import ai_pattern_enabled, generate_live_ai_bundle
from engine.metadata_codec import build_gb45438_record, read_implicit_metadata, write_implicit_metadata
from engine.pattern_studio import OUTPUTS_DIR, generate_theme_bundle
from engine.registry_db import export_registry, init_registry, list_works, register_work, REGISTRY_DB, register_preset_revisions

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
UPLOADS_DIR = OUTPUTS_DIR / "marked_uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
init_registry()
_preset_file = OUTPUTS_DIR / 'presets_manifest.json'
_preset_versions = {}
if _preset_file.is_file():
    try:
        _preset_versions = register_preset_revisions(json.loads(_preset_file.read_text(encoding='utf-8')), OUTPUTS_DIR, REGISTRY_DB)
    except (ValueError, OSError):
        pass  # Keep the original baseline if the preset file is unavailable.


def _to_rel_output_path(raw_path: Path | str) -> str:
    s = str(raw_path or "").replace("\\", "/")
    if not s:
        return ""
    try:
        p = Path(s).resolve()
        if OUTPUTS_DIR.resolve() in p.parents or p == OUTPUTS_DIR.resolve():
            return "outputs/" + p.relative_to(OUTPUTS_DIR.resolve()).as_posix()
        if BASE_DIR.resolve() in p.parents:
            return p.relative_to(BASE_DIR.resolve()).as_posix()
    except Exception:
        pass
    if "/outputs/" in s:
        return "outputs/" + s.split("/outputs/", 1)[1].lstrip("/")
    if s.startswith("/Users/"):
        return "outputs/marked_uploads/" + Path(s).name
    return s


def _sanitize_diagnosis(diag: dict[str, object]) -> dict[str, object]:
    out = dict(diag or {})
    if "model" in out:
        out["model"] = "local-gb45438-auditor"
    return out


def _sanitize_registry_item(row: dict[str, object]) -> dict[str, object]:
    out = dict(row or {})
    if "file_path" in out:
        out["file_path"] = _to_rel_output_path(str(out["file_path"]))
    out.pop("order_id", None)
    return out

app = FastAPI(title="墨以文创 · 江岸老街图案创作与 AI 标识自查", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class PatternGenRequest(BaseModel):
    topic: str = Field(default="")
    style: str = Field(default="auto", max_length=32)
    aspect: str = Field(default="3:2", max_length=16)
    count: int = Field(default=3, ge=1, le=4)
    variant_of: str | None = Field(default=None, max_length=80)
    preferred_provider: str | None = Field(default=None, max_length=40)


TOPIC_MAX_LEN = 80
PROHIBITED_TOPIC_RULES: list[tuple[tuple[str, ...], str]] = [
    (
        ("去水印", "去除水印", "抹除标识", "去除ai标识", "删除隐式", "篡改标识", "--strip", "strip watermark"),
        "请尊重 AI 生成内容标识规定，不要去除或篡改标识",
    ),
    (
        ("迪士尼", "米老鼠", "玲娜贝儿", "皮卡丘", "任天堂", "漫威", "奥特曼", "哆啦a梦", "hellokitty"),
        "请使用江岸历史风貌、原创或已授权素材",
    ),
    (
        ("人脸识别", "查身份证", "色情", "赌博", "暴力", "炸毁", "恶搞低俗", "<script", "javascript:"),
        "输入包含不规范用语，请围绕江岸老街文化风貌描述",
    ),
]


def _validate_pattern_topic(raw: str) -> str:
    topic = (raw or "").strip()
    if not topic:
        raise HTTPException(status_code=400, detail="请输入文创设计提示词（不能为空白内容）")
    if len(topic) > TOPIC_MAX_LEN:
        raise HTTPException(
            status_code=400,
            detail=f"提示词超长（当前 {len(topic)} 字，上限 {TOPIC_MAX_LEN} 字），请精简核心画面描述",
        )
    low = topic.lower()
    for words, reason in PROHIBITED_TOPIC_RULES:
        for w in words:
            if w in low:
                raise HTTPException(status_code=400, detail=f"内容需调整：{reason}")
    return topic


class RebuildPdfRequest(BaseModel):
    pattern_rel: str = Field(..., min_length=3, max_length=240)
    series_title: str = Field(..., min_length=1, max_length=60)
    product_key: Literal["postcard", "tote_bag", "fridge_magnet"] = "postcard"
    bleed_mm: float = Field(default=3.0, ge=2.0, le=8.0)
    material: str = Field(default="350g特种哑粉白卡", max_length=60)


class RegistryCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    order_id: str = Field(default="#25", max_length=20)
    generation_mode: Literal["ai_generated", "self_photographed", "public_domain", "vector_original"] = "ai_generated"
    model_or_tool: str = Field(default="墨以文创标识工具", max_length=120)
    source_materials: str = Field(..., min_length=1, max_length=300)
    license_name: str = Field(default="自有原创 / 公有领域", max_length=120)
    explicit_marked: bool = True
    implicit_marked: bool = True
    file_path: str = Field(default="manual-entry", max_length=300)
    sha256: str = Field(default="manual", max_length=64)


@app.get("/api/health")
def health() -> dict[str, object]:
    _, _, model_name = _llm_cfg()
    pstatus = probe_image_providers()
    return {
        "status": "ok",
        "port": 3051,
        "offline_ready": True,
        "llm_enabled": llm_enabled(),
        "llm_model": model_name,
        "ai_pattern_enabled": ai_pattern_enabled(),
        "image_provider": pstatus["active_provider"],
        "image_provider_label": pstatus["active_label"],
        "image_providers": pstatus["chain"],
        "cli_path": "bin/aigc-mark",
    }


@app.get("/api/patterns/providers")
def api_pattern_providers() -> dict[str, object]:
    return probe_image_providers()


@app.get("/api/thumb")
def api_thumb(p: str = Query(..., min_length=1, max_length=260), w: int = Query(default=960, ge=160, le=1600)) -> FileResponse:
    """Serve fast web-sized JPEG preview of large 300+ DPI print masters (keeps PDF prepress at full 3600px)."""
    rel = p.lstrip("/").replace("\\", "/")
    if ".." in rel.split("/"):
        raise HTTPException(status_code=400, detail="invalid path")
    src = (OUTPUTS_DIR / rel).resolve()
    try:
        src.relative_to(OUTPUTS_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="path outside outputs")
    if not src.is_file():
        raise HTTPException(status_code=404, detail="file not found")
    thumbs_dir = OUTPUTS_DIR / ".thumbs"
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    cache_key = f"{rel.replace('/', '__')}_{w}.jpg"
    dst = thumbs_dir / cache_key
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        with Image.open(src) as im:
            im = im.convert("RGB")
            if im.width > w:
                nh = max(1, int(im.height * w / im.width))
                im = im.resize((w, nh), Image.Resampling.LANCZOS)
            im.save(dst, format="JPEG", quality=86, optimize=True)
    return FileResponse(dst, media_type="image/jpeg")


@app.post("/api/aigc/inspect")
async def api_inspect(file: UploadFile = File(...), live_diagnosis: bool = Query(default=True)) -> dict[str, object]:
    suffix = Path(file.filename or "upload.png").suffix.lower() or ".png"
    if suffix not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(status_code=400, detail="仅支持 PNG / JPEG / WebP 图片文件")
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = Path(tmp.name)
    try:
        with Image.open(tmp_path) as im:
            w, h = im.size
            fmt = im.format or suffix.lstrip(".").upper()
        explicit = detect_explicit_mark(tmp_path)
        implicit = read_implicit_metadata(tmp_path)
        diagnosis = (
            diagnose_aigc_inspection(
                filename=file.filename or "upload.png",
                width=w,
                height=h,
                img_format=fmt,
                explicit=explicit,
                implicit=implicit,
            )
            if live_diagnosis
            else {"model": "skipped", "diagnosis": "", "risk_level": "unknown"}
        )
        return {
            "filename": file.filename,
            "width": w,
            "height": h,
            "format": fmt,
            "has_explicit_mark": explicit["has_explicit_mark"],
            "has_implicit_mark": implicit["has_implicit_mark"],
            "gb45438_compliant": implicit["gb45438_compliant"],
            "dual_mark_pass": bool(explicit["has_explicit_mark"] and implicit["has_implicit_mark"]),
            "explicit": explicit,
            "implicit": implicit,
            "llm_diagnosis": _sanitize_diagnosis(diagnosis),
        }
    finally:
        tmp_path.unlink(missing_ok=True)


def _inspect_temp_file(item: tuple[int, str, Path], live_diagnosis: bool = False) -> dict[str, object]:
    idx, orig_name, tmp_path = item
    try:
        with Image.open(tmp_path) as im:
            w, h = im.size
            fmt = im.format or tmp_path.suffix.lstrip(".").upper()
        explicit = detect_explicit_mark(tmp_path)
        implicit = read_implicit_metadata(tmp_path)
        has_exp = bool(explicit["has_explicit_mark"])
        has_imp = bool(implicit["has_implicit_mark"])
        diagnosis = (
            diagnose_aigc_inspection(
                filename=orig_name,
                width=w,
                height=h,
                img_format=fmt,
                explicit=explicit,
                implicit=implicit,
            )
            if live_diagnosis
            else {
                "model": "local-gb45438-engine",
                "diagnosis": (
                    "画面角标与文件内嵌标识信息均已检出，符合要求。"
                    if (has_exp and has_imp)
                    else "仅检出画面角标，建议补充文件内嵌标识信息。"
                    if has_exp
                    else "仅检出文件内嵌标识信息，建议补充画面角标。"
                    if has_imp
                    else "未检出 AI 生成标识（若属 AI 生成内容，请补充画面角标与文件内嵌信息）。"
                ),
                "risk_level": "low" if (has_exp and has_imp) else "medium",
            }
        )
        return {
            "index": idx,
            "filename": orig_name,
            "width": w,
            "height": h,
            "format": fmt,
            "has_explicit_mark": has_exp,
            "has_implicit_mark": has_imp,
            "gb45438_compliant": bool(implicit["gb45438_compliant"]),
            "dual_mark_pass": bool(has_exp and has_imp),
            "unmarked": bool(not has_exp and not has_imp),
            "explicit": explicit,
            "implicit": implicit,
            "llm_diagnosis": _sanitize_diagnosis(diagnosis),
        }
    finally:
        tmp_path.unlink(missing_ok=True)


@app.post("/api/aigc/inspect-batch")
async def api_inspect_batch(
    files: list[UploadFile] = File(...),
    live_diagnosis: bool = Query(default=False),
) -> dict[str, object]:
    """Batch inspection for up to 30 mixed images."""
    if not files:
        raise HTTPException(status_code=400, detail="请至少选择 1 张图片")
    if len(files) > 35:
        raise HTTPException(status_code=400, detail="单次批量自查最多支持 35 张图片")

    staged: list[tuple[int, str, Path]] = []
    for idx, f in enumerate(files):
        fname = f.filename or f"batch_{idx + 1}.png"
        suffix = Path(fname).suffix.lower() or ".png"
        if suffix not in (".png", ".jpg", ".jpeg", ".webp"):
            for _, _, p in staged:
                p.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=f"不支持的图片格式: {fname}")
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            shutil.copyfileobj(f.file, tmp)
            staged.append((idx, fname, Path(tmp.name)))

    workers = min(8, max(1, len(staged)))
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(lambda it: _inspect_temp_file(it, live_diagnosis=live_diagnosis), staged))

    results.sort(key=lambda r: int(r["index"]))  # type: ignore[arg-type]
    explicit_hits = sum(1 for r in results if r["has_explicit_mark"])
    implicit_hits = sum(1 for r in results if r["has_implicit_mark"])
    dual_pass = sum(1 for r in results if r["dual_mark_pass"])
    unmarked = sum(1 for r in results if r["unmarked"])
    return {
        "ok": True,
        "summary": {
            "total": len(results),
            "inspected": len(results),
            "explicit_hits": explicit_hits,
            "implicit_hits": implicit_hits,
            "dual_pass": dual_pass,
            "unmarked": unmarked,
        },
        "items": results,
    }


@app.post("/api/aigc/mark")
async def api_mark(
    file: UploadFile = File(...),
    producer: str = Form(default="江岸区墨以文化"),
    label: str = Form(default="AI生成 · 墨以文化"),
    position: Literal["br", "bl", "tr", "tl", "bc"] = Form(default="br"),
    model: str = Form(default="墨以文创标识工具"),
    source_materials: str = Form(default="自有原创 / 公有领域素材"),
    license_name: str = Form(default="自有授权 / CC0"),
    order_id: str = Form(default="#25"),
) -> dict[str, object]:
    suffix = Path(file.filename or "upload.png").suffix.lower() or ".png"
    if suffix not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(status_code=400, detail="仅支持 PNG / JPEG / WebP 图片文件")
    stem = Path(file.filename or "image").stem
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        shutil.copyfileobj(file.file, tmp)
        src_path = Path(tmp.name)
    from uuid import uuid4
    out_name = f"{uuid4().hex}_aigc_marked{suffix}"
    out_path = UPLOADS_DIR / out_name
    try:
        with Image.open(src_path) as raw:
            marked = add_explicit_mark(raw, label_text=label, position=position)
            rec = build_gb45438_record(producer=producer, model=model)
            final_rec = write_implicit_metadata(marked, out_path, rec, existing_source_path=src_path)
            w, h = marked.size
            fmt = suffix.lstrip(".").upper()

        readback = read_implicit_metadata(out_path)
        exp_check = detect_explicit_mark(out_path)
        diagnosis = diagnose_aigc_inspection(
            filename=out_name,
            width=w,
            height=h,
            img_format=fmt,
            explicit=exp_check,
            implicit=readback,
        )
        rel_out_path = _to_rel_output_path(out_path)
        reg = register_work(
            title=stem,
            file_path=rel_out_path,
            sha256=readback["sha256"],
            order_id=order_id,
            generation_mode="ai_generated",
            model_or_tool=model,
            source_materials=source_materials,
            license_name=license_name,
            explicit_marked=bool(exp_check.get('has_explicit_mark')),
            implicit_marked=readback["gb45438_compliant"],
        )
        return {
            "ok": True,
            "download_url": f"/outputs/marked_uploads/{out_name}",
            "aigc": final_rec,
            "readback_ok": readback["gb45438_compliant"],
            "channels": readback["channels"],
            "explicit_readback": exp_check,
            "llm_diagnosis": _sanitize_diagnosis(diagnosis),
            "registry": _sanitize_registry_item(reg),
        }
    finally:
        src_path.unlink(missing_ok=True)


@app.get("/api/registry")
def api_list_registry(order_id: str | None = Query(default=None)) -> dict[str, object]:
    rows = [_sanitize_registry_item(r) for r in list_works(order_id=order_id)]
    return {"count": len(rows), "items": rows}


@app.post("/api/registry")
def api_add_registry(req: RegistryCreate) -> dict[str, object]:
    row = register_work(
        title=req.title,
        file_path=_to_rel_output_path(req.file_path),
        sha256=req.sha256,
        order_id=req.order_id,
        generation_mode=req.generation_mode,
        model_or_tool=req.model_or_tool,
        source_materials=req.source_materials,
        license_name=req.license_name,
        explicit_marked=req.explicit_marked,
        implicit_marked=req.implicit_marked,
    )
    return {"ok": True, "item": _sanitize_registry_item(row)}


@app.get("/api/registry/export")
def api_export_registry(
    format: Literal["csv", "json", "md"] = Query(default="csv"),
    order_id: str | None = Query(default=None),
):
    content = export_registry(fmt=format, order_id=order_id)
    if format == "json":
        return PlainTextResponse(content, media_type="application/json; charset=utf-8")
    if format == "md":
        return PlainTextResponse(content, media_type="text/markdown; charset=utf-8")
    return PlainTextResponse(
        content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="saig-aigc-provenance-registry.csv"'},
    )


HISTORY_FILE = OUTPUTS_DIR / "topic_history.json"


def _load_topic_history() -> list[dict]:
    if not HISTORY_FILE.exists():
        return []
    try:
        data = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _sanitize_bundle_paths(bundle: dict) -> dict:
    out = dict(bundle or {})
    pats = []
    for p in out.get("patterns") or []:
        pc = dict(p)
        if "pattern_path" in pc:
            pc["pattern_path"] = _to_rel_output_path(str(pc["pattern_path"]))
        prods = []
        for pr in pc.get("products") or []:
            prc = dict(pr)
            if "pdf_path" in prc:
                prc["pdf_path"] = _to_rel_output_path(str(prc["pdf_path"]))
            prods.append(prc)
        pc["products"] = prods
        pats.append(pc)
    out["patterns"] = pats
    return out


def _save_topic_history(bundle: dict) -> None:
    import time as _t
    clean = _sanitize_bundle_paths(bundle)
    clean.setdefault("saved_at", _t.strftime("%Y-%m-%d %H:%M:%S"))
    hist = _load_topic_history()
    topic_key = f"{(clean.get('topic') or '').strip()}::{json.dumps(clean.get('params') or {}, sort_keys=True, ensure_ascii=False)}"
    kept = []
    for h in hist:
        hk = f"{(h.get('topic') or '').strip()}::{json.dumps(h.get('params') or {}, sort_keys=True, ensure_ascii=False)}"
        if hk != topic_key:
            kept.append(_sanitize_bundle_paths(h))
    kept.insert(0, clean)
    HISTORY_FILE.write_text(json.dumps(kept[:16], ensure_ascii=False, indent=2), encoding="utf-8")


@app.get("/api/patterns/history")
def api_patterns_history() -> dict[str, object]:
    return {"items": [_sanitize_bundle_paths(h) for h in _load_topic_history()]}


@app.get('/api/proof/pdf')
def check_print_file(name: str, product: Literal['postcard','tote_bag','fridge_magnet'], bleed: float | None = Query(None,ge=2,le=8)):
    from engine.proof import asset, measure_pdf
    try:
        return measure_pdf(asset('print_pdfs',name,'.pdf'),product,bleed)
    except Exception:
        return {'error': '无法核验印稿，请重新制作'}


@app.get('/api/proof/art')
def check_pattern_file(name: str):
    from engine.proof import asset, inspect_art
    try:
        return inspect_art(asset('patterns',name,'.png'))
    except Exception:
        return {'error': '原图暂时无法核验'}


@app.post("/api/patterns/rebuild-pdf")
def api_rebuild_pdf(req: RebuildPdfRequest) -> dict[str, object]:
    """Rebuild a print-ready PDF when the user edits series title, material or bleed size."""
    from engine.prepress import MaterialSpec, generate_print_pdf, render_pdf_preview_png, verify_print_pdf
    import time as _t

    src = (OUTPUTS_DIR / req.pattern_rel.lstrip("/")).resolve()
    if not src.exists() or OUTPUTS_DIR.resolve() not in src.parents:
        raise HTTPException(status_code=404, detail="图案源文件不存在")
    dims = {"postcard": (148.0, 100.0, "PC"), "tote_bag": (240.0, 280.0, "TB"), "fridge_magnet": (70.0, 50.0, "FM")}
    w_mm, h_mm, code = dims[req.product_key]
    mat_id = f"EDIT-{code}-{_t.time_ns()}"
    spec = MaterialSpec(
        material_id=mat_id,
        name=f"{req.series_title[:10]}_{code}",
        width_mm=w_mm,
        height_mm=h_mm,
        bleed_mm=req.bleed_mm,
        material=req.material,
        craft=f"自定义修改参数 · {req.bleed_mm}mm出血",
        qty=200,
        color_mode="CMYK",
        min_dpi=300.0,
    )
    pdfs_dir = OUTPUTS_DIR / "print_pdfs"
    previews_dir = OUTPUTS_DIR / "pdf_previews"
    pdfs_dir.mkdir(parents=True, exist_ok=True)
    previews_dir.mkdir(parents=True, exist_ok=True)
    pdf_info = generate_print_pdf(src, spec, pdfs_dir)
    verify = verify_print_pdf(pdf_info["output_path"], spec)
    prev_path = previews_dir / f"{mat_id}_preview.png"
    prev_path.write_bytes(render_pdf_preview_png(pdf_info["output_path"], max_side_px=840))
    return {
        "ok": True,
        "material_id": mat_id,
        "pdf_filename": pdf_info["output_filename"],
        "pdf_url": f"/outputs/print_pdfs/{pdf_info['output_filename']}",
        "pdf_preview_rel": f"pdf_previews/{prev_path.name}",
        "bleed_mm": req.bleed_mm,
        "material": req.material,
        "verify": verify,
    }


@app.post("/api/patterns/generate")
def api_generate_patterns(req: PatternGenRequest) -> dict[str, object]:
    import os
    topic = _validate_pattern_topic(req.topic)
    safe_style = req.style if req.style in ("auto", "woodcut", "watercolor", "cyan_gold", "brocade") else "auto"
    safe_aspect = req.aspect if req.aspect in ("3:2", "6:7", "7:5", "1:1") else "3:2"
    safe_count = max(1, min(4, int(req.count or 3)))
    if os.environ.get("SAIG_OFFLINE_EVAL") == "1" and not req.preferred_provider:
        bundle = generate_theme_bundle(custom_topic=topic, out_root=OUTPUTS_DIR)
        bundle["image_provider"] = "cc0_archival"
        bundle["image_provider_label"] = "预置高清素材（公有领域馆藏 + 江岸建筑套色）"
    else:
        try:
            bundle = generate_live_ai_bundle(
                topic=topic,
                out_root=OUTPUTS_DIR,
                preferred_provider=req.preferred_provider,
                count=safe_count,
                style=safe_style,
                aspect=safe_aspect,
                variant_of=(req.variant_of or "").strip() or None,
            )
        except Exception as exc:
            raise HTTPException(status_code=503, detail="AI 服务暂不可用，请稍后重试") from exc
    clean_bundle = _sanitize_bundle_paths(bundle)
    _save_topic_history(clean_bundle)
    return clean_bundle


@app.get("/api/patterns/presets")
def api_presets() -> dict[str, object]:
    cache_file = OUTPUTS_DIR / "presets_manifest.json"
    if cache_file.exists():
        try:
            data = json.loads(cache_file.read_text(encoding="utf-8"))
            if data.get("patterns"):
                first_rel = data["patterns"][0].get("pattern_rel", "")
                if first_rel and (OUTPUTS_DIR / first_rel).exists():
                    for item in data['patterns']:
                        match = _preset_versions.get(item.get('registry_work_id'))
                        if match:
                            item['registry_work_id'], item['sha256'] = match
                    return data
        except Exception:
            pass
    if ai_pattern_enabled():
        bundle = generate_live_ai_bundle(topic="江岸老街·巴公房子与黎黄陂路百年风貌", out_root=OUTPUTS_DIR)
    else:
        bundle = generate_theme_bundle(custom_topic=None, out_root=OUTPUTS_DIR)
    cache_file.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")
    return bundle


app.mount("/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs")
app.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(str(WEB_DIR / "index.html"))


if __name__ == "__main__":
    import argparse
    import os
    import uvicorn

    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3051")))
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)
