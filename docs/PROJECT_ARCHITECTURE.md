---
title: MarkPane 本地 Markdown 服务架构与现状文档
version: 2.2
updated: 2026-12-29
runtime: Node.js v26.15.0 (零外部 npm 依赖)
tags: MarkPane, 架构文档, API手册, 交接资料
---

# MarkPane 本地 Markdown 服务现状与架构文档

> [!NOTE]
> 本文档记录了 **MarkPane** 当前的完整技术架构、目录结构、后端 API、前端核心机制、已解决的关键坑点以及后续可扩展方向，既可直接在 MarkPane 内查阅，也作为后续新任务接手开发的权威基线文档。

## 一、项目定位与运行环境

- **项目目录**：`C:\Users\Administrator\.gemini\antigravity\scratch\md-preview-service`
- **默认端口**：`http://127.0.0.1:3456`（端口被占用时自动顺延尝试后续端口）
- **运行环境约束**：
  - 操作系统：Windows
  - 运行时：`Node.js`（本机实测 `v26.15.0`），**零第三方 npm 依赖**（无 `node_modules`，因为本机 PowerShell 执行策略默认禁用 `npm.ps1`，零依赖设计确保开箱即用）。
  - **完全离线可用**：Mermaid v11 与 KaTeX 0.16.11（含 20 个 `.woff2` 字体文件）均已本地化至 `public/vendor/`，在内网/无外网环境下可完整渲染架构图与数学公式。
