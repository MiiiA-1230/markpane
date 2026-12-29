---
title: MarkPane 新任务交接提示词（可直接复制）
version: 2.2
updated: 2026-12-29
tags: 交接, Prompt, 协作规范
---

# MarkPane 交接提示词文档

> [!TIP]
> 当你准备新开一个对话或交给其他任务继续迭代 **MarkPane** 时，直接点击下面代码块右上角的 **「复制代码」** 按钮，粘贴到新会话中，并在最底部填入你的新需求即可无缝接手，无需重复解释历史背景。

## 一、完整版交接提示词（推荐：中大型功能 / 排查重构）

```markdown
请接手维护和迭代我本地的 Markdown 预览与编辑服务 **MarkPane**。

### 1. 项目位置与运行环境
- **项目根目录**：`C:\Users\Administrator\.gemini\antigravity\scratch\md-preview-service`
- **桌面启动方式**：通过 `start.bat` → `launcher.js` → `server.js` 启动，默认访问地址 `http://127.0.0.1:3456`
- **本地环境**：Windows + Node.js（v26.15.0），PowerShell 默认执行策略会拦截 `npm.ps1`，因此本项目坚持 **零外部 npm 依赖** 且 **100% 离线可用**（Mermaid v11 与 KaTeX 0.16.11 及 20 个 woff2 字体均已本地化在 `public/vendor/`）。

### 2. 请先阅读以下基线文档了解全貌
1. `docs/PROJECT_ARCHITECTURE.md`（完整架构图、文件清单、15 个后端 API、全部前端功能与避坑约束）
2. 核心代码文件：
   - 后端：`server.js`、`launcher.js`、`start.bat`
   - 前端：`public/index.html`、`public/styles.css`、`public/markdown.js`、`public/app.js`

### 3. 必须遵守的工程约束（请勿破坏既有特性）
1. **保持零第三方依赖与离线运行**：不要引入需要 `npm install` 的包，也不要依赖外网 CDN。
2. **文件安全与只读保护**：所有磁盘读写必须走 `resolveSafePath` 防路径穿越；保留只读文件检测（`423 READ_ONLY` + `forceUnlock` 弹窗）；历史快照必须存放在服务自身的 `.history/` 目录，严禁在用户的工作文档目录生成隐藏文件。
3. **关键 UI 避坑点**：
   - 不要给 `.preview-scroll` 设置 `scroll-behavior: smooth`（会破坏行锚点实时同步滚动）。
   - `public/markdown.js` 的行内占位符禁止包含 `_` 或 `*` 字符，且每个渲染块需保留 `data-line-start` / `data-line-end` 以维持同步滚动与预览划选高亮定位。
   - 编辑器透明背景高亮层 `#editor-highlights` 宽度须与 `el.mdEditor.clientWidth` 同步。
   - 修改 `start.bat` 后须保持 Windows CRLF (`\r\n`) 换行且 UTF-8 无 BOM。
4. **代码注释与交互风格**：新增代码注释使用简体中文。

### 4. 修改完成后的验收要求
1. 对所有改动的 JS 文件执行 `node --check` 确保无语法错误。
2. 若改动后端接口，编写临时脚本验证 API 返回码与边界情况（并清理临时测试文件）。
3. 启动本地服务并在浏览器中实测新功能及核心回归项（三栏布局、Mermaid 渲染、同步滚动、零 console/network 报错）。
4. 重要架构或功能变更后，同步更新 `docs/PROJECT_ARCHITECTURE.md`。

---

### 【本次新需求】
（在这里填写你希望新增的功能、修复的问题或优化方向）
```

## 二、精简版交接提示词（适合快速修一个小 Bug 或微调样式）

```markdown
请基于项目 `C:\Users\Administrator\.gemini\antigravity\scratch\md-preview-service`（零依赖离线 Node.js 三栏 Markdown 预览服务 MarkPane）继续开发。
请先阅读 `docs/PROJECT_ARCHITECTURE.md` 了解当前架构、API 与避坑约束（不要引入 npm 依赖或外网 CDN，保留 `data-line-start` 同步锚点与只读解锁机制），改完后请用 `node --check` 并在浏览器实测无报错。

本次需要处理的问题 / 需求：
（在这里填写具体需求）
```

## 三、交接前快速核对清单

- [x] `docs/PROJECT_ARCHITECTURE.md` 已同步到当前最新功能（v2.2）
- [x] `start.bat`、`launcher.js`、`server.js`、`public/*` 均已通过语法检查与浏览器实测
- [x] 离线资源 `public/vendor/mermaid.min.js` 与 `public/vendor/katex/`（含 20 个 `.woff2` 字体）完整就绪
- [x] 如旧终端仍在后台占用 `3456` 端口，重启前请关闭旧窗口后再双击快捷方式启动
