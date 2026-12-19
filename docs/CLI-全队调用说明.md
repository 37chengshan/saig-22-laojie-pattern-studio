# SAIG 全队共用 #25 AIGC 显式/隐式标识命令行工具调用说明

> 路径：`./`
> 依据：《人工智能生成合成内容标识办法》与强制国标 **GB 45438-2025**（2025年9月1日施行）

## 1. 一键给 AI 生成图加显式角标 + 隐式元数据（PNG/JPG/WebP）
```bash
./ mark \
  input.png output.png \
  --producer "SAIG-Team" \
  --model "Nano-Banana" \
  --label "AI生成 · SAIG" \
  --position br \
  --order-id "#20" \
  --source "AI生成示意图" \
  --register \
  --manifest ./ai-labels.json
```
- PNG 同步写入 `iTXt(AIGC)`、`tEXt(AIGC_JSON / AI_Generated / Software)` 与 `XML:com.adobe.xmp`；
- JPEG 同步写入 `APP1 XMP`、`COM(AIGC:...)` 与 `EXIF(ImageDescription/Software)`；
- 可选 `--manifest ai-labels.json` 与 `ds-1` 的 `shared/saig redline` 扫描器 100% 互通。

## 2. 批量检测单张或目录图片
```bash
./ inspect ./outputs --json
```

## 3. 门禁校验（验收官调用，不通过返回退出码 1）
```bash
./ verify ./outputs --require-explicit --require-implicit
```

## 4. 导出版权与素材来源登记表
```bash
./ registry export --format csv --out registry.csv
```

> 红线声明：本工具不提供任何去除/擦除他人 AI 标识的功能；对已含第三方隐式标识的图片执行 `mark` 时强制保留原作者字段，仅追加传播链信息。
