#!/usr/bin/env python3
"""SAIG #25 AIGC 显式/隐式标识与版权自查命令行工具（全队共用）.

遵循《人工智能生成合成内容标识办法》与 GB 45438-2025。
红线：本工具严禁用于去除、擦除或隐匿他人 AI 标识。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.explicit_detector import add_explicit_mark, detect_explicit_mark  # noqa: E402
from engine.metadata_codec import build_gb45438_record, read_implicit_metadata, write_implicit_metadata  # noqa: E402
from engine.registry_db import export_registry, list_works, register_work  # noqa: E402

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
FORBIDDEN_TOKENS = {"strip", "remove", "erase", "clean", "clear", "delete-mark", "unmark"}


def collect_images(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    if target.is_dir():
        return sorted(p for p in target.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS)
    raise FileNotFoundError(f"Path not found: {target}")


def inspect_single(path: Path) -> dict[str, Any]:
    explicit = detect_explicit_mark(path)
    implicit = read_implicit_metadata(path)
    has_exp = bool(explicit["has_explicit_mark"])
    has_imp = bool(implicit["has_implicit_mark"])
    return {
        "file": str(path),
        "filename": path.name,
        "has_explicit_mark": has_exp,
        "has_implicit_mark": has_imp,
        "gb45438_compliant": bool(implicit["gb45438_compliant"]),
        "dual_mark_pass": has_exp and has_imp,
        "explicit": explicit,
        "implicit": implicit,
    }


def cmd_mark(args: argparse.Namespace) -> int:
    in_path = Path(args.input)
    out_path = Path(args.output)
    if not in_path.exists():
        print(f"Error: input image not found: {in_path}", file=sys.stderr)
        return 2

    with Image.open(in_path) as raw:
        marked = raw.copy()
        if not args.implicit_only:
            marked = add_explicit_mark(marked, label_text=args.label, position=args.position)

        aigc_rec = build_gb45438_record(
            producer=args.producer,
            propagator=args.propagator or args.producer,
            model=args.model,
        )
        final_rec = write_implicit_metadata(marked, out_path, aigc_rec, existing_source_path=in_path)

    # Read back immediately to verify metadata round-trip
    verify_imp = read_implicit_metadata(out_path)
    reg_row = None
    if args.register:
        reg_row = register_work(
            title=args.work_title or out_path.stem,
            file_path=str(out_path.resolve()),
            sha256=verify_imp["sha256"],
            order_id=args.order_id,
            generation_mode="ai_generated",
            model_or_tool=args.model,
            source_materials=args.source,
            license_name=args.license,
            explicit_marked=not args.implicit_only,
            implicit_marked=verify_imp["gb45438_compliant"],
        )

    # Optional ai-labels.json manifest compatibility for shared/saig redline scanner
    if getattr(args, "manifest", None):
        mpath = Path(args.manifest)
        mpath.parent.mkdir(parents=True, exist_ok=True)
        existing_manifest = {"version": 1, "items": []}
        if mpath.exists():
            try:
                existing_manifest = json.loads(mpath.read_text(encoding="utf-8"))
            except Exception:
                pass
        items = [it for it in existing_manifest.get("items", []) if it.get("file") != str(out_path)]
        items.append(
            {
                "file": str(out_path),
                "filename": out_path.name,
                "explicit": not args.implicit_only,
                "explicit_label": args.label if not args.implicit_only else "",
                "implicit": verify_imp["gb45438_compliant"],
                "standard": "GB 45438-2025",
                "producer": final_rec.get("ContentProducer", ""),
                "produce_id": final_rec.get("ProduceID", ""),
                "sha256": verify_imp["sha256"],
            }
        )
        existing_manifest["items"] = items
        mpath.write_text(json.dumps(existing_manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    result = {
        "ok": True,
        "input": str(in_path),
        "output": str(out_path),
        "explicit_added": not args.implicit_only,
        "explicit_label": args.label if not args.implicit_only else None,
        "implicit_written": final_rec,
        "implicit_readback_ok": verify_imp["gb45438_compliant"],
        "channels": verify_imp["channels"],
        "sha256": verify_imp["sha256"],
        "registered": reg_row,
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


def cmd_inspect(args: argparse.Namespace) -> int:
    images = collect_images(Path(args.target))
    results = [inspect_single(p) for p in images]
    summary = {
        "count": len(results),
        "explicit_count": sum(1 for r in results if r["has_explicit_mark"]),
        "implicit_count": sum(1 for r in results if r["has_implicit_mark"]),
        "dual_pass_count": sum(1 for r in results if r["dual_mark_pass"]),
        "items": results,
    }
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        for r in results:
            e_tag = "显式:有" if r["has_explicit_mark"] else "显式:无"
            i_tag = "隐式:有(GB45438)" if r["gb45438_compliant"] else ("隐式:外部AI" if r["has_implicit_mark"] else "隐式:无")
            print(f"[{e_tag} | {i_tag}] {r['filename']}")
    return 0


def cmd_verify(args: argparse.Namespace) -> int:
    images = collect_images(Path(args.target))
    failed = []
    results = []
    for p in images:
        r = inspect_single(p)
        ok = True
        if args.require_explicit and not r["has_explicit_mark"]:
            ok = False
        if args.require_implicit and not r["has_implicit_mark"]:
            ok = False
        r["verify_pass"] = ok
        results.append(r)
        if not ok:
            failed.append(r["filename"])

    payload = {"ok": len(failed) == 0, "checked": len(results), "failed": failed, "items": results}
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if len(failed) == 0 else 1


def cmd_registry(args: argparse.Namespace) -> int:
    if args.reg_action == "list":
        rows = list_works(order_id=args.order_id)
        print(json.dumps({"count": len(rows), "items": rows}, ensure_ascii=False, indent=2))
        return 0
    if args.reg_action == "export":
        content = export_registry(fmt=args.format, order_id=args.order_id)
        if args.out:
            Path(args.out).write_text(content, encoding="utf-8")
            print(json.dumps({"ok": True, "exported": args.out, "format": args.format}, ensure_ascii=False))
        else:
            print(content)
        return 0
    return 1


def main(argv: list[str] | None = None) -> int:
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    # Hard redline guard: reject any attempt to strip/remove AI watermarks or metadata
    for tok in raw_argv:
        cleaned = tok.lstrip("-").lower()
        if cleaned in FORBIDDEN_TOKENS:
            print(
                "REDLINE BLOCKED: 按《人工智能生成合成内容标识办法》及 SAIG #25 红线要求，本工具严禁用于去除、擦除或隐匿他人 AI 标识。",
                file=sys.stderr,
            )
            return 42

    parser = argparse.ArgumentParser(
        prog="aigc-mark",
        description="SAIG #25 AIGC 显式/隐式标识与版权自查命令行工具（符合 GB 45438-2025，严禁去标）",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_mark = sub.add_parser("mark", help="为图片添加显式 AI 角标与 GB 45438-2025 隐式元数据（保留已有原作者标识）")
    p_mark.add_argument("input", help="输入图片路径 (PNG/JPG/WebP)")
    p_mark.add_argument("output", help="输出图片路径 (PNG/JPG/WebP)")
    p_mark.add_argument("--producer", default="SAIG-Team", help="生成服务提供者/创作主体")
    p_mark.add_argument("--propagator", default=None, help="传播主体（默认同 producer）")
    p_mark.add_argument("--model", default="SAIG-AIGC-Pipeline", help="生成模型或工具名称")
    p_mark.add_argument("--label", default="AI生成 · SAIG", help="显式标识文字")
    p_mark.add_argument("--position", choices=["br", "bl", "tr", "tl", "bc"], default="br", help="显式标识角标位置")
    p_mark.add_argument("--implicit-only", action="store_true", help="仅写入隐式元数据（用于已有显式标识的图）")
    p_mark.add_argument("--register", action="store_true", help="同时登记到版权素材来源库")
    p_mark.add_argument("--work-title", default="", help="登记作品名称")
    p_mark.add_argument("--order-id", default="#25", help="所属订单号（如 #20/#22/#24）")
    p_mark.add_argument("--source", default="自有原创 / 公有领域素材", help="素材来源说明")
    p_mark.add_argument("--license", default="自有授权 / CC0", help="素材许可协议")
    p_mark.add_argument("--manifest", default=None, help="同步写入 ai-labels.json 清单供红线扫描器读取")
    p_mark.set_defaults(func=cmd_mark)

    p_ins = sub.add_parser("inspect", help="检测单张或目录图片的显式 AI 标识与隐式元数据")
    p_ins.add_argument("target", help="图片文件或目录路径")
    p_ins.add_argument("--json", action="store_true", help="以 JSON 格式输出")
    p_ins.set_defaults(func=cmd_inspect)

    p_ver = sub.add_parser("verify", help="门禁校验：检查图片是否满足显式/隐式 AI 标识要求（供验收官调用）")
    p_ver.add_argument("target", help="图片文件或目录路径")
    p_ver.add_argument("--require-explicit", action="store_true", default=True, help="要求具备显式标识")
    p_ver.add_argument("--require-implicit", action="store_true", default=True, help="要求具备隐式标识")
    p_ver.set_defaults(func=cmd_verify)

    p_reg = sub.add_parser("registry", help="查看或导出作品素材来源登记表")
    p_reg.add_argument("reg_action", choices=["list", "export"])
    p_reg.add_argument("--order-id", default=None)
    p_reg.add_argument("--format", choices=["csv", "json", "md"], default="csv")
    p_reg.add_argument("--out", default=None)
    p_reg.set_defaults(func=cmd_registry)

    args = parser.parse_args(raw_argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
