/**
 * 增强版 GFM Markdown 解析器（本地离线，支持 Mermaid、LaTeX 公式、YAML Frontmatter、多级嵌套列表与代码高亮）
 */
(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(text, usedIds) {
    const base = text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\u4e00-\u9fa5a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
    let id = base;
    let index = 1;
    while (usedIds.has(id)) {
      id = `${base}-${index++}`;
    }
    usedIds.add(id);
    return id;
  }

  // 解析相对路径，将 Markdown 中相对本地图片映射到 /api/asset
  function resolveAssetUrl(src, currentFilePath) {
    const trimmed = String(src || '').trim();
    if (!trimmed) return '';
    if (/^(https?:\/\/|data:image\/|\/api\/asset)/i.test(trimmed)) {
      return trimmed;
    }
    if (/^(javascript|vbscript):/i.test(trimmed)) {
      return '';
    }
    const baseDir = currentFilePath && currentFilePath.includes('/')
      ? currentFilePath.slice(0, currentFilePath.lastIndexOf('/'))
      : '';
    const joined = baseDir ? `${baseDir}/${trimmed}` : trimmed;
    const parts = [];
    for (const seg of joined.replace(/\\/g, '/').split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return `/api/asset?path=${encodeURIComponent(parts.join('/'))}`;
  }

  function sanitizeLinkUrl(href) {
    const trimmed = String(href || '').trim();
    if (!trimmed) return '#';
    if (/^(https?:\/\/|mailto:|#|\/)/i.test(trimmed)) {
      return trimmed;
    }
    if (/^(javascript|vbscript|data):/i.test(trimmed)) {
      return '#';
    }
    return trimmed;
  }

  function renderMathHtml(tex, displayMode) {
    if (global.katex && typeof global.katex.renderToString === 'function') {
      try {
        return global.katex.renderToString(tex, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: 'ignore',
        });
      } catch {
        // 降级为源码展示
      }
    }
    return displayMode
      ? `<pre class="math-fallback"><code>${escapeHtml(tex)}</code></pre>`
      : `<code>${escapeHtml(tex)}</code>`;
  }

  // 单遍扫描代码语法高亮（安全，不会破坏已插入的 span 标签）
  function highlightCode(rawCode, lang) {
    const l = (lang || '').toLowerCase();
    const escaped = escapeHtml(rawCode);

    if (l === 'json') {
      return escaped.replace(
        /(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?)\b/g,
        (match, str, colon, kw, num) => {
          if (str && colon) return `<span class="tok-prop">${str}</span>${colon}`;
          if (str) return `<span class="tok-string">${str}</span>`;
          if (kw) return `<span class="tok-keyword">${kw}</span>`;
          if (num) return `<span class="tok-number">${num}</span>`;
          return match;
        }
      );
    }

    if (['js', 'javascript', 'ts', 'typescript', 'jsx', 'tsx', 'java', 'go', 'c', 'cpp', 'rust'].includes(l)) {
      const tokenRegex =
        /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|&#39;(?:\\.|[^&]|&(?!#39;))*?&#39;|`[\s\S]*?`)|\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|extends|new|import|from|export|default|async|await|try|catch|throw|finally|typeof|instanceof|true|false|null|undefined|interface|type|public|private|static|void)\b|\b(\d+(?:\.\d+)?)\b|\b([a-zA-Z_$][\w$]*)(?=\s*\()/g;
      return escaped.replace(tokenRegex, (m, comment, str, kw, num, fn) => {
        if (comment) return `<span class="tok-comment">${comment}</span>`;
        if (str) return `<span class="tok-string">${str}</span>`;
        if (kw) return `<span class="tok-keyword">${kw}</span>`;
        if (num) return `<span class="tok-number">${num}</span>`;
        if (fn) return `<span class="tok-func">${fn}</span>`;
        return m;
      });
    }

    if (['py', 'python', 'bash', 'sh', 'shell', 'zsh', 'yaml', 'yml', 'nginx', 'conf', 'powershell', 'ps1', 'dockerfile'].includes(l)) {
      const tokenRegex =
        /(#[^\n]*)|(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|&#39;(?:\\.|[^&]|&(?!#39;))*?&#39;)|\b(def|class|return|if|elif|else|for|in|while|import|from|as|with|try|except|finally|raise|pass|lambda|and|or|not|is|None|True|False|async|await|echo|export|cd|ls|grep|cat|then|fi|done|do|server|location|upstream|proxy_pass|FROM|RUN|COPY|ADD|WORKDIR|EXPOSE|ENV|CMD|ENTRYPOINT|Get-Item|Set-Item|Select-Object|Where-Object|ForEach-Object|Test-Path)\b|\b(\d+(?:\.\d+)?)\b|\b([a-zA-Z_][\w]*)(?=\s*\()/g;
      return escaped.replace(tokenRegex, (m, comment, str, kw, num, fn) => {
        if (comment) return `<span class="tok-comment">${comment}</span>`;
        if (str) return `<span class="tok-string">${str}</span>`;
        if (kw) return `<span class="tok-keyword">${kw}</span>`;
        if (num) return `<span class="tok-number">${num}</span>`;
        if (fn) return `<span class="tok-func">${fn}</span>`;
        return m;
      });
    }

    if (['ini', 'properties', 'env', 'toml'].includes(l)) {
      return escaped
        .split('\n')
        .map((line) => {
          if (/^\s*[#;]/.test(line)) return `<span class="tok-comment">${line}</span>`;
          if (/^\s*\[.+\]\s*$/.test(line)) return `<span class="tok-keyword">${line}</span>`;
          const m = line.match(/^(\s*[^=:\s][^=:]*)(\s*[=:]\s*)(.*)$/);
          if (m) return `<span class="tok-prop">${m[1]}</span>${m[2]}<span class="tok-string">${m[3]}</span>`;
          return line;
        })
        .join('\n');
    }

    if (l === 'diff') {
      return escaped
        .split('\n')
        .map((line) => {
          if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
            return `<span class="tok-func">${line}</span>`;
          }
          if (line.startsWith('+')) return `<span class="diff-add">${line}</span>`;
          if (line.startsWith('-')) return `<span class="diff-del">${line}</span>`;
          return line;
        })
        .join('\n');
    }

    if (l === 'sql') {
      const tokenRegex =
        /(--[^\n]*)|(&#39;(?:\\.|[^&]|&(?!#39;))*?&#39;)|\b(SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|DROP|ALTER|JOIN|LEFT|RIGHT|INNER|OUTER|ON|GROUP|BY|ORDER|ASC|DESC|LIMIT|AS|AND|OR|NOT|NULL|IN|IS|DISTINCT|COUNT|SUM|AVG|MAX|MIN|UNION|HAVING|CASE|WHEN|THEN|ELSE|END)\b|\b(\d+(?:\.\d+)?)\b/gi;
      return escaped.replace(tokenRegex, (m, comment, str, kw, num) => {
        if (comment) return `<span class="tok-comment">${comment}</span>`;
        if (str) return `<span class="tok-string">${str}</span>`;
        if (kw) return `<span class="tok-keyword">${kw}</span>`;
        if (num) return `<span class="tok-number">${num}</span>`;
        return m;
      });
    }

    if (['html', 'xml', 'svg'].includes(l)) {
      return escaped.replace(
        /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?)([a-zA-Z][\w:-]*)([\s\S]*?)(\/?&gt;)/g,
        (m, comment, open, tag, attrs, close) => {
          if (comment) return `<span class="tok-comment">${comment}</span>`;
          const styledAttrs = attrs.replace(
            /([a-zA-Z_:][\w:.-]*)(=)(&quot;.*?&quot;)/g,
            '<span class="tok-prop">$1</span>$2<span class="tok-string">$3</span>'
          );
          return `${open}<span class="tok-keyword">${tag}</span>${styledAttrs}${close}`;
        }
      );
    }

    return escaped;
  }

  // 行内元素渲染
  function renderInline(text, currentFilePath, footnotesCtx = null) {
    const protectedTokens = [];
    const stash = (html) => {
      const idx = protectedTokens.length;
      protectedTokens.push(html);
      return `\u0000TOK${idx}\u0000`;
    };

    // 1. 提取行内代码（优先支持多反引号包裹，如 `` `code` ``）
    let s = String(text).replace(/(`+)([^\n]*?)\1/g, (_, _ticks, rawCode) => {
      const trimmed =
        rawCode.length >= 2 && rawCode.startsWith(' ') && rawCode.endsWith(' ') && /[^ ]/.test(rawCode)
          ? rawCode.slice(1, -1)
          : rawCode;
      return stash(`<code>${escapeHtml(trimmed)}</code>`);
    });

    // 2. 提取行内 LaTeX 数学公式：\(...\) 与 $...$（避开货币金额如 $100）
    s = s.replace(/\\\((.+?)\\\)/g, (_, tex) => stash(`<span class="math-inline">${renderMathHtml(tex.trim(), false)}</span>`));
    s = s.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)(?<!\\)\$/g, (match, tex) => {
      // 纯数字货币片段不按公式处理
      if (/^\d+(?:[.,]\d+)?$/.test(tex.trim())) return match;
      return stash(`<span class="math-inline">${renderMathHtml(tex.trim(), false)}</span>`);
    });

    // 3. 转义剩余 HTML 字符（同时白名单放行 <br>、<kbd>、<sup>、<sub>、<u>）
    s = escapeHtml(s)
      .replace(/&lt;br\s*\/?&gt;/gi, '<br />')
      .replace(/&lt;(kbd|sup|sub|u)&gt;(.*?)&lt;\/\1&gt;/gi, '<$1>$2</$1>');

    // 4. 图片 ![alt](url)（放入保护块避免裸链接正则重复匹配）
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, url, title) => {
      const safeUrl = resolveAssetUrl(url, currentFilePath);
      const titleAttr = title ? ` title="${title}"` : '';
      return stash(`<img src="${escapeHtml(safeUrl)}" alt="${alt}"${titleAttr} loading="lazy" />`);
    });

    // 5. 链接 [label](url)（放入保护块避免裸链接正则重复匹配）
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, label, url, title) => {
      const safeUrl = sanitizeLinkUrl(url);
      const isExternal = /^https?:\/\//i.test(safeUrl);
      const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const titleAttr = title ? ` title="${title}"` : '';
      return stash(`<a href="${escapeHtml(safeUrl)}"${targetAttr}${titleAttr}>${label}</a>`);
    });

    // 5.5 脚注引用 [^id]
    if (footnotesCtx && footnotesCtx.defs.size > 0) {
      s = s.replace(/\[\^([A-Za-z0-9_-]+)\]/g, (m, key) => {
        if (!footnotesCtx.defs.has(key)) return m;
        let num = footnotesCtx.order.indexOf(key) + 1;
        if (num === 0) {
          footnotesCtx.order.push(key);
          num = footnotesCtx.order.length;
        }
        return stash(
          `<sup class="footnote-ref" id="fnref-${key}"><a href="#fn-${key}">[${num}]</a></sup>`
        );
      });
    }

    // 5.8 裸链接自动识别（http:// / https://）
    s = s.replace(/(^|[\s(（【：:])(https?:\/\/[^\s<>"')）】\]]+)/g, (_, prefix, url) => {
      const cleanUrl = url.replace(/[.,;!?。，；！？]+$/, '');
      const trailing = url.slice(cleanUrl.length);
      return `${prefix}${stash(`<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${cleanUrl}</a>`)}${trailing}`;
    });

    // 6. 粗斜体、粗体、斜体、删除线、高亮 ==text==
    s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/___([^_\n]+)___/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(?<![\w])__([^_\n]+)__(?![\w])/g, '<strong>$1</strong>');
    s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
    s = s.replace(/(?<![\w])_([^_\n]+)_(?![\w])/g, '<em>$1</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');

    // 7. 还原保护块（行内代码、公式、图片、链接、脚注）
    s = s.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => protectedTokens[Number(idx)] || '');
    return s;
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    if (!line || !line.includes('-')) return false;
    const cells = splitTableRow(line);
    if (cells.length === 0) return false;
    return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
  }

  function getIndentWidth(spaces) {
    let width = 0;
    for (const ch of spaces) {
      width += ch === '\t' ? 2 : 1;
    }
    return width;
  }

  // 解析 YAML Frontmatter（仅位于文档最顶部）
  function parseFrontmatter(lines) {
    if (lines.length < 3 || lines[0].trim() !== '---') return null;
    let endIdx = -1;
    for (let j = 1; j < Math.min(lines.length, 40); j++) {
      if (lines[j].trim() === '---' || lines[j].trim() === '...') {
        endIdx = j;
        break;
      }
    }
    if (endIdx <= 1) return null;

    const entries = [];
    for (let j = 1; j < endIdx; j++) {
      const m = lines[j].match(/^([A-Za-z0-9_\u4e00-\u9fa5-]+)\s*:\s*(.*)$/);
      if (m) {
        entries.push({ key: m[1].trim(), val: m[2].trim().replace(/^["']|["']$/g, '') });
      }
    }
    if (entries.length === 0) return null;

    const chips = entries
      .filter((e) => e.val)
      .map(
        (e) =>
          `<div class="fm-item"><span class="fm-key">${escapeHtml(e.key)}</span><span class="fm-val">${escapeHtml(e.val)}</span></div>`
      )
      .join('');

    return {
      endIndex: endIdx + 1,
      html: `<div class="frontmatter-card" data-line-start="0" data-line-end="${endIdx}"><div class="fm-grid">${chips}</div></div>`,
    };
  }

  // 递归解析多级嵌套列表（支持 ul / ol 混排与任务复选框）
  function parseListBlock(lines, startIdx, baseIndent, currentFilePath, lineOffset = 0, footnotesCtx = null) {
    const total = lines.length;
    const firstMatch = lines[startIdx].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (!firstMatch) return { html: '', nextIndex: startIdx };

    const isOrdered = /\d+\./.test(firstMatch[2]);
    const tag = isOrdered ? 'ol' : 'ul';
    const items = [];
    let i = startIdx;

    while (i < total) {
      const cur = lines[i];
      if (/^\s*$/.test(cur)) {
        // 允许列表项之间有一个空行（若下一行仍是同级/更深列表）
        if (i + 1 < total) {
          const nextM = lines[i + 1].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
          if (nextM && getIndentWidth(nextM[1]) >= baseIndent) {
            i++;
            continue;
          }
        }
        break;
      }

      const m = cur.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (!m) break;

      const indent = getIndentWidth(m[1]);
      if (indent < baseIndent) break;

      // 更深缩进的子列表：挂载到上一条 <li> 内部
      if (indent > baseIndent) {
        const sub = parseListBlock(lines, i, indent, currentFilePath, lineOffset, footnotesCtx);
        if (items.length > 0) {
          items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, `${sub.html}</li>`);
        } else {
          items.push(`<li>${sub.html}</li>`);
        }
        i = sub.nextIndex;
        continue;
      }

      const curOrdered = /\d+\./.test(m[2]);
      if (curOrdered !== isOrdered) break;

      const itemLineIdx = i + lineOffset;
      const itemText = m[3];
      const taskMatch = !isOrdered && itemText.match(/^\[([ xX])\]\s+(.*)$/);
      if (taskMatch) {
        const checked = taskMatch[1].toLowerCase() === 'x';
        items.push(
          `<li class="task-item ${checked ? 'checked' : ''}" data-line-start="${itemLineIdx}" data-line-end="${itemLineIdx}">` +
            `<input type="checkbox" data-task-line="${itemLineIdx}" ${checked ? 'checked' : ''} />` +
            `<span class="task-text">${renderInline(taskMatch[2], currentFilePath, footnotesCtx)}</span>` +
          `</li>`
        );
      } else {
        items.push(`<li data-line-start="${itemLineIdx}" data-line-end="${itemLineIdx}">${renderInline(itemText, currentFilePath, footnotesCtx)}</li>`);
      }
      i++;
    }

    const listStart = startIdx + lineOffset;
    const listEnd = Math.max(startIdx, i - 1) + lineOffset;
    return {
      html: `<${tag} data-line-start="${listStart}" data-line-end="${listEnd}">${items.join('')}</${tag}>`,
      nextIndex: i,
    };
  }

  const CALLOUT_LABELS = {
    NOTE: '提示 (NOTE)',
    TIP: '技巧 (TIP)',
    IMPORTANT: '重要 (IMPORTANT)',
    WARNING: '注意 (WARNING)',
    CAUTION: '警告 (CAUTION)',
  };

  function parseMarkdown(markdownText, options = {}) {
    const currentFilePath = options.currentFilePath || '';
    const isNested = Boolean(options._nested);
    const lineOffset = Number(options._lineOffset || 0);
    const lines = String(markdownText || '').replace(/\r\n?/g, '\n').split('\n');
    const htmlParts = [];
    const headings = [];
    const mermaidBlocks = [];
    const usedIds = new Set();

    // 预扫描脚注定义 [^id]: 说明内容（仅顶层）
    const footnotesCtx = options._footnotesCtx || { defs: new Map(), order: [] };
    if (!isNested) {
      let inFence = false;
      for (let idx = 0; idx < lines.length; idx++) {
        if (/^\s*(`{3,}|~{3,})/.test(lines[idx])) {
          inFence = !inFence;
          continue;
        }
        if (inFence) continue;
        const fnDef = lines[idx].match(/^\[\^([A-Za-z0-9_-]+)\]:\s+(.+)$/);
        if (fnDef) {
          footnotesCtx.defs.set(fnDef[1], fnDef[2].trim());
        }
      }
    }

    let i = 0;
    const total = lines.length;

    // 0. 顶层文档支持 YAML Frontmatter
    if (!isNested) {
      const fm = parseFrontmatter(lines);
      if (fm) {
        htmlParts.push(fm.html);
        i = fm.endIndex;
      }
    }

    while (i < total) {
      const line = lines[i];

      // 跳过空行
      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }

      // 跳过脚注定义行（统一在文档底部渲染）
      if (!isNested && /^\[\^([A-Za-z0-9_-]+)\]:\s+(.+)$/.test(line)) {
        i++;
        continue;
      }

      // 0.5 折叠块 <details> ... </details>
      if (/^\s*<details(\s+open)?\s*>\s*$/i.test(line)) {
        const blockStart = i + lineOffset;
        const isOpen = /\bopen\b/i.test(line);
        let summaryText = '点击展开详情';
        const innerLines = [];
        i++;
        let bodyOffset = i + lineOffset;
        if (i < total) {
          const sumMatch = lines[i].match(/^\s*<summary>(.*?)<\/summary>\s*$/i);
          if (sumMatch) {
            summaryText = sumMatch[1].trim() || summaryText;
            i++;
            bodyOffset = i + lineOffset;
          }
        }
        while (i < total && !/^\s*<\/details>\s*$/i.test(lines[i])) {
          innerLines.push(lines[i]);
          i++;
        }
        const blockEnd = Math.min(i, total - 1) + lineOffset;
        i++; // 跳过 </details>
        const sub = parseMarkdown(innerLines.join('\n'), {
          ...options,
          _nested: true,
          _lineOffset: bodyOffset,
          _footnotesCtx: footnotesCtx,
        });
        mermaidBlocks.push(...sub.mermaidBlocks);
        htmlParts.push(
          `<details class="md-details"${isOpen ? ' open' : ''} data-line-start="${blockStart}" data-line-end="${blockEnd}">` +
            `<summary>${renderInline(summaryText, currentFilePath, footnotesCtx)}</summary>` +
            `<div class="md-details-body">${sub.html}</div>` +
          `</details>`
        );
        continue;
      }

      // 1. 围栏代码块 ```lang（含 Mermaid 图表）
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/);
      if (fenceMatch) {
        const blockStart = i + lineOffset;
        const fence = fenceMatch[1];
        const lang = (fenceMatch[2] || 'text').toLowerCase();
        const codeLines = [];
        i++;
        while (i < total && !lines[i].trim().startsWith(fence)) {
          codeLines.push(lines[i]);
          i++;
        }
        const blockEnd = Math.min(i, total - 1) + lineOffset;
        i++; // 跳过闭合围栏
        const rawCode = codeLines.join('\n');

        if (lang === 'mermaid') {
          const mmdId = `mmd-${mermaidBlocks.length}`;
          mermaidBlocks.push({ id: mmdId, code: rawCode });
          htmlParts.push(
            `<div class="mermaid-block-wrap" data-mermaid-id="${mmdId}" data-line-start="${blockStart}" data-line-end="${blockEnd}">` +
              `<div class="code-block-header mermaid-header">` +
                `<span class="code-lang">Mermaid 图表</span>` +
                `<div class="mermaid-actions">` +
                  `<button class="code-copy-btn" type="button" data-mermaid-act="zoom" title="全屏放大并支持缩放拖拽">放大查看</button>` +
                  `<button class="code-copy-btn" type="button" data-mermaid-act="png" title="导出高清 PNG 图片">导出 PNG</button>` +
                  `<button class="code-copy-btn" type="button" data-mermaid-act="svg" title="导出矢量 SVG 文件">导出 SVG</button>` +
                  `<button class="code-copy-btn" type="button" data-mermaid-act="toggle-source" title="切换查看 Mermaid 源码">源码</button>` +
                  `<button class="code-copy-btn" type="button" data-mermaid-act="copy">复制代码</button>` +
                `</div>` +
              `</div>` +
              `<div class="mermaid-canvas" data-mermaid-target="${mmdId}">` +
                `<div class="mermaid-loading">正在渲染 Mermaid 图表...</div>` +
              `</div>` +
              `<pre class="mermaid-source hidden"><code class="code-block-content">${escapeHtml(rawCode)}</code></pre>` +
            `</div>`
          );
          continue;
        }

        const highlighted = highlightCode(rawCode, lang);
        htmlParts.push(
          `<div class="code-block-wrap" data-line-start="${blockStart}" data-line-end="${blockEnd}">` +
            `<div class="code-block-header">` +
              `<span class="code-lang">${escapeHtml(lang)}</span>` +
              `<button class="code-copy-btn" type="button">复制代码</button>` +
            `</div>` +
            `<pre><code class="code-block-content" data-raw="${escapeHtml(rawCode)}">${highlighted}</code></pre>` +
          `</div>`
        );
        continue;
      }

      // 1.5 块级数学公式 $$ ... $$ 或 \[ ... \]
      const singleLineMath = line.trim().match(/^\$\$(.+?)\$\$$/);
      if (singleLineMath) {
        const ln = i + lineOffset;
        htmlParts.push(`<div class="math-block" data-line-start="${ln}" data-line-end="${ln}">${renderMathHtml(singleLineMath[1].trim(), true)}</div>`);
        i++;
        continue;
      }
      if (line.trim() === '$$' || line.trim() === '\\[') {
        const blockStart = i + lineOffset;
        const endToken = line.trim() === '$$' ? '$$' : '\\]';
        const mathLines = [];
        i++;
        while (i < total && lines[i].trim() !== endToken) {
          mathLines.push(lines[i]);
          i++;
        }
        const blockEnd = Math.min(i, total - 1) + lineOffset;
        i++; // 跳过闭合符
        htmlParts.push(`<div class="math-block" data-line-start="${blockStart}" data-line-end="${blockEnd}">${renderMathHtml(mathLines.join('\n').trim(), true)}</div>`);
        continue;
      }

      // 2. 标题 # ~ ######
      const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (headingMatch) {
        const ln = i + lineOffset;
        const level = headingMatch[1].length;
        const rawTitle = headingMatch[2];
        const id = slugify(rawTitle, usedIds);
        headings.push({ level, text: rawTitle.replace(/[*_`~]/g, ''), id });
        htmlParts.push(`<h${level} id="${id}" data-line-start="${ln}" data-line-end="${ln}">${renderInline(rawTitle, currentFilePath, footnotesCtx)}</h${level}>`);
        i++;
        continue;
      }

      // 3. 分割线 --- / *** / ___
      if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) {
        const ln = i + lineOffset;
        htmlParts.push(`<hr data-line-start="${ln}" data-line-end="${ln}" />`);
        i++;
        continue;
      }

      // 4. 引用块与 GitHub Callout
      if (/^\s*>\s?/.test(line)) {
        const quoteStart = i + lineOffset;
        const quoteLines = [];
        while (i < total && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        const quoteEnd = Math.max(quoteStart, i - 1 + lineOffset);
        const calloutMatch = quoteLines[0].match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
        if (calloutMatch) {
          const type = calloutMatch[1].toUpperCase();
          const sub = parseMarkdown(quoteLines.slice(1).join('\n'), {
            ...options,
            _nested: true,
            _lineOffset: quoteStart + 1,
            _footnotesCtx: footnotesCtx,
          });
          mermaidBlocks.push(...sub.mermaidBlocks);
          htmlParts.push(
            `<div class="callout callout-${type.toLowerCase()}" data-line-start="${quoteStart}" data-line-end="${quoteEnd}">` +
              `<div class="callout-title">${CALLOUT_LABELS[type] || type}</div>` +
              `<div class="callout-body">${sub.html}</div>` +
            `</div>`
          );
        } else {
          const sub = parseMarkdown(quoteLines.join('\n'), {
            ...options,
            _nested: true,
            _lineOffset: quoteStart,
            _footnotesCtx: footnotesCtx,
          });
          mermaidBlocks.push(...sub.mermaidBlocks);
          htmlParts.push(`<blockquote data-line-start="${quoteStart}" data-line-end="${quoteEnd}">${sub.html}</blockquote>`);
        }
        continue;
      }

      // 5. GFM 表格
      if (line.includes('|') && i + 1 < total && isTableSeparator(lines[i + 1])) {
        const tableStart = i + lineOffset;
        const headers = splitTableRow(line);
        const aligns = splitTableRow(lines[i + 1]).map((cell) => {
          if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
          if (cell.endsWith(':')) return 'right';
          return 'left';
        });
        i += 2;
        const rows = [];
        while (i < total && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
          rows.push({ lineIdx: i + lineOffset, cells: splitTableRow(lines[i]) });
          i++;
        }
        const tableEnd = Math.max(tableStart + 1, i - 1 + lineOffset);
        const ths = headers
          .map((h, idx) => `<th style="text-align:${aligns[idx] || 'left'}">${renderInline(h, currentFilePath, footnotesCtx)}</th>`)
          .join('');
        const trs = rows
          .map((r) => {
            const tds = headers
              .map((_, idx) => `<td style="text-align:${aligns[idx] || 'left'}">${renderInline(r.cells[idx] || '', currentFilePath, footnotesCtx)}</td>`)
              .join('');
            return `<tr data-line-start="${r.lineIdx}" data-line-end="${r.lineIdx}">${tds}</tr>`;
          })
          .join('');
        htmlParts.push(
          `<div class="table-wrap" data-line-start="${tableStart}" data-line-end="${tableEnd}">` +
            `<table><thead><tr data-line-start="${tableStart}" data-line-end="${tableStart}">${ths}</tr></thead><tbody>${trs}</tbody></table>` +
          `</div>`
        );
        continue;
      }

      // 6. 无序列表 / 有序列表 / 任务列表（支持多级嵌套）
      const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (listMatch) {
        const parsedList = parseListBlock(lines, i, getIndentWidth(listMatch[1]), currentFilePath, lineOffset, footnotesCtx);
        htmlParts.push(parsedList.html);
        i = parsedList.nextIndex;
        continue;
      }

      // 7. 普通段落（合并连续文本行）
      const paraStart = i + lineOffset;
      const paraLines = [];
      while (
        i < total &&
        !/^\s*$/.test(lines[i]) &&
        !/^\s*<details(\s+open)?\s*>\s*$/i.test(lines[i]) &&
        !(!isNested && /^\[\^([A-Za-z0-9_-]+)\]:\s+(.+)$/.test(lines[i])) &&
        !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
        lines[i].trim() !== '$$' &&
        lines[i].trim() !== '\\[' &&
        !/^\$\$(.+?)\$\$$/.test(lines[i].trim()) &&
        !/^#{1,6}\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(lines[i]) &&
        !/^(\s*)([-*+]|\d+\.)\s+/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < total && isTableSeparator(lines[i + 1]))
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      const paraEnd = Math.max(paraStart, i - 1 + lineOffset);
      const paraHtml = paraLines.map((l) => renderInline(l, currentFilePath, footnotesCtx)).join('<br />');
      htmlParts.push(`<p data-line-start="${paraStart}" data-line-end="${paraEnd}">${paraHtml}</p>`);
    }

    // 8. 顶层渲染已引用的脚注区
    if (!isNested && footnotesCtx.order.length > 0) {
      const fnItems = footnotesCtx.order
        .map((key) => {
          const defText = footnotesCtx.defs.get(key) || '';
          return (
            `<li id="fn-${key}">` +
              `${renderInline(defText, currentFilePath, null)} ` +
              `<a class="footnote-back" href="#fnref-${key}" title="返回正文">↩</a>` +
            `</li>`
          );
        })
        .join('');
      htmlParts.push(`<section class="footnotes"><hr /><ol>${fnItems}</ol></section>`);
    }

    return {
      html: htmlParts.join('\n'),
      headings,
      mermaidBlocks,
    };
  }

  global.MarkPaneParser = { parseMarkdown };
})(window);
