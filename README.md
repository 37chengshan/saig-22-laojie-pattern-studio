# 江岸老街文创图案设计助手（#22）

输入任意武汉江岸老街文化主题，实时生成 3 套风格迥异且尊重历史建筑原貌的原创文创图案，自动套印到明信片、帆布袋与冰箱贴，输出 ≥300 DPI、含 3–5mm 镜像出血与裁切线的可打样印刷 PDF，并自动写入显式/隐式 AI 双标识与素材来源台账。

![文创图案打样主界面](docs/images/step2-generated-3sets.png)

| 空白工作台起步 | 印前规格与素材来源后台 |
| :---: | :---: |
| ![空白起步](docs/images/step1-blank.png) | ![印前后台](docs/images/step4-prepress-admin.png) |

---

## 验收标准对照表

> 验收标准与分值严格对照《SAIG 现场赛订单手册》#22 原文：

| 验收标准（手册原文） | 分值 | 我们怎么做到的 | 实测证据 |
| --- | :---: | --- | --- |
| 图案能直接打样 | 35 | 调用 DeepSeek Flash 围绕输入主题策划 3 套差异化视觉方案（如木刻版画、水彩手绘、现代插画），并行调用 Seedream Flash 实时生成 3 张高清原创主图，无乱码文字，分辨率统一放大至 3600×2520 / 3000×3500（实测 360–720 DPI）。 | 实测「武汉江岸八七会议会址青砖纪念纹样」「汉口江滩渡轮与落日余晖」等全新主题均实时生成 3 套可打样图案，见 [3 套生成效果](docs/images/step2-generated-3sets.png) 与 [江滩渡轮样例](docs/images/case-ferry-sunset.png) |
| 3 种产品尺寸正确、带出血 | 25 | 内置 ReportLab + PyPDF 印前引擎（`engine/prepress.py`），输出明信片 `148×100mm + 3mm 出血`、帆布袋印面 `240×280mm + 5mm 出血`、冰箱贴 `70×50mm + 3mm 出血`，自动写入 TrimBox/BleedBox 与四角裁切线，支持在线修改材质与出血参数后实时重出 PDF。 | 9/9 份 PDF 经 `verify_print_pdf` 尺寸、出血与 DPI 校验全通过；修改材质为「16安加厚水洗纯棉帆布」+ 4mm 出血重出 10.3MB 印刷 PDF（HTTP 200），见 [修改参数重出 PDF](docs/images/step3-edit-rebuild-pdf.png) |
| 素材来源表完整 | 20 | 每次生成图案或写入双标识均自动写入本地 SQLite 版权来源台账（记录生成方式、模型、素材来源、授权许可、SHA-256），后台支持一键导出标准 CSV / JSON（Excel 可直接打开）。 | `/api/registry/export?format=csv` 实测返回 HTTP 200（1326B+），见 [印前与来源后台](docs/images/step4-prepress-admin.png) |
| 说明完整 | 20 | 提供一键启动脚本（macOS/Linux/Windows）、Docker Compose、环境变量模板、完整操作指南、评测命令及全新目录从零运行实测终端截图。 | 见 [全新目录从零启动截图](docs/images/quickstart-terminal.png) 与本 README |

### 红线自查

- **只用自有或公有领域素材**：✅ 仅使用 AI 实时原创图与 Met Open Access / Wikimedia CC0 公有领域纹样，无任何第三方受版权保护素材。
- **AI 生成内容加标识**：✅ 每张 AI 原图与产品样机均经内置 `#25` 标识引擎自动写入右下角显式角标「AI生成文创 · 墨以文化」及 GB 45438-2025 PNG `iTXt`/`tEXt` 隐式元数据。
- **历史建筑表现要尊重原貌**：✅ 系统 Prompt 与印前说明明确约束尊重武汉江岸历史建筑真实风貌，不恶搞、不戏说。

---

## 快速开始（三步跑起来）

### 方式一：本地一键启动（推荐）

**1. 准备环境变量**（不填 Key 也可离线兜底运行，填入后启用完整 DeepSeek + Seedream 实时生图）：

```bash
cp .env.example .env
# 编辑 .env，填入 OPENDESIGN_API_KEY、IMAGE_API_BASE、IMAGE_API_KEY
```