- **启动方式**：
  - 双击 [start.bat](file:///C:/Users/Administrator/.gemini/antigravity/scratch/md-preview-service/start.bat)（或桌面快捷方式 `md文档查看.bat.lnk`）
  - 支持直接将**单个 `.md` 文件**或**文件夹**拖放到 `start.bat` / 快捷方式上打开
  - 支持将本地 `.md` / `.markdown` / `.txt` 文件直接拖进浏览器窗口打开

## 二、整体架构图

```mermaid
flowchart TB
  subgraph LAUNCH["1. 启动与入口层"]
    direction LR
    BAT["start.bat<br/>双击 / 拖入文件或目录"]
    LCH["launcher.js<br/>探测 3456 实例复用或冷启动"]
  end

  subgraph SERVER["2. 零依赖 Node.js 后端 (server.js)"]
    direction LR
    API["REST API 路由<br/>读写 / 只读解锁 / 全文检索 / 插图 / 历史快照"]
    WATCH["fs.watch + SSE (/api/events)<br/>实时推送磁盘变更与目录切换"]
    STATIC["静态资源与本地图片代理<br/>public/ & /api/asset"]
    HIST[".history/<sha1>/<br/>本地自动留存最近 15 份快照"]
  end

  subgraph FRONT["3. 三栏离线前端 (public/)"]
    direction LR
    MD["markdown.js<br/>GFM + 行号锚点 + 折叠块 + 脚注 + 高亮"]
    APP["app.js<br/>三栏布局 + 多标签 + 锚点同步滚动 + 选中高亮"]
    VENDOR["vendor/<br/>离线 Mermaid v11 + KaTeX + 20 woff2"]
  end

  BAT --> LCH
  LCH -->|"复用已有实例: POST /api/open-target"| API
  LCH -->|"冷启动: --open"| SERVER
  API --> HIST
  API <--> APP
  WATCH --> APP
  STATIC --> FRONT
  MD --> APP
  VENDOR --> APP
```

## 三、目录结构与文件职责

| 路径 | 职责说明 |
| :--- | :--- |
| `start.bat` | Windows 一键启动脚本（**必须保持 CRLF 换行**，UTF-8 无 BOM），负责检测 `node` 并调用 `launcher.js`。 |
| `launcher.js` | 智能启动器：探测 `127.0.0.1:3456/api/info`；已运行则调用 `/api/open-target` 并拉起浏览器，未运行则以 `--open` 启动 `server.js`。 |
| `server.js` | 核心 HTTP + SSE 服务端（纯原生 `http`/`fs`/`path`/`crypto`/`child_process`），含严格路径防穿越校验 `resolveSafePath`。 |
| `package.json` | 最小化项目元数据（`npm start` -> `node server.js`），无第三方依赖。 |
| `public/index.html` | 三栏工作台 DOM 骨架（顶栏、标签栏、侧边栏、编辑区+高亮底纹层、预览区+大纲抽屉、灯箱、提示块菜单、查找替换栏、只读/历史弹窗）。 |
| `public/styles.css` | 浅色/深色双主题样式体系、Markdown 排版、打印样式及中小屏顶栏自适应规则。 |
| `public/markdown.js` | 离线增强版 GFM 解析器，输出 `{ html, headings, mermaidBlocks }`，并为所有块/列表项/表格行附带 `data-line-start` / `data-line-end`。 |
| `public/app.js` | 前端状态管理、文件 CRUD、标签页、全文检索、Mermaid 渲染与导出、锚点同步滚动、预览选中高亮、粘贴截图、只读解锁与版本恢复。 |
| `public/vendor/mermaid.min.js` | 本地离线版 Mermaid v11（约 3.57 MB）。 |
| `public/vendor/katex/` | 本地离线版 KaTeX 0.16.11（`katex.min.js`、`katex.min.css`、`fonts/*.woff2`）。 |
| `docs/` | 默认文档目录，内置功能演示文档、语法速查、待办清单、本架构文档与交接提示词文档。 |
| `.history/` | 自动生成的本地保存快照存储目录（按文件路径 SHA-1 分桶，每文件保留最近 15 份），不污染用户的外部工作目录。 |

## 四、后端 API 接口清单（`server.js`）

| 方法与路由 | 功能说明 | 关键参数 / 返回说明 |
| :--- | :--- | :--- |
| `GET /api/info` | 获取当前服务信息 | 返回 `{ rootDir, defaultDir, platform }` |
| `POST /api/root` | 切换当前工作目录 | Body `{ dir }`，重建 `fs.watch` 并广播 `root-changed` |
| `POST /api/open-target` | 按本地路径打开目录或单个 `.md` 文件 | Body `{ targetPath }`；若为文件则切至其父目录并返回 `{ rootDir, file }` |
| `GET /api/tree` | 获取递归目录树 | 仅返回文件夹与 `.md`/`.markdown`，过滤 `.git`/`node_modules` |
| `GET /api/file?path=...` | 读取单个 Markdown 文件 | 返回 `{ path, name, content, size, mtime, readOnly }` |
| `PUT /api/file` | 保存 Markdown 文件 | Body `{ path, content, forceUnlock? }`；只读且未传 `forceUnlock` 返回 `423 { code: 'READ_ONLY' }`；覆盖前自动留存历史快照 |
| `POST /api/create` | 新建文件或目录 | Body `{ type: 'file'\|'dir', path, content? }` |
| `POST /api/rename` | 重命名文件或目录 | Body `{ oldPath, newPath }` |
| `DELETE /api/file?path=...` | 删除文件或目录 | 禁止删除根目录自身 |
| `GET /api/search?q=...` | 全目录正文全文检索 | 跳过 >2MB 文件，单文件最多 6 条、总上限 80 条，返回 `{ path, name, line, snippet }` |
| `POST /api/upload-image` | 保存粘贴/上传的图片 | Body `{ dataUrl, filename, docPath }`，写入文档同级 `assets/img-*.ext`（Body 上限 25MB） |
| `GET /api/history?path=...` | 获取文件历史快照列表 | 按时间倒序返回最近 15 条元数据 |
| `GET /api/history/item?path=...&id=...` | 获取单条快照完整正文 | 返回 `{ id, ts, size, content }` |
| `GET /api/asset?path=...` | 代理读取本地相对路径图片 | 供预览区加载文档内相对路径图片 |
| `GET /api/events` | SSE 实时事件通道 | 推送 `connected`、`fs-change`、`root-changed` 与 25 秒心跳 |

## 五、已实现的核心功能一览

### 1. 布局与文件管理
- **三栏自由折叠与拖拽调宽**：顶部「文件 / 编辑 / 预览」切换（`Ctrl + 1 / 2 / 3`），宽度与偏好持久化至 `localStorage`（键名 `markpane_prefs_v1`）。
- **多文件标签页（Tabs）**：支持切换、关闭（含鼠标中键关闭）。
- **双模式左侧检索**：支持「按文件名」与「全文内容检索」，点击全文检索结果自动打开文件并高亮定位到匹配行。
- **最近目录列表**：切换目录弹窗自动列出最近打开过的 8 个本地文件夹。
- **拖拽打开全覆盖**：支持拖入浏览器窗口打开（Chromium 下通过 File System Access API 支持 `Ctrl + S` 直接写回原文件，也支持一键导入当前工作目录）以及拖到 `start.bat` 打开。
- **只读文件保护与一键解锁**：顶部显示 `只读` 徽章，自动保存跳过只读文件防刷屏报错，手动保存弹窗支持「取消只读并保存」或「另存为新文件」。

### 2. 编辑与效率增强
- **格式化工具栏**：标题、`B`/`I`/`S`、行内代码、代码块、引用、**彩色提示块下拉菜单（`NOTE`/`TIP`/`IMPORTANT`/`WARNING`/`CAUTION`）**、链接、列表、待办、表格、Mermaid 模板、公式模板、`<details>` 折叠块、本地插图、源码替换。
- **剪贴板直接贴图**：编辑区按 `Ctrl + V` 直接粘贴截屏图片，自动落盘到同级 `assets/` 并插入 Markdown。
- **源码查找与批量替换（`Ctrl + H`）**、**智能回车续写列表/待办/引用**、**本地历史版本快照回滚**、**全局字号调节（`A-` / `A+`）**、**明暗双主题**。

### 3. 预览渲染与联动
- **行锚点双向同步滚动**：通过离屏镜像节点精确测算 `<textarea>` 软折行像素坐标，结合预览块首尾行锚点做分段线性插值，滚过大型 Mermaid 架构图与表格后两边仍齐平。
- **预览选中文字 → 编辑器实时高亮**：通过编辑器透明背景层 `#editor-highlights` + Markdown 语法容错定位器 `stripMarkdownWithMap`，划选预览文字（含跨加粗/代码/链接/Mermaid 节点）即在编辑区琥珀色高亮对应源码并自动居中滚动，底部提供「已定位第 X 行 · 点击编辑」胶囊。
- **Mermaid 架构图增强**：离线渲染、中文全角引号自动容错重绘、滚轮缩放拖拽灯箱、2 倍高清 PNG 导出（自动处理 `foreignObject` 画布污染降级）、SVG 导出、源码切换、随主题自动重绘。
- **完整扩展语法**：KaTeX 行内/块级公式、YAML Frontmatter 卡片、多级嵌套列表、交互式任务复选框反向同步源码、`<details>` 折叠块、脚注 `[^1]`、裸 URL 自动链接、`<kbd>`/`<sup>`/`<sub>`/`<u>`、`==高亮==`、以及 `js`/`ts`/`py`/`bash`/`json`/`sql`/`html`/`yaml`/`nginx`/`properties`/`diff`/`powershell`/`dockerfile` 语法高亮。
- **阅读与分享**：预览区文档内查找（`Ctrl + Shift + F`）、目录大纲滚动跟踪（ScrollSpy）、图片点击灯箱、预计阅读时长、一键「复制富文本」、导出独立 `.html` 与打印/另存 PDF。

## 六、关键工程约束与避坑备忘（接手必看）

> [!WARNING]
> 后续迭代修改代码时，请务必遵守以下已验证过的工程约束，避免引入回归问题：

1. **禁止给 `.preview-scroll` 加 `scroll-behavior: smooth`**：会导致同步滚动出现明显滞后和双向回弹抖动；仅在目录点击跳转时对目标元素调用 `scrollIntoView({ behavior: 'smooth' })`。
2. **`markdown.js` 内部占位符禁止包含 `_` 或 `*`**：曾因 `\u0000CODE_0\u0000` 含下划线被斜体正则误匹配为 `<em>`，现统一使用无符号占位符 `\u0000TOK0\u0000`。
3. **工具栏下拉菜单禁止放在 `overflow-x: auto` 容器内**：`#callout-menu` 必须挂在 `body` 顶层并用 `position: fixed` 动态定位，否则会被工具栏横向滚动容器裁切。
4. **编辑器高亮层宽度必须与 `el.mdEditor.clientWidth` 严格一致**：必须剔除滚动条宽度差并通过 `ResizeObserver` 同步更新，否则长行折行会出现错位。
5. **`start.bat` 必须保留 Windows CRLF (`\r\n`) 换行**，UTF-8 无 BOM，且 `chcp 65001 >nul` 置于中文输出之前。
6. **严禁引入外部 CDN 依赖或未本地化的第三方包**：保持零 `npm install`、100% 离线可运行。

## 七、后续可优先演进的方向（Backlog）

- [ ] **模块化拆分 `public/app.js`**：当前 `app.js` 已超过 2800 行，后续新增大型功能前建议按模块拆分为 `sync.js`、`mermaid-ui.js`、`search-history.js`、`editor.js` 等。
- [ ] **编辑器行号边栏（Gutter）**：结合现有的 `editorLineOffsets` / `editorLineHeights` 可低成本实现支持软折行对齐的可开关行号栏。
- [ ] **历史版本 Diff 对比视图**：在历史快照弹窗中增加当前版本与历史版本的行级红绿差异高亮。
- [ ] **批量导出 / 打包 PDF 目录**：支持导出当前目录多篇文档汇总或一键复制整个目录结构索引。
- [ ] **自定义快捷键 / 主题配色微调**：支持导出/导入 `markpane_prefs_v1` 配置。
