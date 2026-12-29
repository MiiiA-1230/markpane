# MarkPane

> 零依赖、100% 离线可用的轻量三栏本地 Markdown 文件管理、编辑与实时预览服务。

MarkPane 基于纯原生 **Node.js**（无 `node_modules`、无需 `npm install`）与离线本地化前端资源构建，开箱即用。内置 **Mermaid v11** 架构图渲染与 **KaTeX 0.16.11** 数学公式渲染（含全部本地 `.woff2` 字体），在无外网或受限内网环境下也能流畅阅读与编辑技术文档。

---

## 界面预览

### 浅色模式 · 三栏工作台与 Mermaid 架构图渲染
![MarkPane 浅色模式三栏工作台与 Mermaid 架构图渲染](docs/assets/screenshot-light.png)

### 深色模式 · KaTeX 数学公式、交互式待办与目录大纲
![MarkPane 深色模式与目录大纲、KaTeX 公式、代码高亮](docs/assets/screenshot-dark.png)

---

## 核心特性

### 1. 三栏工作台与文件管理
- **自由布局**：左侧文件树 + 中间源码编辑 + 右侧实时预览，支持快捷键 `Ctrl + 1 / 2 / 3` 一键折叠与鼠标拖拽调宽，布局偏好自动持久化。
- **多标签页与双模式检索**：支持多文件标签切换（中键关闭），支持「按文件名过滤」与「全目录正文全文检索」，点击搜索结果自动打开并定位到对应行。
- **多入口拖拽打开**：
  - 支持直接将 `.md` 文件或文件夹拖到 `start.bat` 上启动或复用已有实例打开。
  - 支持将本地 `.md` / `.markdown` / `.txt` 文件直接拖入浏览器窗口预览与编辑（Chromium 内核下支持 File System Access API 直接保存回原文件）。
- **实时文件监听**：基于 `fs.watch` + SSE（`/api/events`），外部编辑器修改文件时自动同步刷新。
- **文件安全与保护**：
  - 所有文件读写均经过严格路径防穿越校验（`resolveSafePath`）。
  - 自动检测只读文件，顶部展示「只读」标识，手动保存时提供「取消只读并保存」或「另存为新文件」。
  - 每次保存自动在服务端 `.history/` 目录保留最近 **15 份本地历史快照**（按文件路径 SHA-1 分桶，不污染用户文档目录），支持随时预览与一键回滚。

### 2. 高效编辑与排版增强
- **富功能工具栏**：标题、加粗/斜体/删除线、行内代码/代码块、引用、GitHub 风格彩色提示块（`NOTE` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`）、链接、列表、任务清单、表格、Mermaid 模板、公式模板、`<details>` 折叠块、本地插图。
- **剪贴板直接贴图**：在编辑区 `Ctrl + V` 直接粘贴截图，自动保存到文档同级 `assets/` 目录并插入 Markdown 语法。
- **源码查找替换（`Ctrl + H`）**、**智能回车续写列表/待办/引用**、**全局字号调节（`A-` / `A+`）**、**浅色 / 深色双主题**。

### 3. 精准预览与双向联动
- **行锚点双向同步滚动**：通过离屏镜像测算 `<textarea>` 软折行坐标并结合渲染块首尾行锚点做分段线性插值，滚过大型 Mermaid 图表和长表格后两边依然齐平。
- **预览划选 → 编辑器高亮定位**：在预览区划选任意文字（支持跨加粗、行内代码、链接及 Mermaid 节点），编辑区自动琥珀色高亮对应源码并居中滚动。
- **Mermaid v11 架构图增强**：100% 离线渲染、中文全角引号自动容错重绘、灯箱滚轮缩放拖拽、一键导出 2 倍高清 PNG / SVG、源码切换及随主题自动重绘。
- **丰富扩展语法**：KaTeX 行内/块级公式、YAML Frontmatter 卡片、多级嵌套列表、交互式任务复选框反向同步源码、`<details>` 折叠块、脚注 `[^1]`、裸 URL 自动链接、`<kbd>` / `<sup>` / `<sub>` / `<u>`、`==高亮==`、多语言代码高亮。
- **阅读与分享**：预览区查找高亮（`Ctrl + Shift + F`）、目录大纲 ScrollSpy、图片灯箱、预计阅读时长、一键「复制富文本」、导出独立 `.html` 与打印 / 另存 PDF。

---

## 整体架构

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

---

## 快速开始

### 环境要求
- **Node.js**（推荐 v18+，零外部 npm 依赖，无需执行 `npm install`）
- 现代浏览器（Chrome / Edge / Firefox / Safari）

### 方式一：Windows 一键启动（推荐）
1. 克隆仓库到本地：
   ```bash
   git clone https://github.com/MiiiA-1230/markpane.git
   cd markpane
   ```
2. 直接双击根目录的 `start.bat`，会自动启动服务并在浏览器打开 `http://127.0.0.1:3456`。
3. 你也可以将任意本地 `.md` 文件或文件夹直接**拖放到 `start.bat`（或其桌面快捷方式）**上打开。