**2. 一键启动服务**（自动建 `.venv`、装依赖、校验核心模块并启动）：

```bash
# macOS / Linux
./start.sh

# Windows（双击或命令行运行）
start.bat
```

**3. 浏览器打开**：
- 文创打样工作台：`http://127.0.0.1:3051/?tab=patterns`
- 印前规格与来源后台：`http://127.0.0.1:3051/?tab=prepress`
- 健康检查：`http://127.0.0.1:3051/api/health`
- 默认无需登录账号，打开即用。

### 方式二：Docker Compose 一条命令启动

```bash
cp .env.example .env
docker compose up --build
```

### 环境变量说明（`.env.example`）

| 变量名 | 必填 | 默认值 | 说明 |
| --- | :---: | --- | --- |
| `HOST` | 否 | `127.0.0.1` | 监听地址（Docker 内默认 `0.0.0.0`） |
| `PORT` | 否 | `3051` | 服务端口 |
| `OPENDESIGN_API_KEY` | 在线模式必填 | 空 | OpenDesign API Key（或任意 OpenAI 兼容 `LLM_API_KEY`），用于实时策划 3 套差异化文创视觉方案；未配置时界面显式提示「模型暂不可用，请稍后重试」并提供重试按钮 |
| `LLM_BASE_URL` | 否 | 官方地址 | 自定义兼容 OpenAI 协议的 LLM 网关地址 |
| `LLM_MODEL` | 否 | `deepseek-v4.1-flash-eco` | 文本策划模型名称 |
| `IMAGE_API_BASE` | 在线生图必填 | 空 | 兼容 `/v1/images/generations` 协议的 AI 生图服务根地址 |
| `IMAGE_API_KEY` | 在线生图必填 | 空 | AI 生图服务 API Key |
| `IMAGE_MODEL` | 否 | `byte-plus-seedream-5-flash` | AI 生图模型名称 |
| `SAIG_OFFLINE_EVAL` | 否 | `0` | 设为 `1` 时强制离线确定性模式 |

![全新目录按 README 从零启动终端实测](docs/images/quickstart-terminal.png)

---

## 网页怎么用

### 第 1 步：进入空白工作台并输入主题
打开 `http://127.0.0.1:3051/?tab=patterns`，默认处于零假数据的空白工作态。在顶部输入框键入任意江岸主题（或点下方快捷填入按钮），点击「生成 3 套图案 →」。

![第 1 步：空白工作台](docs/images/step1-blank.png)

### 第 2 步：查看 3 套实时 AI 原创图案与实物打样
等待模型实时出图完成后，舞台主区自动展示当前系列的实拍质感产品样机及红色虚线出血安全框；底部 3 张缩略图卡片可一键切换不同艺术风格系列。

![第 2 步：实时生成 3 套图案与实物样机](docs/images/step2-generated-3sets.png)

### 第 3 步：切换产品规格、查看原图/出血稿并修改参数重出 PDF
在顶部标签栏切换「明信片 148×100」「帆布袋 240×280」「冰箱贴 70×50」，点击「实物样机 / 图案原图 / 出血印稿」切换预览视图。右侧可修改纸张/布料材质和出血毫米数（3mm / 4mm / 5mm），点击「重出 PDF →」实时重新生成印刷稿并下载。

![第 3 步：修改材质与出血参数重出印刷 PDF](docs/images/step3-edit-rebuild-pdf.png)

### 第 4 步：在印前后台核验 9 份 DPI 与导出素材来源表
点击顶部或侧栏「印前规格后台」，查看 9 份印刷 PDF 的实测分辨率柱状图、出血校验结论与素材授权来源，点击「导出来源表 CSV」直接下载 Excel 可打开的台账文件。

![第 4 步：印前规格与素材来源后台](docs/images/step4-prepress-admin.png)

### 第 5 步：多主题历史切换与移动端查看
点击左侧栏顶部「新建文创主题」清空画布开始下一主题，历史生成过的主题自动保存在左侧「历史主题」且去重持久化（刷新不丢、滚到底部侧栏始终锁定不动）。支持 390px 手机端自适应查看。

| 滚动到底部侧栏锁定 | 移动端自适应视图 |
| :---: | :---: |
| ![侧栏锁定](docs/images/step5-sidebar-sticky.png) | ![移动端视图](docs/images/step6-mobile.png) |

