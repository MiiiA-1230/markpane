---
title: MarkPane 使用指南与功能演示
author: MarkPane
version: 2.0
tags: Markdown, Mermaid, KaTeX, 本地预览
---

# 欢迎使用 MarkPane

> [!TIP]
> 这是一个**零依赖、完全离线、三栏一体化**的本地 Markdown 管理、编辑与实时预览服务。支持把 `.md` 文件直接拖进浏览器窗口，或直接拖到 `start.bat` 上打开！

## 架构图渲染（Mermaid）

点击图表或右上角 **放大查看**，支持鼠标滚轮缩放、拖拽平移，以及一键 **导出 PNG / SVG**：

```mermaid
flowchart TB
  subgraph EXT["1. 外部访问与入口层"]
    direction LR
    USER["业务用户<br/>Web / 移动端访问"]
    OPS["运维人员<br/>VPN + 统一认证"]
  end

  subgraph EDGE["2. 边界负载均衡与代理层（SLB / Nginx）"]
    direction LR
    SLB["四层 / 七层负载均衡"]
    NGX["Nginx 反向代理与限流"]
  end

  subgraph APP["3. 核心应用与数据层"]
    direction LR
    API["业务 API 集群"]
    DB["关系数据库 & Redis 缓存"]
  end

  USER --> SLB
  OPS --> SLB
  SLB --> NGX
  NGX --> API
  API --> DB
```

## 数学公式（LaTeX / KaTeX）

行内公式示例：当服务响应时间满足 $T_{\text{total}} = T_{\text{net}} + T_{\text{cpu}}$ 时，吞吐量可由 Little 定律估算：

$$
L = \lambda \cdot W = \sum_{i=1}^{n} \frac{q_i}{\mu_i}
$$

## 核心功能与多级列表

- **三栏自由切换**
  - 顶部一键折叠「文件 / 编辑 / 预览」（快捷键 `Ctrl + 1 / 2 / 3`）
  - 鼠标拖拽分隔线自定义宽度比例，刷新自动记住
- **实用阅读与分享增强**
  - 顶部预览栏支持 **查找高亮**（`Ctrl + Shift + F`）、**目录大纲** 与 **复制富文本**（粘贴到 Word / 飞书 / 钉钉保留排版）
  - 支持 ==文本高亮==、多级缩进列表、YAML 元信息卡片和图片点击放大
- **交互式待办清单**
  - [x] 启动本地 Markdown 预览服务
  - [x] 支持 Mermaid 架构图渲染、缩放查看与导出 PNG/SVG
  - [ ] 拖入你自己的 `.md` 架构文档体验一下

## 代码高亮与快捷键

```javascript
// 快速示例：防抖函数
function debounce(fn, delay = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
```

| 快捷键 | 功能说明 |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>S</kbd> | 保存当前文档（只读文件支持一键解锁保存） |
| <kbd>Ctrl</kbd> + <kbd>H</kbd> | 打开源码查找与批量替换 |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> | 剪贴板截图直接粘贴上传到 `assets/` 并插入预览 |
| <kbd>Ctrl</kbd> + <kbd>1 / 2 / 3</kbd> | 展开 / 折叠左侧文件树、编辑区、预览区 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | 在预览区查找关键词并高亮跳转 |

## 折叠详情块、配置高亮与脚注演示[^1]

<details>
<summary>点击展开查看示例配置（Apollo properties & diff 高亮）</summary>

```properties
# 示例应用配置
server.port = 8080
spring.datasource.url = jdbc:mysql://127.0.0.1:3306/app
```

```diff
- timeout = 3000
+ timeout = 8000
```

</details>

裸链接自动识别示例：https://127.0.0.1:3456

[^1]: 脚注支持正文与底部相互跳转，点击右侧箭头即可回到原文位置。