### 方式二：命令行启动（Windows / macOS / Linux）

```bash
# 默认启动（加载内置 docs/ 目录，端口 3456）
node server.js

# 指定端口与文档目录，并自动打开浏览器
node server.js --port 3456 --dir "/path/to/your/notes" --open

# 直接打开单个 Markdown 文件
node server.js --file "/path/to/README.md" --open
```

#### 命令行参数说明

| 参数 | 简写 | 说明 | 默认值 |
| :--- | :--- | :--- | :--- |
| `--port <num>` | `-p` | 监听端口（被占用时自动顺延） | `3456` |
| `--host <ip>` | - | 监听地址 | `127.0.0.1` |
| `--dir <path>` | `-d` | 初始工作目录 | `./docs` |
| `--file <path>` | `-f` | 初始打开的单个文件（自动切至其父目录） | - |
| `--open` | `-o` | 启动后自动在默认浏览器打开 | `false` |

---

## 常用快捷键

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl + S` | 保存当前文档（只读文件支持弹窗解锁或另存为） |
| `Ctrl + H` | 打开源码查找与批量替换 |
| `Ctrl + V` | 剪贴板截图直接粘贴保存到 `assets/` 并插入文档 |
| `Ctrl + 1 / 2 / 3` | 展开 / 折叠左侧文件树、中间编辑区、右侧预览区 |
| `Ctrl + Shift + F` | 在预览区查找关键词并高亮跳转 |

---

## 目录结构

```text
markpane/
├── start.bat                  # Windows 一键启动脚本（CRLF 换行，UTF-8 无 BOM）
├── launcher.js                # 智能启动器（复用已运行实例或冷启动 server.js）
├── server.js                  # 核心零依赖 HTTP + SSE 后端服务
├── package.json               # 项目元数据（无第三方依赖）
├── public/
│   ├── index.html             # 三栏工作台 DOM 骨架
│   ├── styles.css             # 浅色/深色主题、排版与打印样式
│   ├── markdown.js            # 离线增强版 GFM 解析器（带行号锚点）
│   ├── app.js                 # 前端状态管理、同步滚动、高亮定位、Mermaid 交互等
│   └── vendor/
│       ├── mermaid.min.js     # 离线版 Mermaid v11
│       └── katex/             # 离线版 KaTeX 0.16.11 及 20 个 woff2 字体
└── docs/
    ├── README.md              # 内置使用指南与功能演示文档
    ├── PROJECT_ARCHITECTURE.md # 完整架构说明、15 个后端 API 清单与避坑备忘
    ├── HANDOFF_PROMPT.md      # 维护交接提示词模板
    ├── assets/                # 界面预览截图
    ├── guides/                # Markdown 语法速查手册
    └── notes/                 # 示例笔记与待办清单
```

---

## 进阶文档

- 完整架构说明、全部 15 个 REST / SSE API 接口文档、工程避坑指南与后续规划，请查看：[docs/PROJECT_ARCHITECTURE.md](docs/PROJECT_ARCHITECTURE.md)
- 内置示例与语法演示，请查看：[docs/README.md](docs/README.md)

---

## License

[MIT](LICENSE)