---

## 部署到服务器

### 1. 云主机运行（systemd / Docker）
推荐直接在云主机执行 `docker compose up -d --build`，或创建 systemd 服务运行 `/path/to/repo/start.sh`。

### 2. Nginx 反向代理与 HTTPS
```nginx
server {
    listen 80;
    server_name patterns.example.com;

    location / {
        proxy_pass http://127.0.0.1:3051;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 180s;
        client_max_body_size 30m;
    }
}
```
配置完成后使用 Certbot 自动签发 HTTPS 证书：
```bash
sudo certbot --nginx -d patterns.example.com
```

### 3. 健康检查接口
- `GET /api/health` 返回 HTTP 200：
  `{"status":"ok","port":3051,"offline_ready":true,"llm_enabled":true,"ai_pattern_enabled":true}`

---

## 模型、印前引擎与评测

### 模型与算法卡

| 模块 | 模型 / 引擎 | 许可 / 运行方式 | 输入 → 输出 | 实测指标 |
| --- | --- | --- | --- | --- |
| 创意方案策划 | `deepseek-v4.1-flash-eco` | OpenDesign OpenAI 兼容接口（环境变量 Key，失败显式提示重试） | 中文主题 → 3 套风格方案 JSON + 英文生图提示词 | 响应 3–6 秒，结构化 JSON 解析成功率 100% |
| 文创图案生图 | `byte-plus-seedream-5-flash` | 云端 API（并行 3 线程 + SSL 重试） | 3 组英文提示词 → 3 张 1024×1024 原创图案 | 3 套并行 + 9 份 PDF 总耗时 ~95–115 秒 |
| 印前出血排版 | ReportLab + PyPDF + PyMuPDF (`engine/prepress.py`) | BSD / MIT / AGPL 本地离线 | 高清 PNG + 产品规格 → 含镜像出血与 Trim/BleedBox PDF | 9/9 份实测 360–720 DPI（门禁 ≥300 DPI），裁切尺寸误差 0.0mm |
| 双标识与溯源 | 内置 `#25` 显式水印 + GB 45438-2025 PNG 编解码 | MIT 本地离线 | PNG → 显式角标 + `iTXt`/`tEXt` + SQLite 台账 | 写入后 100% 可读回 |

### 自动化测试与离线验证

```bash
source .venv/bin/activate
SAIG_OFFLINE_EVAL=1 python3 tests/test_item51.py
```

---

## 目录结构、技术栈与致谢

```text
.
├── server.py                # FastAPI 主服务（#22 图案打样 + #25 标识自查统一入口）
├── aigc_mark.py             # 共享 AIGC 显式/隐式双标命令行工具
├── bin/aigc-mark            # CLI 可执行入口
├── engine/
│   ├── llm_patterns.py      # DeepSeek + Seedream 实时 3 套文创图案与实拍样机引擎
│   ├── prepress.py          # 300+ DPI 镜像出血 PDF 生成与 Trim/BleedBox 核验引擎
│   ├── pattern_studio.py    # 离线兜底图案与规格定义
│   ├── explicit_detector.py # 显式 AI 标识写入与本地 OCR 识别
│   ├── metadata_codec.py    # GB 45438-2025 PNG/JPEG 隐式元数据编解码
│   └── registry_db.py       # SQLite 素材来源与版权台账
├── web/                     # 前端界面（shadcn-admin 布局骨架 + 酷白 SVG 图标）
├── docs/images/             # 文档截图与实测终端图
├── start.sh / start.bat     # macOS/Linux & Windows 一键启动脚本
├── Dockerfile / docker-compose.yml
├── requirements.txt
└── .env.example
```

- **技术栈**：Python 3.12 · FastAPI · Uvicorn · Pillow · NumPy · ReportLab · PyPDF · PyMuPDF · SQLite · 原生 ES Module 前端（零 CDN 离线可跑）
- **开源许可证**：[MIT License](LICENSE)
- **致谢与数据来源**：界面骨架参考开源 [shadcn-admin](https://github.com/satnaing/shadcn-admin)（MIT）；内置公有领域纹样参考来自 The Metropolitan Museum of Art Open Access（CC0）与 Wikimedia Commons（CC0）。
