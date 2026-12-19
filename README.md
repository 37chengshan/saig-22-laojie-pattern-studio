<p align="center"><img src="docs/icon.svg" width="64" alt=""></p>
<h1 align="center">江岸老街文创图案设计助手</h1>

[打开设计工具](https://pattern.citygenius.top/?tab=patterns) · [数命平台总站](https://hub.citygenius.top/) · [演示视频](https://c.wss.ink/f/z3mcfs26lhi)（有效至 2026 年 12 月 26 日） · [架构图](docs/architecture.png)

![江岸老街文创图案设计助手架构图](docs/architecture.png)

## 多人同时访问

生成历史和素材登记表由多人共享，相同主题和参数的新稿会替换历史列表中的旧记录。请用不同的主题名，错开生成时间，完成后及时下载印稿，不要上传私密素材。

## 图案与印刷稿

输入街区、建筑名称和配色，默认生成三套图案。随附的[图案原稿](outputs/patterns/)分别取材于巴公房子的红砖转角、黎黄陂路的街景和平和打包厂的工业建筑。

每套图案分别用于明信片、帆布袋和冰箱贴，共有 [9 张样机预览](outputs/mockups/) 和 [9 份 PDF 印刷稿](outputs/print_pdfs/)。可在「印刷设置」里修改材质和出血宽度，再生成印稿。下表单位为毫米。

| 产品 | 成品或印面 | 每边出血 | 含出血尺寸 |
| --- | --- | --- | --- |
| 明信片 | 148 × 100 | 3 | 154 × 106 |
| 帆布袋印面 | 240 × 280 | 5 | 250 × 290 |
| 冰箱贴 | 70 × 50 | 3 | 76 × 56 |

## 素材来源

[素材来源与版权登记表](outputs/素材来源与版权登记表.md)按作品编号列出素材出处、许可和标识，也可[下载 CSV](outputs/素材来源与版权登记表.csv)。示例采用自绘建筑和公有领域馆藏纹样，生成图案带有可见标识和文件元数据。制作新稿时，请选用自有或公有领域素材，并对照实景确认建筑细节。

## 架构

- 前端：`web/app.js` 提交主题，显示产品预览、历史和印前检测。
- 后端：FastAPI 的 `/api/patterns/generate` 调用图案引擎；Pillow 合成预览，ReportLab 生成 PDF，`engine/prepress.py` 核对尺寸。
- 存储：`outputs/` 保存图案、预览和印稿；SQLite 的 `data/aigc_registry.db` 保存素材登记。
- 文本：OpenDesign 默认用 `deepseek-v4.1-flash-eco` 策划主题和构图。
- 图像：可选 gflow 的 `nano3`、兼容接口默认的 `gemini-3.1-flash-image` 或自定义服务。离线模式使用预置建筑与馆藏纹样。

[下载交互架构图](docs/architecture.html)（保存后用浏览器打开）

## 快速开始

使用 Python 3.12，在仓库根目录执行：

```bash
bash start.sh
```

打开 [本地工作台](http://127.0.0.1:3051/?tab=patterns)。端口可用 `PORT` 调整。

启动脚本自动创建虚拟环境并安装依赖。按 [.env.example](.env.example) 在本机配置 `.env`；离线演示设 `SAIG_OFFLINE_EVAL=1` 并保留默认提供方。在线策划使用 `OPENDESIGN_API_KEY`，兼容生图服务使用 `IMAGE_API_BASE`、`IMAGE_API_KEY` 和 `IMAGE_MODEL`。在线生成可能消耗额度。

在虚拟环境中运行 `python -m pip install -r requirements-dev.txt` 后，可用 `pytest` 运行单元测试，用 `ruff check .` 检查代码。

在独立测试副本运行 `.venv/bin/python tests/test_item51.py`，测试会重新生成样例和登记表。

[网页](web/) · [接口](server.py) · [图案与印刷](engine/) · [测试](tests/)

## 截图

![主题输入](docs/images/press-01.png)

![三套样机](docs/images/press-02.png)

![九份印稿](docs/images/press-03.png)

![素材来源](docs/images/press-04.png)

![制作与预览](docs/images/press-05.png)
