---
name: dudu-pink-dolphin-dev
description: >-
  Project-specific development, verification, and release workflow for the
  dudu-pink-dolphin (海豚也是豚) LAPLACE Chat theme in Antigravity. Use when
  editing V2 CSS or assets, syncing dudu-pink-dolphin.css / remote.css /
  editor.css, validating templates, previewing live on chat.laplace.live, or
  troubleshooting style conflicts and remote hosting issues.
---

# 海豚也是豚（dudu-pink-dolphin）项目开发技能

专为本仓库设计的 Antigravity 工作区技能，结合 LAPLACE Chat 模版规范与 Antigravity 工具链（静态校验 + `browser` 子代理实测）。

## 1. 仓库结构与同步约定

- **根目录（V1 归档，`1.1.10`）**：`dudu-pink-dolphin.css`、`assets/`。除非用户明确要求，否则不要修改 V1。
- **V2 主开发目录（`v2/`）**：三份 CSS 必须保持规则同步，仅在 `@layer` 名称与素材 URL 前缀上有差异：
  | 文件 | `@layer` 层 | 素材路径 | 用途 |
  | --- | --- | --- | --- |
  | `v2/dudu-pink-dolphin.css` | `remote-css` | `./assets/...` | 相对路径源码（主编辑基准） |
  | `v2/remote.css` | `remote-css` | `https://cdn.jsdelivr.net/gh/JoJoWuBeBetter/dudu-pink-dolphin@main/v2/...` | 公开远程模板 |
  | `v2/editor.css` | `custom-css` | `https://cdn.jsdelivr.net/gh/JoJoWuBeBetter/dudu-pink-dolphin@main/v2/...` | 高级 CSS 编辑器 / OBS 自定义 CSS |
- **脱敏红线**：仓库提交内容仅保留正式 CSS 与 PNG 素材，**严禁**将私有 COS 域名、存储桶配置、密钥、登录同步参数或本机路径提交到 Git（按需生成 COS 版 CSS 时，仅输出到 scratch 目录或明确告知用户手动上传）。

## 2. V2 核心设计参数与选择器速查

- **只定制普通弹幕 `.event--message`**，礼物、SC、上舰通知保留平台默认样式。
- **大航海等级映射**（注意数字方向）：
  - 默认（0 / 水友）：`avatar-water.png`，`--avatar-hole-size: 64.5%`，铭牌梨子 `#bed2dd`
  - `.guard-level--3`（舰长）：`avatar-captain.png`，`--avatar-hole-size: 66.5%`，铭牌梨子 `#65b5de`
  - `.guard-level--2`（提督）：`avatar-admiral.png`，`--avatar-hole-size: 63.5%`，铭牌梨子 `#b58ad5`
  - `.guard-level--1`（总督）：`avatar-governor.png`，`--avatar-hole-size: 62.5%`，铭牌梨子 `#efcb78`
- **挂饰映射（变量名沿用 V1）**：
  - 左上蝴蝶结：`.event--message::after` → `--bow-*`（`bow.png`）
  - 右上小猪：`.event--message::before` → `--necklace-*` + `--pig-angle`（`pig.png`）
  - 右下梨子：`.event--message > .message::before` → `--candy-*` + `--pear-*`（当前末尾以 `content: none` 隐藏，保留参数方便恢复）
- **铭牌与字体**：
  - 字体 `@import url("https://fontsapi.zeoseven.com/850/main/result.css");`（`KeinannMaruPOP`）**必须在 `@layer` 之外且位于文件顶部**。
  - 铭牌自适应昵称宽度（`120px–240px`），整体缩放 `--nameplate-scale: 0.85`，昵称颜色统一 `--dudu-name: #826b65`。
- **动效**：仅挂在 `.can-motion .event--message` 下，`.reduced-motion .event--message` 必须关闭动画并保持完全可读。

