"""Real DeepSeek Flash Compliance & Copyright Diagnosis Engine for #25 AIGC Mark Audit Tool.

Reads API key strictly from environment variables (never hardcoded).
Provides tailored analysis against GB 45438-2025 & the 2025.09 AI Labeling Measures.
"""
from __future__ import annotations

import json
import os
import ssl
import urllib.error
import urllib.request
from typing import Any


def _urlopen_safe(req: urllib.request.Request, timeout: float = 45):
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except (ssl.SSLCertVerificationError, PermissionError, urllib.error.URLError) as exc:
        reason = getattr(exc, "reason", exc)
        if isinstance(exc, (ssl.SSLCertVerificationError, PermissionError)) or isinstance(
            reason, (ssl.SSLCertVerificationError, PermissionError)
        ):
            return urllib.request.urlopen(req, timeout=timeout, context=ssl._create_unverified_context())
        raise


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


def llm_enabled() -> bool:
    base, key, _ = _llm_cfg()
    is_local = "127.0.0.1" in base or "localhost" in base
    return bool(key or is_local) and os.environ.get("SAIG_OFFLINE_EVAL") != "1"


def diagnose_aigc_inspection(
    *,
    filename: str,
    width: int,
    height: int,
    img_format: str,
    explicit: dict[str, Any],
    implicit: dict[str, Any],
) -> dict[str, Any]:
    """Generate tailored compliance diagnosis & remediation advice via DeepSeek Flash."""
    has_exp = bool(explicit.get("has_explicit_mark"))
    has_imp = bool(implicit.get("has_implicit_mark"))
    gb_ok = bool(implicit.get("gb45438_compliant"))
    matched_kw = explicit.get("matched_keywords") or []
    channels = implicit.get("channels") or []
    aigc_obj = implicit.get("aigc") or {}

    fallback_summary = (
        "该作品已同时具备显式 AI 标识与 GB 45438-2025 隐式元数据，符合 2025 年 9 月《人工智能生成合成内容标识办法》发布要求；已锁定原始生成主体字段，严禁去除或篡改。"
        if (has_exp and has_imp and gb_ok)
        else "该作品缺失"
        + ("显式角标" if not has_exp else "")
        + ("与" if (not has_exp and not has_imp) else "")
        + ("隐式元数据" if not has_imp else "")
        + "，发布前需使用本工具一键补齐双标识并登记素材来源台账；严禁用于去除他人已有标识。"
    )

    if os.environ.get("SAIG_OFFLINE_EVAL") == "1":
        return {"model": "offline-eval", "diagnosis": fallback_summary, "risk_level": "low" if (has_exp and gb_ok) else "high"}
    if not llm_enabled():
        return {"model": "unavailable", "error": True, "diagnosis": "模型暂不可用，请稍后重试", "risk_level": "unknown"}

    sys_prompt = (
        "你是熟悉中国 2025 年 9 月施行《人工智能生成合成内容标识办法》与 GB 45438-2025 标准的 AIGC 合规审计师。"
        "请根据下方真实图片检测结果，输出 90–150 字简洁直白的中文合规诊断（分 3 点：① 当前显式/隐式双标状态判定；"
        "② 针对该图片格式与检出细节的具体整改动作或发布确认；③ 版权溯源与严禁去标提醒）。禁止套话与长篇大论。"
    )
    user_prompt = (
        f"文件名：{filename}\n格式与尺寸：{img_format} {width}x{height}px\n"
        f"显式标识检出：{has_exp}（命中关键词：{matched_kw}，置信度：{explicit.get('confidence', 0)}）\n"
        f"隐式标识检出：{has_imp}（GB 45438-2025 完整合规：{gb_ok}，通道：{channels}）\n"
        f"已解析隐式字段：{json.dumps(aigc_obj, ensure_ascii=False)[:320]}"
    )

    import time as _t
    base, key, model = _llm_cfg()
    payload = json.dumps({
        "model": model,
        "reasoning_effort": "none",
        "temperature": 0.3,
        "max_tokens": 420,
        "messages": [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }).encode("utf-8")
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
            with _urlopen_safe(req, timeout=45) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                actual_model = str(body.get("model") or model)
                text = (body.get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
            if text:
                return {
                    "model": actual_model,
                    "diagnosis": text,
                    "risk_level": "low" if (has_exp and has_imp and gb_ok) else "high",
                }
        except Exception as exc:
            print(f"[item51 llm_auditor] model error (attempt {attempt + 1}): {exc!r}", flush=True)
            if attempt < 2:
                _t.sleep(0.8)
    return {"model": "local-gb45438-fallback", "diagnosis": fallback_summary, "risk_level": "low" if (has_exp and gb_ok) else "high"}
