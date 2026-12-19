<p align="center"><img src="docs/icon.svg" width="64" alt=""></p>
<h1 align="center">江岸老街文创图案设计助手</h1>

输入一条街或一栋楼的名字，把三套图案放到明信片、帆布袋和冰箱贴上试一试，再带着尺寸稿和来源表去打样。

[▶ 在线体验](https://pattern.citygenius.top/?tab=patterns) · [🏠 数命平台总站](https://hub.citygenius.top/) · 演示视频：待补

## 对照赛题

### #22 · 要做什么

| 要求 | 实现方式 | 状态 |
| --- | --- | :---: |
| 输入主题（如黎黄陂路、巴公房子）出 3 套文创图案 | 主题页默认生成 3 套方案，可选风格与比例；离线演示使用馆藏纹样和本地建筑绘制。 | ✅ |
| 自动套到明信片、帆布袋、冰箱贴，出印刷尺寸稿 | 每套图案生成 3 种产品预览和带出血的 PDF，可修改材料、出血并重新排版。 | ✅ |
| 附素材来源表 | [素材来源与版权登记表](outputs/素材来源与版权登记表.md) 收录来源、许可和标识，可按 #22 筛选。 | ✅ |

### 验收标准

| 标准 | 分值 | 实测证据 |
| --- | ---: | --- |
| 图案能直接打样 | 35 | 离线运行 `tests/test_item51.py`：3 套图案、9 份 PDF 全部通过文件检查，尚未送厂打样。 |
| 3 种产品尺寸正确、带出血 | 25 | 明信片 148 × 100 mm，布袋印面 240 × 280 mm，冰箱贴 70 × 50 mm；每边出血分别为 3、5、3 mm。 |
| 素材来源表完整 | 20 | 测试验证来源表导出；[CSV](outputs/素材来源与版权登记表.csv) 可按作品编号核对。 |
| 说明完整 | 20 | 3 张母图均通过 AI 标识检查；下方可查看生成、改稿与印前检查。 |

### 试做一套明信片

选「巴公房子」，保留 3 套方案，打开明信片预览。将出血设为 3 mm，重新生成印稿；裁切后为 148 × 100 mm，含出血应为 154 × 106 mm。

## 架构

![江岸老街文创图案设计助手架构图](docs/architecture.png)

- 前端：`web/app.js` 提交主题，显示产品预览、历史和印前检测。
- 后端：FastAPI 的 `/api/patterns/generate` 调用图案引擎；Pillow 合成预览，ReportLab 生成 PDF，`engine/prepress.py` 核对尺寸。
- 存储：`outputs/` 保存图案、预览和印稿；SQLite 的 `data/aigc_registry.db` 保存素材登记。
- 文本：OpenDesign 默认用 `deepseek-v4.1-flash-eco` 策划主题和构图。
- 图像：可选 gflow 的 `nano3`、兼容接口默认的 `gemini-3.1-flash-image` 或自定义服务。本次验收仅使用本地馆藏方案。

[下载交互架构图](docs/architecture.html)（保存后用浏览器打开）

## 快速开始

使用 Python 3.12，在仓库根目录执行：

```bash
bash start.sh
```

打开 [本地工作台](http://127.0.0.1:3051/?tab=patterns)。端口可用 `PORT` 调整。

启动脚本自动创建虚拟环境并安装依赖。按 [.env.example](.env.example) 在本机配置 `.env`；离线演示启用 `SAIG_OFFLINE_EVAL` 并保留默认提供方。在线策划使用 `OPENDESIGN_API_KEY`，兼容生图服务使用 `IMAGE_API_BASE`、`IMAGE_API_KEY` 和 `IMAGE_MODEL`。在线生成可能消耗额度。

在独立测试副本运行 `.venv/bin/python tests/test_item51.py`，测试会重新生成样例和登记表。

## 目录结构

<details>
<summary>展开两层源码目录（省略依赖、缓存和构建产物）</summary>

```text
.
├── .env.example
├── .gitignore
├── Dockerfile
├── LICENSE
├── README.md
├── aigc_mark.py
├── bin/
│   └── aigc-mark
├── docker-compose.yml
├── docs/
│   ├── CLI-全队调用说明.md
│   ├── architecture.html
│   ├── architecture.png
│   ├── icon.svg
│   ├── images/
│   └── 一页说明.md
├── engine/
│   ├── __init__.py
│   ├── explicit_detector.py
│   ├── image_providers.py
│   ├── llm_auditor.py
│   ├── llm_patterns.py
│   ├── metadata_codec.py
│   ├── pattern_studio.py
│   ├── prepress.py
│   └── registry_db.py
├── outputs/
│   ├── mockups/
│   ├── patterns/
│   ├── pdf_previews/
│   ├── presets_manifest.json
│   ├── print_pdfs/
│   ├── 素材来源与版权登记表.csv
│   └── 素材来源与版权登记表.md
├── requirements.txt
├── server.py
├── start.bat
├── start.sh
├── tests/
│   ├── fixtures_20/
│   └── test_item51.py
└── web/
    ├── app.js
    ├── assets/
    ├── index.html
    ├── styles.css
    └── vendor/
```

</details>

## 合规与红线

- **只用自有或公有领域素材**：内置图案使用自绘建筑及带来源的公有领域馆藏纹样；新增素材须在登记表中核对许可。
- **AI 生成内容加标识**：母图含可见标识与文件元数据，`/api/proof/art` 提供检测。转存后应复核。
- **历史建筑表现要尊重原貌**：建筑图案保留清水红砖、山花和拱券窗等特征；主题提示约束原貌，印前仍需人工比对实景。

## 截图

![主题输入](docs/images/step1-blank.png)

![三套图案](docs/images/step2-generated-3sets.png)

![调整印稿](docs/images/step3-edit-rebuild-pdf.png)

![印前检查](docs/images/step4-prepress-admin.png)

![手机预览](docs/images/step6-mobile.png)