如需完整 LAPLACE Chat DOM、SCAS 色盘或内置 CSS 变量表，按需查阅仓库内通用参考文档：
- `skills/laplace-chat-template/references/dom-selectors.md`
- `skills/laplace-chat-template/references/css-variables.md`
- `skills/laplace-chat-template/references/color-system.md`
- `skills/laplace-chat-template/references/delivery-and-metadata.md`

## 3. 修改与发布工作流

### Step 1：编辑并三端同步
1. 先修改 `v2/dudu-pink-dolphin.css`（注意文件末尾的覆写区块，避免把参数改在前面却被文件末尾的同名规则覆盖，如 `--nameplate-scale`、`.can-motion .event--message`、`.event--message > .message::before`）。
2. 将变更同步到 `v2/remote.css`（替换为 jsDelivr 绝对路径，保留 `@layer remote-css`）和 `v2/editor.css`（替换为 jsDelivr 绝对路径，切换为 `@layer custom-css`）。
3. 更新头部 `@version` 与 `@updated`（如有发版）。

### Step 2：静态校验
运行仓库自带校验脚本确认元数据、层叠层、HTTPS 与体积无阻断错误：

```powershell
python skills/laplace-chat-template/scripts/validate_template.py v2/remote.css --mode remote
python skills/laplace-chat-template/scripts/validate_template.py v2/editor.css --mode editor
```

### Step 3：LAPLACE Chat 线上实测（使用 `browser` 子代理）
调用 `browser` 子代理（默认 `Model: "flash"`）打开 `https://chat.laplace.live/`，进入「样式」页签进行真机预览：
1. **先清场（防冲突）**：
   - 测试远程模板时，确认「内置模版」未选中且「高级 CSS 编辑器」**完全清空**（`@layer custom-css` 优先级高于 `@layer remote-css`，残留代码会覆盖远程模板）。
   - 测试 `v2/editor.css` 时，清空「远程模版」输入框再粘贴进「高级 CSS 编辑器」。
2. **核对清单**：
   - 四档头像框（水友 / 舰长 / 提督 / 总督）与内圈开口对齐无露边。
   - 铭牌居中压在气泡上沿、两端梨子按大航海分色、长昵称省略号正常。
   - 左上蝴蝶结、右上小猪位置与旋转角度正常，无裁切。
   - 荆南圆体已生效，无控制台报错与图片加载失败。
3. 拿到 `BROWSER_HOST_FACTS` 中的截图路径后，用 `read_file` 肉眼复核。

### Step 4：排查“线上加载和本地不一致”
遇到用户反馈远程加载效果不对时，按顺序排查：
1. **样式冲突（最常见）**：检查「高级 CSS 编辑器」或 OBS 浏览器源「自定义 CSS」是否残留旧样式，以及「内置模版」是否未取消。
2. **层用错**：远程模板链接必须用 `@layer remote-css`；粘贴进「高级 CSS 编辑器」或 OBS「自定义 CSS」必须用 `@layer custom-css`。
3. **远端文件/素材比对**：将远端 CSS 下载到 scratch 目录与 `v2/dudu-pink-dolphin.css` 做 `git diff --no-index`，并核对远端所有 `v2/assets/*.png` 的 HTTP 状态码与 SHA-256 哈希。
4. **缓存刷新**：LAPLACE 预处理器缓存最多 5 分钟，OBS 浏览器源需手动右键刷新；替换同名图片后可加 `?v=` 版本参数破除缓存。

## 4. 素材生图工具（AIHubMix）

仓库内置零依赖生图脚本 `tools/image/generate-image.mjs`，从根目录 `.env` 读取 `AIHUBMIX_API_KEY`（`.env` 已在 `.gitignore` 排除，严禁提交到仓库）：

```powershell
# 检查凭证配置
node tools/image/generate-image.mjs --check-env

# 生成或参考图迭代素材（支持 --model gemini-nano-banana-3 等）
node tools/image/generate-image.mjs --model gemini-nano-banana-3 --aspect 1:1 --size 1K --ref v2/assets/bow.png --prompt "..." --out v2/assets/new-item.png
```

