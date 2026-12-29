# Markdown 语法速查手册

这里整理了最常用的 Markdown（含 GFM 扩展）语法，方便随时对照参考。

## 1. 文本样式

- **粗体文字**：使用 `**粗体**`
- *斜体文字*：使用 `*斜体*`
- ***粗斜体***：使用 `***粗斜体***`
- ~~删除线~~：使用 `~~删除线~~`
- 行内代码：使用反引号包裹，例如 `` `const port = 3456;` ``

## 2. 提示块（Callouts）

> [!NOTE]
> 用于补充背景说明或参考信息。

> [!IMPORTANT]
> 用于强调关键步骤或必须注意的事项。

> [!WARNING]
> 用于提示潜在风险或兼容性问题。

## 3. 表格与对齐

| 模块 | 职责说明 | 默认状态 |
| :--- | :--- | :---: |
| 左侧文件树 | 浏览、搜索、新建与管理 `.md` 文件 | 展开 |
| 中间编辑器 | 编写源码、工具栏快捷排版、自动保存 | 展开 |
| 右侧预览区 | 实时渲染、目录大纲、导出 HTML | 展开 |

## 4. 多语言代码块

```python
# Python 示例：统计 Markdown 标题数量
def count_headings(text: str) -> int:
    return sum(1 for line in text.splitlines() if line.lstrip().startswith("#"))

print(count_headings("# 标题一\n## 标题二\n正文"))
```

```json
{
  "service": "MarkPane",
  "port": 3456,
  "features": ["tree", "editor", "preview", "live-reload"]
}
```

## 5. 引用与分割线

> 好的工具应该安静、迅速，让注意力始终停留在内容本身。

---

*提示：你可以直接在右侧点击顶部「目录」按钮，查看本页自动生成的标题大纲。*
