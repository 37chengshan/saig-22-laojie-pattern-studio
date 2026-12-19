"""SQLite provenance & copyright registry for #25 and #22."""
from __future__ import annotations

import csv
import io
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
REGISTRY_DB = DATA_DIR / "aigc_registry.db"


def _clean_rel_path(raw_path: str | Path) -> str:
    s = str(raw_path or "").replace("\\", "/").strip()
    if not s:
        return ""
    try:
        p = Path(s).resolve()
        if BASE_DIR.resolve() in p.parents:
            return p.relative_to(BASE_DIR.resolve()).as_posix()
    except Exception:
        pass
    for marker in ("/outputs/", "/tests/"):
        if marker in s:
            return marker.lstrip("/") + s.split(marker, 1)[1].lstrip("/")
    if s.startswith("/Users/"):
        return "outputs/marked_uploads/" + Path(s).name
    return s


def _conn(db_path: Path = REGISTRY_DB) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def init_registry(db_path: Path = REGISTRY_DB) -> None:
    conn = _conn(db_path)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS works_registry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            work_id TEXT UNIQUE NOT NULL,
            order_id TEXT NOT NULL,
            title TEXT NOT NULL,
            file_path TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            generation_mode TEXT NOT NULL,
            model_or_tool TEXT NOT NULL,
            source_materials TEXT NOT NULL,
            license TEXT NOT NULL,
            explicit_marked INTEGER NOT NULL,
            implicit_marked INTEGER NOT NULL,
            compliance_status TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    dirty = conn.execute("SELECT id, file_path FROM works_registry WHERE file_path LIKE '/Users/%'").fetchall()
    for row in dirty:
        conn.execute("UPDATE works_registry SET file_path = ? WHERE id = ?", (_clean_rel_path(row["file_path"]), row["id"]))
    conn.commit()
    conn.close()


def register_work(
    *,
    title: str,
    file_path: str,
    sha256: str,
    order_id: str = "#25",
    generation_mode: str = "ai_generated",
    model_or_tool: str = "SAIG-AIGC-Tool",
    source_materials: str = "自有原创 / 公有领域历史建筑资料",
    license_name: str = "自有授权 / 公有领域 (CC0/自有)",
    explicit_marked: bool = True,
    implicit_marked: bool = True,
    work_id: str | None = None,
    db_path: Path = REGISTRY_DB,
) -> dict[str, Any]:
    init_registry(db_path)
    wid = work_id or f"WK-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    now = datetime.now(timezone.utc).isoformat()
    file_path = _clean_rel_path(file_path)
    if generation_mode == "ai_generated":
        status = "PASS" if (explicit_marked and implicit_marked) else "ACTION_REQUIRED"
    else:
        status = "PASS"

    conn = _conn(db_path)
    conn.execute(
        """
        INSERT INTO works_registry (
            work_id, order_id, title, file_path, sha256, generation_mode,
            model_or_tool, source_materials, license, explicit_marked,
            implicit_marked, compliance_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(work_id) DO UPDATE SET
            file_path=excluded.file_path,
            sha256=excluded.sha256,
            explicit_marked=excluded.explicit_marked,
            implicit_marked=excluded.implicit_marked,
            compliance_status=excluded.compliance_status
        """,
        (
            wid,
            order_id,
            title,
            file_path,
            sha256,
            generation_mode,
            model_or_tool,
            source_materials,
            license_name,
            1 if explicit_marked else 0,
            1 if implicit_marked else 0,
            status,
            now,
        ),
    )
    conn.commit()
    row = dict(conn.execute("SELECT * FROM works_registry WHERE work_id = ?", (wid,)).fetchone())
    conn.close()
    return row


def list_works(order_id: str | None = None, db_path: Path = REGISTRY_DB) -> list[dict[str, Any]]:
    init_registry(db_path)
    conn = _conn(db_path)
    if order_id:
        rows = conn.execute("SELECT * FROM works_registry WHERE order_id = ? ORDER BY id DESC", (order_id,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM works_registry ORDER BY id DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def export_registry(fmt: str = "csv", order_id: str | None = None, db_path: Path = REGISTRY_DB) -> str:
    rows = list_works(order_id=order_id, db_path=db_path)
    fields = [
        "work_id",
        "order_id",
        "title",
        "generation_mode",
        "model_or_tool",
        "source_materials",
        "license",
        "explicit_marked",
        "implicit_marked",
        "compliance_status",
        "sha256",
        "file_path",
        "created_at",
    ]
    if fmt == "json":
        return json.dumps({"count": len(rows), "items": rows}, ensure_ascii=False, indent=2)
    if fmt == "md":
        lines = [
            "# 作品素材来源与 AIGC 合规登记表",
            "",
            "| 编号 | 订单 | 作品名称 | 创作方式 | 工具/模型 | 素材来源 | 许可协议 | 显式标识 | 隐式标识 | 合规状态 |",
            "|---|---|---|---|---|---|---|---|---|---|",
        ]
        for r in rows:
            lines.append(
                f"| {r['work_id']} | {r['order_id']} | {r['title']} | {r['generation_mode']} | {r['model_or_tool']} | "
                f"{r['source_materials']} | {r['license']} | {'是' if r['explicit_marked'] else '否'} | "
                f"{'是' if r['implicit_marked'] else '否'} | {r['compliance_status']} |"
            )
        return "\n".join(lines) + "\n"

    # CSV with UTF-8 BOM for clean Excel opening
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return buf.getvalue()
