/**
 * MarkPane 前端主控制器
 * 负责三栏布局管理、文件树交互、编辑器操作、实时预览、滚动同步、SSE 监听与 HTML 导出
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'markpane_prefs_v1';

  // 应用状态
  const state = {
    rootDir: '',
    tree: [],
    activePath: null,
    readOnly: false,
    openTabs: [],
    droppedFile: null, // { name, handle }：直接拖入浏览器的本地文件
    savedContent: '',
    dirty: false,
    searchQuery: '',
    searchMode: 'name', // 'name' | 'content'
    expandedDirs: new Set(['guides', 'notes']),
    panes: { sidebar: true, editor: true, preview: true },
    sidebarWidth: 260,
    editorRatio: 0.48,
    syncScroll: true,
    autoSave: true,
    wideMode: false,
    tocOpen: false,
    theme: 'light',
    fontScale: 0,
    recentDirs: [],
    isSaving: false,
    lastOwnSaveAt: 0,
  };

  // 读取持久化偏好
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (saved.panes) Object.assign(state.panes, saved.panes);
    if (typeof saved.sidebarWidth === 'number') state.sidebarWidth = saved.sidebarWidth;
    if (typeof saved.editorRatio === 'number') state.editorRatio = saved.editorRatio;
    if (typeof saved.syncScroll === 'boolean') state.syncScroll = saved.syncScroll;
    if (typeof saved.autoSave === 'boolean') state.autoSave = saved.autoSave;
    if (typeof saved.wideMode === 'boolean') state.wideMode = saved.wideMode;
    if (typeof saved.tocOpen === 'boolean') state.tocOpen = saved.tocOpen;
    if (saved.theme === 'dark' || saved.theme === 'light') state.theme = saved.theme;
    if (typeof saved.fontScale === 'number') state.fontScale = Math.max(-2, Math.min(4, saved.fontScale));
    if (Array.isArray(saved.recentDirs)) state.recentDirs = saved.recentDirs.slice(0, 8);
  } catch {
    // 忽略损坏的本地缓存
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          panes: state.panes,
          sidebarWidth: state.sidebarWidth,
          editorRatio: state.editorRatio,
          syncScroll: state.syncScroll,
          autoSave: state.autoSave,
          wideMode: state.wideMode,
          tocOpen: state.tocOpen,
          theme: state.theme,
          fontScale: state.fontScale,
          recentDirs: state.recentDirs,
        })
      );
    } catch {
      // 忽略存储限制
    }
  }

  function recordRecentDir(dirPath) {
    if (!dirPath) return;
    state.recentDirs = [dirPath, ...state.recentDirs.filter((d) => d !== dirPath)].slice(0, 8);
    savePrefs();
  }

  // DOM 引用
  const el = {
    sidebarPane: document.getElementById('sidebar-pane'),
    editorPane: document.getElementById('editor-pane'),
    previewPane: document.getElementById('preview-pane'),
    resizerLeft: document.getElementById('resizer-left'),
    resizerRight: document.getElementById('resizer-right'),

    toggleSidebarBtn: document.getElementById('toggle-sidebar-btn'),
    toggleEditorBtn: document.getElementById('toggle-editor-btn'),
    togglePreviewBtn: document.getElementById('toggle-preview-btn'),

    currentFileLabel: document.getElementById('current-file-label'),
    readonlyBadge: document.getElementById('readonly-badge'),
    dirtyIndicator: document.getElementById('dirty-indicator'),
    saveStatus: document.getElementById('save-status'),
    tabsBar: document.getElementById('tabs-bar'),

    rootDirDisplay: document.getElementById('root-dir-display'),
    switchDirBtn: document.getElementById('switch-dir-btn'),
    fileSearchInput: document.getElementById('file-search-input'),
    fileSearchClear: document.getElementById('file-search-clear'),
    searchModeNameBtn: document.getElementById('search-mode-name'),
    searchModeContentBtn: document.getElementById('search-mode-content'),
    newFileBtn: document.getElementById('new-file-btn'),
    newFolderBtn: document.getElementById('new-folder-btn'),
    refreshTreeBtn: document.getElementById('refresh-tree-btn'),
    fileTree: document.getElementById('file-tree'),
    fileCountLabel: document.getElementById('file-count-label'),
    sseStatus: document.getElementById('sse-status'),
    sseStatusText: document.getElementById('sse-status-text'),

    mdEditor: document.getElementById('md-editor'),
    editorBackdrop: document.getElementById('editor-backdrop'),
    editorHighlights: document.getElementById('editor-highlights'),
    syncLocateBadge: document.getElementById('sync-locate-badge'),
    calloutMenuBtn: document.getElementById('callout-menu-btn'),
    calloutMenu: document.getElementById('callout-menu'),
    insertImageBtn: document.getElementById('insert-image-btn'),
    imageFileInput: document.getElementById('image-file-input'),
    editorReplaceToggleBtn: document.getElementById('editor-replace-toggle-btn'),
    editorReplaceBar: document.getElementById('editor-replace-bar'),
    replaceFindInput: document.getElementById('replace-find-input'),
    replaceWithInput: document.getElementById('replace-with-input'),
    replaceMatchCount: document.getElementById('replace-match-count'),
    replaceNextBtn: document.getElementById('replace-next-btn'),
    replaceOneBtn: document.getElementById('replace-one-btn'),
    replaceAllBtn: document.getElementById('replace-all-btn'),
    replaceCloseBtn: document.getElementById('replace-close-btn'),
    saveBtn: document.getElementById('save-btn'),
    cursorPos: document.getElementById('cursor-pos'),
    wordStats: document.getElementById('word-stats'),

    previewScroll: document.getElementById('preview-scroll'),
    previewContent: document.getElementById('preview-content'),
    tocDrawer: document.getElementById('toc-drawer'),
    tocList: document.getElementById('toc-list'),
    tocToggleBtn: document.getElementById('toc-toggle-btn'),
    tocCloseBtn: document.getElementById('toc-close-btn'),
    wideModeBtn: document.getElementById('wide-mode-btn'),
    printBtn: document.getElementById('print-btn'),
    docSearchToggleBtn: document.getElementById('doc-search-toggle-btn'),
    copyRichBtn: document.getElementById('copy-rich-btn'),
    docSearchBar: document.getElementById('doc-search-bar'),
    docSearchInput: document.getElementById('doc-search-input'),
    docSearchCount: document.getElementById('doc-search-count'),
    docSearchPrev: document.getElementById('doc-search-prev'),
    docSearchNext: document.getElementById('doc-search-next'),
    docSearchClose: document.getElementById('doc-search-close'),

    lightboxBackdrop: document.getElementById('lightbox-backdrop'),
    lightboxTitle: document.getElementById('lightbox-title'),
    lightboxStage: document.getElementById('lightbox-stage'),
    lightboxContent: document.getElementById('lightbox-content'),
    lbZoomIn: document.getElementById('lb-zoom-in'),
    lbZoomOut: document.getElementById('lb-zoom-out'),
    lbZoomReset: document.getElementById('lb-zoom-reset'),
    lbZoomLabel: document.getElementById('lb-zoom-label'),
    lbExportPng: document.getElementById('lb-export-png'),
    lbClose: document.getElementById('lb-close'),

    historyBtn: document.getElementById('history-btn'),
    syncScrollBtn: document.getElementById('sync-scroll-btn'),
    autosaveBtn: document.getElementById('autosave-btn'),
    exportHtmlBtn: document.getElementById('export-html-btn'),
    fontDecBtn: document.getElementById('font-dec-btn'),
    fontIncBtn: document.getElementById('font-inc-btn'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    themeIconSun: document.getElementById('theme-icon-sun'),
    themeIconMoon: document.getElementById('theme-icon-moon'),

    externalBanner: document.getElementById('external-banner'),
    reloadExternalBtn: document.getElementById('reload-external-btn'),
    dismissExternalBtn: document.getElementById('dismiss-external-btn'),

    droppedBanner: document.getElementById('dropped-banner'),
    droppedBannerText: document.getElementById('dropped-banner-text'),
    importDroppedBtn: document.getElementById('import-dropped-btn'),
    dismissDroppedBtn: document.getElementById('dismiss-dropped-btn'),
    dropOverlay: document.getElementById('drop-overlay'),

    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalDesc: document.getElementById('modal-desc'),
    modalInput: document.getElementById('modal-input'),
    modalRecentDirs: document.getElementById('modal-recent-dirs'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalConfirmBtn: document.getElementById('modal-confirm-btn'),

    readonlyModalBackdrop: document.getElementById('readonly-modal-backdrop'),
    readonlyModalDesc: document.getElementById('readonly-modal-desc'),
    readonlyModalClose: document.getElementById('readonly-modal-close'),
    readonlyCancelBtn: document.getElementById('readonly-cancel-btn'),
    readonlySaveAsBtn: document.getElementById('readonly-saveas-btn'),
    readonlyUnlockBtn: document.getElementById('readonly-unlock-btn'),

    historyModalBackdrop: document.getElementById('history-modal-backdrop'),
    historyModalTitle: document.getElementById('history-modal-title'),
    historyModalClose: document.getElementById('history-modal-close'),
    historyCloseFooterBtn: document.getElementById('history-close-footer-btn'),
    historyList: document.getElementById('history-list'),
    historyPreviewCode: document.getElementById('history-preview-code'),
    historyRestoreBtn: document.getElementById('history-restore-btn'),

    toastContainer: document.getElementById('toast-container'),
  };

  // =========================================================
  // 工具方法：Toast & Modal & API
  // =========================================================
  function showToast(message, isError = false) {
    const item = document.createElement('div');
    item.className = `toast${isError ? ' error' : ''}`;
    item.textContent = message;
    el.toastContainer.appendChild(item);
    requestAnimationFrame(() => item.classList.add('show'));
    setTimeout(() => {
      item.classList.remove('show');
      setTimeout(() => item.remove(), 220);
    }, 2400);
  }

  function openModal({
    title,
    desc = '',
    defaultValue = '',
    placeholder = '',
    showInput = true,
    confirmText = '确定',
    danger = false,
    recentDirs = null,
  }) {
    return new Promise((resolve) => {
      el.modalTitle.textContent = title;
      el.modalDesc.textContent = desc;
      el.modalDesc.classList.toggle('hidden', !desc);
      el.modalInput.classList.toggle('hidden', !showInput);
      el.modalInput.value = defaultValue;
      el.modalInput.placeholder = placeholder;
      el.modalConfirmBtn.textContent = confirmText;
      el.modalConfirmBtn.classList.toggle('danger', danger);
      el.modalBackdrop.classList.remove('hidden');

      const cleanup = (result) => {
        el.modalBackdrop.classList.add('hidden');
        if (el.modalRecentDirs) {
          el.modalRecentDirs.classList.add('hidden');
          el.modalRecentDirs.innerHTML = '';
        }
        el.modalConfirmBtn.onclick = null;
        el.modalCancelBtn.onclick = null;
        el.modalCloseBtn.onclick = null;
        el.modalBackdrop.onclick = null;
        el.modalInput.onkeydown = null;
        resolve(result);
      };

      if (el.modalRecentDirs && Array.isArray(recentDirs) && recentDirs.length > 0) {
        el.modalRecentDirs.innerHTML = `<div class="recent-dirs-title">最近打开的目录（点击直接切换）：</div>`;
        for (const dir of recentDirs) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'recent-dir-item';
          btn.textContent = dir;
          btn.title = dir;
          btn.onclick = () => cleanup(dir);
          el.modalRecentDirs.appendChild(btn);
        }
        el.modalRecentDirs.classList.remove('hidden');
      } else if (el.modalRecentDirs) {
        el.modalRecentDirs.classList.add('hidden');
        el.modalRecentDirs.innerHTML = '';
      }

      if (showInput) {
        setTimeout(() => {
          el.modalInput.focus();
          el.modalInput.select();
        }, 20);
      }

      el.modalConfirmBtn.onclick = () => cleanup(showInput ? el.modalInput.value.trim() : true);
      el.modalCancelBtn.onclick = () => cleanup(null);
      el.modalCloseBtn.onclick = () => cleanup(null);
      el.modalBackdrop.onclick = (e) => {
        if (e.target === el.modalBackdrop) cleanup(null);
      };
      el.modalInput.onkeydown = (e) => {
        if (e.key === 'Enter') cleanup(el.modalInput.value.trim());
        if (e.key === 'Escape') cleanup(null);
      };
    });
  }

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `请求失败 (${res.status})`);
      err.status = res.status;
      err.code = data.code || '';
      err.payload = data;
      throw err;
    }
    return data;
  }

  function applyFontScale() {
    const edSize = 14 + state.fontScale;
    const pvSize = 15 + state.fontScale;
    document.documentElement.style.setProperty('--editor-font-size', `${edSize}px`);
    document.documentElement.style.setProperty('--preview-font-size', `${pvSize}px`);
    if (editorMeasureEl) {
      editorMeasureEl.style.fontSize = `${edSize}px`;
    }
    invalidateSyncMetrics();
  }

  // =========================================================
  // 主题与三栏布局控制
  // =========================================================
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    el.themeIconSun.classList.toggle('hidden', state.theme === 'dark');
    el.themeIconMoon.classList.toggle('hidden', state.theme === 'light');
  }

  function applyLayout() {
    const { sidebar, editor, preview } = state.panes;

    el.sidebarPane.classList.toggle('collapsed', !sidebar);
    el.editorPane.classList.toggle('collapsed', !editor);
    el.previewPane.classList.toggle('collapsed', !preview);

    el.toggleSidebarBtn.classList.toggle('active', sidebar);
    el.toggleEditorBtn.classList.toggle('active', editor);
    el.togglePreviewBtn.classList.toggle('active', preview);

    // 仅当两侧面板均可见时显示分隔条
    el.resizerLeft.classList.toggle('hidden', !(sidebar && (editor || preview)));
    el.resizerRight.classList.toggle('hidden', !(editor && preview));

    // 应用宽度比例
    el.sidebarPane.style.flex = `0 0 ${state.sidebarWidth}px`;
    el.sidebarPane.style.width = `${state.sidebarWidth}px`;

    if (editor && preview) {
      const edPct = Math.round(state.editorRatio * 1000) / 10;
      const pvPct = Math.round((1 - state.editorRatio) * 1000) / 10;
      el.editorPane.style.flex = `1 1 ${edPct}%`;
      el.previewPane.style.flex = `1 1 ${pvPct}%`;
    } else if (editor) {
      el.editorPane.style.flex = '1 1 100%';
    } else if (preview) {
      el.previewPane.style.flex = '1 1 100%';
    }

    el.syncScrollBtn.classList.toggle('active', state.syncScroll);
    el.autosaveBtn.classList.toggle('active', state.autoSave);
    el.tocDrawer.classList.toggle('hidden', !state.tocOpen);
    el.tocToggleBtn.classList.toggle('active', state.tocOpen);
    el.previewScroll.classList.toggle('wide', state.wideMode);
    el.wideModeBtn.textContent = state.wideMode ? '宽屏阅读' : '标准宽度';
    el.wideModeBtn.classList.toggle('active', state.wideMode);
  }

  function togglePane(key) {
    const openCount = Object.values(state.panes).filter(Boolean).length;
    if (state.panes[key] && openCount <= 1) {
      showToast('至少需要保留一个面板可见');
      return;
    }
    state.panes[key] = !state.panes[key];
    applyLayout();
    savePrefs();
  }

  // 分隔条拖拽调整
  function initResizers() {
    const setupDrag = (resizerEl, mode) => {
      resizerEl.addEventListener('mousedown', (e) => {
        e.preventDefault();
        resizerEl.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMove = (ev) => {
          if (mode === 'sidebar') {
            const next = Math.max(180, Math.min(460, ev.clientX));
            state.sidebarWidth = next;
          } else if (mode === 'split') {
            const sidebarOffset = state.panes.sidebar ? state.sidebarWidth + 5 : 0;
            const avail = Math.max(300, window.innerWidth - sidebarOffset - 5);
            const relX = ev.clientX - sidebarOffset;
            state.editorRatio = Math.max(0.22, Math.min(0.78, relX / avail));
          }
          applyLayout();
        };

        const onUp = () => {
          resizerEl.classList.remove('dragging');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          savePrefs();
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    };

    setupDrag(el.resizerLeft, 'sidebar');
    setupDrag(el.resizerRight, 'split');
  }

  // =========================================================
  // 文件树渲染与操作
  // =========================================================
  function countMarkdownFiles(nodes) {
    let count = 0;
    for (const node of nodes) {
      if (node.type === 'file') count++;
      else if (node.children) count += countMarkdownFiles(node.children);
    }
    return count;
  }

  function findFirstFile(nodes) {
    for (const node of nodes) {
      if (node.type === 'file') return node.path;
      if (node.children) {
        const found = findFirstFile(node.children);
        if (found) return found;
      }
    }
    return null;
  }

  function filterTree(nodes, query) {
    if (!query) return nodes;
    const q = query.toLowerCase();
    const result = [];
    for (const node of nodes) {
      if (node.type === 'file') {
        if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) {
          result.push(node);
        }
      } else {
        const matchedChildren = filterTree(node.children || [], query);
        if (matchedChildren.length > 0 || node.name.toLowerCase().includes(q)) {
          result.push({ ...node, children: matchedChildren });
        }
      }
    }
    return result;
  }

  function renderFileTree() {
    el.fileTree.innerHTML = '';
    const totalFiles = countMarkdownFiles(state.tree);
    el.fileCountLabel.textContent = `${totalFiles} 个文件`;

    const filtered = filterTree(state.tree, state.searchQuery);
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tree-empty';
      empty.textContent = state.searchQuery
        ? `未找到匹配 "${state.searchQuery}" 的文件`
        : '当前目录暂无 .md 文件，点击上方“新建文件”开始写作';
      el.fileTree.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();

    const renderNodes = (nodes, depth) => {
      for (const node of nodes) {
        const row = document.createElement('div');
        row.className = 'tree-row';
        row.style.paddingLeft = `${8 + depth * 14}px`;

        if (node.type === 'dir') {
          const isOpen = Boolean(state.searchQuery) || state.expandedDirs.has(node.path);
          row.innerHTML = `
            <span class="tree-chevron ${isOpen ? 'open' : ''}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </span>
            <svg class="tree-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            </svg>
            <span class="tree-name" title="${node.path}">${node.name}</span>
            <span class="tree-actions">
              <button class="tree-action-btn" data-act="new-in-dir" title="在此目录新建文件">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
              </button>
              <button class="tree-action-btn danger" data-act="delete" title="删除目录">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                </svg>
              </button>
            </span>
          `;

          row.addEventListener('click', (e) => {
            const actBtn = e.target.closest('[data-act]');
            if (actBtn) {
              e.stopPropagation();
              if (actBtn.dataset.act === 'new-in-dir') handleCreateFile(`${node.path}/`);
              if (actBtn.dataset.act === 'delete') handleDeletePath(node.path, true);
              return;
            }
            if (state.expandedDirs.has(node.path)) state.expandedDirs.delete(node.path);
            else state.expandedDirs.add(node.path);
            renderFileTree();
          });

          fragment.appendChild(row);
          if (isOpen && node.children && node.children.length > 0) {
            renderNodes(node.children, depth + 1);
          }
        } else {
          if (node.path === state.activePath) {
            row.classList.add('active');
          }
          row.innerHTML = `
            <span class="tree-chevron"></span>
            <svg class="tree-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
            <span class="tree-name" title="${node.path}">${node.name}</span>
            <span class="tree-actions">
              <button class="tree-action-btn" data-act="rename" title="重命名">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 20h9"></path>
                  <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"></path>
                </svg>
              </button>
              <button class="tree-action-btn danger" data-act="delete" title="删除文件">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                </svg>
              </button>
            </span>
          `;

          row.addEventListener('click', (e) => {
            const actBtn = e.target.closest('[data-act]');
            if (actBtn) {
              e.stopPropagation();
              if (actBtn.dataset.act === 'rename') handleRenamePath(node.path);
              if (actBtn.dataset.act === 'delete') handleDeletePath(node.path, false);
              return;
            }
            openFile(node.path);
          });

          fragment.appendChild(row);
        }
      }
    };

    renderNodes(filtered, 0);
    el.fileTree.appendChild(fragment);
  }

  async function loadTree(autoOpenFirst = false) {
    try {
      const data = await apiRequest('/api/tree');
      state.rootDir = data.rootDir;
      state.tree = data.tree;
      recordRecentDir(state.rootDir);
      el.rootDirDisplay.textContent = state.rootDir;
      el.rootDirDisplay.title = state.rootDir;
      if (state.searchMode === 'content' && state.searchQuery) {
        runFullTextSearch(state.searchQuery);
      } else {
        renderFileTree();
      }

      if (autoOpenFirst && !state.activePath && !state.droppedFile) {
        const urlFile = new URLSearchParams(window.location.search).get('file');
        let opened = false;
        if (urlFile) {
          opened = await openFile(urlFile, true, true);
        }
        if (!opened) {
          const first = findFirstFile(state.tree);
          if (first) {
            await openFile(first);
          } else {
            renderPreview();
          }
        }
      }
    } catch (err) {
      showToast(`读取目录失败: ${err.message}`, true);
    }
  }

  // =========================================================
  // 多文件标签页栏 & 全目录正文检索
  // =========================================================
  function renderTabs() {
    if (!el.tabsBar) return;
    if (state.openTabs.length === 0) {
      el.tabsBar.classList.add('hidden');
      el.tabsBar.innerHTML = '';
      return;
    }
    el.tabsBar.classList.remove('hidden');
    el.tabsBar.innerHTML = '';

    for (const tabPath of state.openTabs) {
      const item = document.createElement('div');
      item.className = `tab-item${tabPath === state.activePath ? ' active' : ''}`;
      item.title = tabPath;
      const baseName = tabPath.split('/').pop();
      item.innerHTML = `<span class="tab-title">${baseName}</span><button class="tab-close" type="button" title="关闭标签">×</button>`;

      item.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close')) {
          e.stopPropagation();
          closeTab(tabPath);
          return;
        }
        if (tabPath !== state.activePath) openFile(tabPath);
      });

      item.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          closeTab(tabPath);
        }
      });

      el.tabsBar.appendChild(item);
    }
  }

  function addOpenTab(relPath) {
    if (!relPath) return;
    if (!state.openTabs.includes(relPath)) {
      state.openTabs.push(relPath);
    }
    renderTabs();
  }

  function closeTab(relPath) {
    const idx = state.openTabs.indexOf(relPath);
    if (idx === -1) return;
    state.openTabs.splice(idx, 1);
    if (state.activePath === relPath) {
      const next = state.openTabs[idx] || state.openTabs[idx - 1] || null;
      if (next) {
        openFile(next);
      } else {
        state.activePath = null;
        state.readOnly = false;
        state.savedContent = '';
        state.dirty = false;
        el.mdEditor.value = '';
        el.currentFileLabel.textContent = '未选择文件';
        updateDirtyUI();
        updateEditorStats();
        renderPreview();
        renderFileTree();
        renderTabs();
      }
    } else {
      renderTabs();
    }
  }

  let contentSearchTimer = null;

  async function runFullTextSearch(query) {
    const q = String(query || '').trim();
    if (!q) {
      renderFileTree();
      return;
    }
    el.fileTree.innerHTML = `<div class="tree-empty">正在检索正文内容...</div>`;
    try {
      const res = await apiRequest(`/api/search?q=${encodeURIComponent(q)}`);
      if (state.searchMode !== 'content' || state.searchQuery !== q) return;
      el.fileTree.innerHTML = '';
      if (!res.matches || res.matches.length === 0) {
        el.fileTree.innerHTML = `<div class="tree-empty">未在正文中找到 “${q}”</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const hit of res.matches) {
        const card = document.createElement('div');
        card.className = 'search-result-card';
        card.innerHTML = `
          <div class="search-result-head">
            <span class="search-result-file" title="${hit.path}">${hit.name}</span>
            <span class="search-result-line">第 ${hit.line} 行</span>
          </div>
          <div class="search-result-snippet"></div>
        `;
        card.querySelector('.search-result-snippet').textContent = hit.snippet;
        card.addEventListener('click', async () => {
          const ok = await openFile(hit.path);
          if (ok) {
            jumpAndHighlightLine(hit.line, q);
          }
        });
        frag.appendChild(card);
      }
      el.fileTree.appendChild(frag);
    } catch (err) {
      el.fileTree.innerHTML = `<div class="tree-empty">全文检索失败：${err.message}</div>`;
    }
  }

  function jumpAndHighlightLine(lineNum, keyword = '') {
    const text = el.mdEditor.value;
    const { lines, starts } = buildLineCharOffsets(text);
    const idx = Math.max(0, Math.min(lines.length - 1, lineNum - 1));
    const lineStart = starts[idx];
    const lineText = lines[idx] || '';
    let matchStart = lineStart;
    let matchEnd = lineStart + lineText.length;
    if (keyword) {
      const kIdx = lineText.toLowerCase().indexOf(keyword.toLowerCase());
      if (kIdx !== -1) {
        matchStart = lineStart + kIdx;
        matchEnd = matchStart + keyword.length;
      }
    }
    applyEditorHighlight(matchStart, matchEnd, idx + 1);
  }

  // =========================================================
  // 打开、编辑、保存与预览渲染
  // =========================================================
  function updateDirtyUI() {
    el.dirtyIndicator.classList.toggle('hidden', !state.dirty);
    if (el.readonlyBadge) {
      el.readonlyBadge.classList.toggle('hidden', !state.readOnly);
    }
    if (!state.activePath && !state.droppedFile) {
      el.saveStatus.textContent = '未打开文件';
    } else if (state.isSaving) {
      el.saveStatus.textContent = '保存中...';
    } else if (state.dirty) {
      el.saveStatus.textContent = state.readOnly ? '只读 · 未保存' : '未保存';
    } else if (state.droppedFile) {
      el.saveStatus.textContent = state.droppedFile.handle ? '拖入文件 · 已同步' : '拖入预览';
    } else {
      el.saveStatus.textContent = state.readOnly ? '只读' : '已保存';
    }
  }

  function updateEditorStats() {
    const text = el.mdEditor.value;
    const pos = el.mdEditor.selectionStart || 0;
    const before = text.slice(0, pos);
    const linesBefore = before.split('\n');
    const lineNum = linesBefore.length;
    const colNum = linesBefore[linesBefore.length - 1].length + 1;
    el.cursorPos.textContent = `行 ${lineNum}, 列 ${colNum}`;

    const totalLines = text ? text.split('\n').length : 0;
    const charCount = text.replace(/\s/g, '').length;
    const readMins = Math.max(1, Math.ceil(charCount / 380));
    el.wordStats.textContent = `${charCount} 字 / ${totalLines} 行 · 约 ${readMins} 分钟阅读`;
  }

  // =========================================================
  // Mermaid 图表异步渲染、容错与 PNG/SVG 导出
  // =========================================================
  let mermaidRenderSeq = 0;
  let mermaidDebounceTimer = null;
  let lastMermaidBlocks = [];
  const mermaidCodeMap = new Map(); // id -> rawCode

  function initMermaidConfig(htmlLabels = true) {
    if (!window.mermaid) return;
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose',
      theme: state.theme === 'dark' ? 'dark' : 'default',
      flowchart: {
        htmlLabels,
        useMaxWidth: true,
        curve: 'basis',
      },
      sequence: { useMaxWidth: true },
      fontFamily: 'var(--font-sans)',
    });
  }

  function normalizeMermaidQuotes(code) {
    return String(code)
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'");
  }

  async function renderSingleMermaid(rawCode, uniqueId) {
    try {
      return await window.mermaid.render(uniqueId, rawCode);
    } catch (firstErr) {
      // 容错：若误用中文全角引号，自动转为半角引号重试一次
      if (/[“”‘’]/.test(rawCode)) {
        try {
          const normalized = normalizeMermaidQuotes(rawCode);
          return await window.mermaid.render(`${uniqueId}-norm`, normalized);
        } catch {
          // 仍失败则抛出原始错误
        }
      }
      throw firstErr;
    } finally {
      // 清理 Mermaid 失败时可能残留到 body 的临时节点
      const stray = document.getElementById(`d${uniqueId}`) || document.getElementById(`d${uniqueId}-norm`);
      if (stray && stray.parentNode === document.body) stray.remove();
    }
  }

  async function renderMermaidDiagrams(blocks) {
    if (!blocks || blocks.length === 0) return;
    const seq = ++mermaidRenderSeq;

    if (!window.mermaid) {
      for (const blk of blocks) {
        const target = el.previewContent.querySelector(`[data-mermaid-target="${blk.id}"]`);
        if (target) {
          target.innerHTML = `<div class="mermaid-error">Mermaid 渲染引擎未加载，请刷新页面重试。</div>`;
        }
      }
      return;
    }

    initMermaidConfig(true);

    for (const blk of blocks) {
      if (seq !== mermaidRenderSeq) return; // 已被更新的渲染任务取代
      const target = el.previewContent.querySelector(`[data-mermaid-target="${blk.id}"]`);
      if (!target) continue;

      const svgId = `markpane-mmd-${seq}-${blk.id}`;
      try {
        const { svg, bindFunctions } = await renderSingleMermaid(blk.code, svgId);
        if (seq !== mermaidRenderSeq) return;
        target.innerHTML = svg;
        if (typeof bindFunctions === 'function') {
          bindFunctions(target);
        }
      } catch (err) {
        if (seq !== mermaidRenderSeq) return;
        const msg = err && err.message ? err.message : 'Mermaid 语法解析失败';
        target.innerHTML = `<div class="mermaid-error"><strong>Mermaid 渲染失败：</strong>${msg.replace(/</g, '&lt;')}</div>`;
        // 渲染失败时自动展开源码方便排查
        const wrap = target.closest('.mermaid-block-wrap');
        wrap?.querySelector('.mermaid-source')?.classList.remove('hidden');
      }
    }

    // Mermaid SVG 渲染会改变预览高度，通知同步滚动重建锚点
    if (typeof invalidateSyncMetrics === 'function') {
      invalidateSyncMetrics();
    }
  }

  function scheduleMermaidRender(blocks, immediate = false) {
    lastMermaidBlocks = blocks || [];
    mermaidCodeMap.clear();
    for (const b of lastMermaidBlocks) mermaidCodeMap.set(b.id, b.code);

    clearTimeout(mermaidDebounceTimer);
    if (lastMermaidBlocks.length === 0) return;
    if (immediate) {
      renderMermaidDiagrams(lastMermaidBlocks);
    } else {
      mermaidDebounceTimer = setTimeout(() => renderMermaidDiagrams(lastMermaidBlocks), 220);
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportMermaidSvg(mmdId) {
    const svgEl = el.previewContent.querySelector(`[data-mermaid-target="${mmdId}"] svg`);
    if (!svgEl) return showToast('图表尚未渲染完成', true);
    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    const baseName = getCurrentDocBaseName();
    downloadBlob(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }), `${baseName}-${mmdId}.svg`);
    showToast('已导出 SVG 矢量图');
  }

  async function svgStringToPngBlob(svgStr, bgColor) {
    return new Promise((resolve, reject) => {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, 'image/svg+xml');
      const svgEl = doc.documentElement;
      if (!svgEl.getAttribute('xmlns')) {
        svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const vb = (svgEl.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
      let width = parseFloat(svgEl.getAttribute('width')) || (vb.length === 4 ? vb[2] : 1200);
      let height = parseFloat(svgEl.getAttribute('height')) || (vb.length === 4 ? vb[3] : 800);
      if (!Number.isFinite(width) || width <= 0) width = 1200;
      if (!Number.isFinite(height) || height <= 0) height = 800;
      svgEl.setAttribute('width', String(width));
      svgEl.setAttribute('height', String(height));

      const cleanSvg = new XMLSerializer().serializeToString(svgEl);
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
      const img = new Image();
      img.onload = () => {
        try {
          const scale = 2;
          const pad = 24;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round((width + pad * 2) * scale);
          canvas.height = Math.round((height + pad * 2) * scale);
          const ctx = canvas.getContext('2d');
          ctx.scale(scale, scale);
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, width + pad * 2, height + pad * 2);
          ctx.drawImage(img, pad, pad, width, height);
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('PNG 编码失败'));
          }, 'image/png');
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('SVG 加载失败'));
      img.src = dataUrl;
    });
  }

  async function exportMermaidPng(mmdId) {
    const svgEl = el.previewContent.querySelector(`[data-mermaid-target="${mmdId}"] svg`);
    if (!svgEl) return showToast('图表尚未渲染完成', true);
    const bgColor = state.theme === 'dark' ? '#161b22' : '#ffffff';
    const baseName = getCurrentDocBaseName();

    try {
      const svgStr = new XMLSerializer().serializeToString(svgEl);
      const blob = await svgStringToPngBlob(svgStr, bgColor);
      downloadBlob(blob, `${baseName}-${mmdId}.png`);
      showToast('已导出高清 PNG 图片');
    } catch {
      // 若因 foreignObject(htmlLabels) 触发画布安全限制，自动以纯 SVG 文本模式重绘后导出
      const rawCode = mermaidCodeMap.get(mmdId);
      if (!rawCode || !window.mermaid) {
        return showToast('导出 PNG 失败，请改用“导出 SVG”', true);
      }
      try {
        initMermaidConfig(false);
        const { svg } = await renderSingleMermaid(rawCode, `export-png-${Date.now()}`);
        initMermaidConfig(true);
        const blob = await svgStringToPngBlob(svg, bgColor);
        downloadBlob(blob, `${baseName}-${mmdId}.png`);
        showToast('已导出高清 PNG 图片');
      } catch {
        initMermaidConfig(true);
        showToast('浏览器限制无法直接转 PNG，建议点击“导出 SVG”', true);
      }
    }
  }

  function getCurrentDocBaseName() {
    const rawName = state.activePath
      ? state.activePath.split('/').pop()
      : state.droppedFile
        ? state.droppedFile.name
        : 'document.md';
    return rawName.replace(/\.[^.]+$/, '');
  }

  // =========================================================
  // 图表 / 图片缩放拖拽灯箱
  // =========================================================
  const lightbox = { scale: 1, x: 0, y: 0, dragging: false, startX: 0, startY: 0, activeMmdId: null };

  function updateLightboxTransform() {
    el.lightboxContent.style.transform = `translate(${lightbox.x}px, ${lightbox.y}px) scale(${lightbox.scale})`;
    el.lbZoomLabel.textContent = `${Math.round(lightbox.scale * 100)}%`;
  }

  function openLightbox({ title, htmlContent, mmdId = null }) {
    lightbox.scale = 1;
    lightbox.x = 0;
    lightbox.y = 0;
    lightbox.activeMmdId = mmdId;
    el.lightboxTitle.textContent = title;
    el.lightboxContent.innerHTML = htmlContent;
    el.lbExportPng.classList.toggle('hidden', !mmdId);
    el.lightboxBackdrop.classList.remove('hidden');
    updateLightboxTransform();
  }

  function closeLightbox() {
    el.lightboxBackdrop.classList.add('hidden');
    el.lightboxContent.innerHTML = '';
    lightbox.activeMmdId = null;
  }

  function initLightbox() {
    el.lbClose.addEventListener('click', closeLightbox);
    el.lbZoomIn.addEventListener('click', () => {
      lightbox.scale = Math.min(5, +(lightbox.scale * 1.2).toFixed(2));
      updateLightboxTransform();
    });
    el.lbZoomOut.addEventListener('click', () => {
      lightbox.scale = Math.max(0.25, +(lightbox.scale / 1.2).toFixed(2));
      updateLightboxTransform();
    });
    el.lbZoomReset.addEventListener('click', () => {
      lightbox.scale = 1;
      lightbox.x = 0;
      lightbox.y = 0;
      updateLightboxTransform();
    });
    el.lbExportPng.addEventListener('click', () => {
      if (lightbox.activeMmdId) exportMermaidPng(lightbox.activeMmdId);
    });

    el.lightboxStage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        lightbox.scale = Math.max(0.25, Math.min(5, +(lightbox.scale * factor).toFixed(3)));
        updateLightboxTransform();
      },
      { passive: false }
    );

    el.lightboxStage.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      lightbox.dragging = true;
      lightbox.startX = e.clientX - lightbox.x;
      lightbox.startY = e.clientY - lightbox.y;
      el.lightboxStage.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!lightbox.dragging) return;
      lightbox.x = e.clientX - lightbox.startX;
      lightbox.y = e.clientY - lightbox.startY;
      updateLightboxTransform();
    });

    window.addEventListener('mouseup', () => {
      if (!lightbox.dragging) return;
      lightbox.dragging = false;
      el.lightboxStage.classList.remove('dragging');
    });
  }

  // =========================================================
  // 预览文档内关键词查找与高亮
  // =========================================================
  const docSearch = { hits: [], index: -1 };

  function clearDocSearchHighlights() {
    el.previewContent.querySelectorAll('mark.search-hit').forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    });
    docSearch.hits = [];
    docSearch.index = -1;
    el.docSearchCount.textContent = '0 / 0';
  }

  function runDocSearch(query) {
    clearDocSearchHighlights();
    const q = String(query || '').trim();
    if (!q) return;

    const lowerQ = q.toLowerCase();
    const walker = document.createTreeWalker(el.previewContent, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('svg, .katex, .mermaid-header, .code-block-header, script, style, .hidden')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    let curNode;
    while ((curNode = walker.nextNode())) textNodes.push(curNode);

    for (const node of textNodes) {
      const text = node.nodeValue;
      const lowerText = text.toLowerCase();
      let start = 0;
      let idx = lowerText.indexOf(lowerQ, start);
      if (idx === -1) continue;

      const frag = document.createDocumentFragment();
      while (idx !== -1) {
        if (idx > start) frag.appendChild(document.createTextNode(text.slice(start, idx)));
        const mark = document.createElement('mark');
        mark.className = 'search-hit';
        mark.textContent = text.slice(idx, idx + q.length);
        frag.appendChild(mark);
        docSearch.hits.push(mark);
        start = idx + q.length;
        idx = lowerText.indexOf(lowerQ, start);
      }
      if (start < text.length) frag.appendChild(document.createTextNode(text.slice(start)));
      node.parentNode.replaceChild(frag, node);
    }

    if (docSearch.hits.length > 0) {
      jumpDocSearch(0);
    } else {
      el.docSearchCount.textContent = '0 / 0';
    }
  }

  function jumpDocSearch(nextIdx) {
    if (docSearch.hits.length === 0) return;
    if (docSearch.index >= 0 && docSearch.hits[docSearch.index]) {
      docSearch.hits[docSearch.index].classList.remove('current');
    }
    docSearch.index = (nextIdx + docSearch.hits.length) % docSearch.hits.length;
    const hit = docSearch.hits[docSearch.index];
    hit.classList.add('current');
    hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.docSearchCount.textContent = `${docSearch.index + 1} / ${docSearch.hits.length}`;
  }

  function toggleDocSearch(forceOpen) {
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : el.docSearchBar.classList.contains('hidden');
    el.docSearchBar.classList.toggle('hidden', !shouldOpen);
    el.docSearchToggleBtn.classList.toggle('active', shouldOpen);
    if (shouldOpen) {
      el.docSearchInput.focus();
      el.docSearchInput.select();
      if (el.docSearchInput.value.trim()) runDocSearch(el.docSearchInput.value);
    } else {
      clearDocSearchHighlights();
    }
  }

  // =========================================================
  // 一键复制富文本（可直接粘贴到 Word / 飞书 / 钉钉 / 邮件）
  // =========================================================
  async function copyRichText() {
    const clone = el.previewContent.cloneNode(true);
    clone.querySelectorAll('.code-block-header, .mermaid-header, .mermaid-source').forEach((n) => n.remove());
    const html = clone.innerHTML;
    const plain = el.previewContent.innerText || el.mdEditor.value;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        showToast('已复制富文本，可直接粘贴到 Word / 飞书 / 邮件');
        return;
      }
      await navigator.clipboard.writeText(plain);
      showToast('已复制正文内容');
    } catch {
      showToast('复制失败，请检查浏览器剪贴板权限', true);
    }
  }

  function renderPreview(immediateMermaid = false) {
    const text = el.mdEditor.value;
    if (!state.activePath && !state.droppedFile && !text.trim()) {
      el.previewContent.innerHTML = `<div class="empty-preview">请从左侧选择一个 Markdown 文件，或直接把本地 .md 文件拖进窗口打开。</div>`;
      el.tocList.innerHTML = `<div class="toc-empty">暂无目录</div>`;
      lastMermaidBlocks = [];
      return;
    }

    const { html, headings, mermaidBlocks } = window.MarkPaneParser.parseMarkdown(text, {
      currentFilePath: state.activePath || '',
    });
    el.previewContent.innerHTML = html || `<div class="empty-preview">文档为空，开始输入内容吧...</div>`;

    // 渲染 TOC 目录大纲
    if (headings.length === 0) {
      el.tocList.innerHTML = `<div class="toc-empty">当前文档没有标题</div>`;
    } else {
      el.tocList.innerHTML = headings
        .map(
          (h) =>
            `<a class="toc-item" href="#${h.id}" style="padding-left:${8 + (h.level - 1) * 12}px" title="${h.text}">${h.text}</a>`
        )
        .join('');
    }

    // 异步渲染 Mermaid 图表
    scheduleMermaidRender(mermaidBlocks, immediateMermaid);

    // 若查找栏处于开启状态，自动保持高亮
    if (!el.docSearchBar.classList.contains('hidden') && el.docSearchInput.value.trim()) {
      runDocSearch(el.docSearchInput.value);
    }
  }

  async function openFile(relPath, forceReload = false, silentError = false) {
    if (!forceReload && state.dirty && state.activePath && state.activePath !== relPath) {
      // 如果开启自动保存，切换前自动先保存
      if (state.autoSave) {
        await saveCurrentFile(true);
      }
    }

    try {
      const file = await apiRequest(`/api/file?path=${encodeURIComponent(relPath)}`);
      state.activePath = file.path;
      state.readOnly = Boolean(file.readOnly);
      state.droppedFile = null;
      state.savedContent = file.content;
      state.dirty = false;
      el.externalBanner.classList.add('hidden');
      el.droppedBanner.classList.add('hidden');

      el.currentFileLabel.textContent = file.path;
      el.mdEditor.value = file.content;
      el.mdEditor.scrollTop = 0;
      el.previewScroll.scrollTop = 0;
      clearEditorHighlight();
      invalidateSyncMetrics();

      // 同步 URL 参数，方便刷新后保持打开同一文件
      try {
        const nextUrl = `${window.location.pathname}?file=${encodeURIComponent(file.path)}`;
        window.history.replaceState(null, '', nextUrl);
      } catch {
        // 忽略 history 限制
      }

      // 自动展开所在父目录
      const parts = file.path.split('/');
      let cur = '';
      for (let i = 0; i < parts.length - 1; i++) {
        cur = cur ? `${cur}/${parts[i]}` : parts[i];
        state.expandedDirs.add(cur);
      }

      addOpenTab(file.path);
      updateDirtyUI();
      updateEditorStats();
      renderPreview(true);
      if (state.searchMode !== 'content' || !state.searchQuery) {
        renderFileTree();
      }
      return true;
    } catch (err) {
      if (!silentError) {
        showToast(`打开文件失败: ${err.message}`, true);
      }
      return false;
    }
  }

  let autoSaveTimer = null;

  function promptReadOnlyAction(filePath) {
    return new Promise((resolve) => {
      if (!el.readonlyModalBackdrop) return resolve('cancel');
      el.readonlyModalDesc.textContent = `文件「${filePath}」带有系统只读（ReadOnly）属性，无法直接覆盖保存。你可以一键取消只读并覆盖保存，或者另存为新文件。`;
      el.readonlyModalBackdrop.classList.remove('hidden');

      const finish = (choice) => {
        el.readonlyModalBackdrop.classList.add('hidden');
        el.readonlyUnlockBtn.onclick = null;
        el.readonlySaveAsBtn.onclick = null;
        el.readonlyCancelBtn.onclick = null;
        el.readonlyModalClose.onclick = null;
        el.readonlyModalBackdrop.onclick = null;
        resolve(choice);
      };

      el.readonlyUnlockBtn.onclick = () => finish('unlock');
      el.readonlySaveAsBtn.onclick = () => finish('saveas');
      el.readonlyCancelBtn.onclick = () => finish('cancel');
      el.readonlyModalClose.onclick = () => finish('cancel');
      el.readonlyModalBackdrop.onclick = (e) => {
        if (e.target === el.readonlyModalBackdrop) finish('cancel');
      };
    });
  }

  async function saveCurrentFile(silent = false, forceUnlock = false) {
    if (state.isSaving) return;
    clearTimeout(autoSaveTimer);

    // 情况 1：保存拖入浏览器的本地文件
    if (!state.activePath && state.droppedFile) {
      const content = el.mdEditor.value;
      if (state.droppedFile.handle && typeof state.droppedFile.handle.createWritable === 'function') {
        state.isSaving = true;
        updateDirtyUI();
        try {
          if (typeof state.droppedFile.handle.queryPermission === 'function') {
            let perm = await state.droppedFile.handle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted' && typeof state.droppedFile.handle.requestPermission === 'function') {
              perm = await state.droppedFile.handle.requestPermission({ mode: 'readwrite' });
            }
            if (perm !== 'granted') {
              throw new Error('未获得写入原文件的权限');
            }
          }
          const writable = await state.droppedFile.handle.createWritable();
          await writable.write(content);
          await writable.close();
          state.savedContent = content;
          state.dirty = false;
          if (!silent) showToast(`已保存回原文件：${state.droppedFile.name}`);
        } catch (err) {
          if (!silent) showToast(`写回原文件失败（${err.message}），可点击“导入到工作目录”`, true);
        } finally {
          state.isSaving = false;
          updateDirtyUI();
        }
      } else if (!silent) {
        // 降级为下载保存
        const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = state.droppedFile.name || 'document.md';
        a.click();
        URL.revokeObjectURL(url);
        state.savedContent = content;
        state.dirty = false;
        updateDirtyUI();
        showToast(`已下载保存：${state.droppedFile.name}`);
      }
      return;
    }

    if (!state.activePath) return;
    state.isSaving = true;
    updateDirtyUI();

    try {
      const content = el.mdEditor.value;
      const res = await apiRequest('/api/file', {
        method: 'PUT',
        body: JSON.stringify({ path: state.activePath, content, forceUnlock }),
      });
      state.savedContent = content;
      state.dirty = false;
      state.readOnly = false;
      state.lastOwnSaveAt = Date.now();
      el.externalBanner.classList.add('hidden');
      if (!silent) {
        showToast(res.unlocked ? '已取消只读属性并保存到磁盘' : '已保存到本地磁盘');
      }
    } catch (err) {
      if (err.code === 'READ_ONLY' || err.status === 423) {
        state.readOnly = true;
        state.isSaving = false;
        updateDirtyUI();
        if (silent) return;
        const choice = await promptReadOnlyAction(state.activePath);
        if (choice === 'unlock') {
          await saveCurrentFile(false, true);
        } else if (choice === 'saveas') {
          const suggested = state.activePath.replace(/(\.[^.]+)$/, '-副本$1');
          const nextName = await openModal({
            title: '另存为新 Markdown 文件',
            desc: '将当前编辑内容保存为新的副本文件（保留原只读文件不动）：',
            defaultValue: suggested,
            confirmText: '保存副本',
          });
          if (nextName) {
            try {
              const saveRes = await apiRequest('/api/file', {
                method: 'PUT',
                body: JSON.stringify({ path: nextName, content: el.mdEditor.value }),
              });
              state.lastOwnSaveAt = Date.now();
              await loadTree();
              await openFile(saveRes.path, true);
              showToast(`已另存为 ${saveRes.path}`);
            } catch (saveErr) {
              showToast(`另存为失败: ${saveErr.message}`, true);
            }
          }
        }
        return;
      }
      showToast(`保存失败: ${err.message}`, true);
    } finally {
      state.isSaving = false;
      updateDirtyUI();
    }
  }

  // 打开拖入浏览器的本地 Markdown 文件
  async function openDroppedFile(file, handle = null) {
    try {
      const content = await file.text();
      state.activePath = null;
      state.droppedFile = { name: file.name, handle };
      state.savedContent = content;
      state.dirty = false;

      el.externalBanner.classList.add('hidden');
      el.currentFileLabel.textContent = file.name;
      el.mdEditor.value = content;
      el.mdEditor.scrollTop = 0;
      el.previewScroll.scrollTop = 0;
      clearEditorHighlight();
      invalidateSyncMetrics();

      el.droppedBannerText.textContent = handle
        ? `已拖入打开本地文件：${file.name}（按 Ctrl+S 可直接保存回原文件）`
        : `已拖入打开本地文件：${file.name}（按 Ctrl+S 可下载，或导入到工作目录进行管理）`;
      el.droppedBanner.classList.remove('hidden');

      updateDirtyUI();
      updateEditorStats();
      renderPreview(true);
      renderFileTree();
      showToast(`已打开文件：${file.name}`);
    } catch (err) {
      showToast(`读取拖入文件失败: ${err.message}`, true);
    }
  }

  async function importDroppedToWorkspace() {
    if (!state.droppedFile) return;
    let targetName = state.droppedFile.name || 'imported.md';
    if (!/\.(md|markdown)$/i.test(targetName)) {
      targetName = `${targetName.replace(/\.[^.]+$/, '')}.md`;
    }
    try {
      const content = el.mdEditor.value;
      const res = await apiRequest('/api/file', {
        method: 'PUT',
        body: JSON.stringify({ path: targetName, content }),
      });
      state.lastOwnSaveAt = Date.now();
      await loadTree();
      await openFile(res.path, true);
      showToast(`已导入到工作目录：${res.path}`);
    } catch (err) {
      showToast(`导入失败: ${err.message}`, true);
    }
  }

  // 全窗口拖拽打开 .md 文件
  function initDragAndDrop() {
    const hasFiles = (dt) => Boolean(dt && dt.types && Array.from(dt.types).includes('Files'));
    let dragDepth = 0;

    window.addEventListener(
      'dragenter',
      (e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        dragDepth++;
        el.dropOverlay.classList.remove('hidden');
      },
      true
    );

    window.addEventListener(
      'dragover',
      (e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      },
      true
    );

    window.addEventListener(
      'dragleave',
      (e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          el.dropOverlay.classList.add('hidden');
        }
      },
      true
    );

    window.addEventListener(
      'drop',
      async (e) => {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        dragDepth = 0;
        el.dropOverlay.classList.add('hidden');

        const items = Array.from(e.dataTransfer.items || []);
        const files = Array.from(e.dataTransfer.files || []);
        const isSupported = (name, mime) =>
          /\.(md|markdown|txt|mdx)$/i.test(name || '') || (mime && mime.startsWith('text/'));

        // 优先尝试 File System Access API 以支持 Ctrl+S 直接写回原文件
        for (const item of items) {
          if (item.kind !== 'file') continue;
          const fileObj = item.getAsFile();
          if (!fileObj || !isSupported(fileObj.name, fileObj.type)) continue;

          let handle = null;
          if (typeof item.getAsFileSystemHandle === 'function') {
            try {
              const maybeHandle = await item.getAsFileSystemHandle();
              if (maybeHandle && maybeHandle.kind === 'file') {
                handle = maybeHandle;
              }
            } catch {
              handle = null;
            }
          }
          await openDroppedFile(fileObj, handle);
          return;
        }

        const fallbackFile = files.find((f) => isSupported(f.name, f.type));
        if (fallbackFile) {
          await openDroppedFile(fallbackFile, null);
        } else {
          showToast('请拖入 .md / .markdown / .txt 格式的文本文件', true);
        }
      },
      true
    );
  }

  // =========================================================
  // 文件 CRUD：新建 / 重命名 / 删除 / 切换目录
  // =========================================================
  async function handleCreateFile(prefix = '') {
    const name = await openModal({
      title: '新建 Markdown 文件',
      desc: '可包含子路径，例如 notes/meeting.md（默认自动补全 .md 后缀）',
      defaultValue: prefix,
      placeholder: '例如: demo.md 或 notes/idea.md',
      confirmText: '创建',
    });
    if (!name) return;

    try {
      const res = await apiRequest('/api/create', {
        method: 'POST',
        body: JSON.stringify({ type: 'file', path: name }),
      });
      await loadTree();
      await openFile(res.path);
      showToast(`已创建 ${res.path}`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleCreateFolder() {
    const name = await openModal({
      title: '新建文件夹',
      desc: '在当前工作目录下创建新文件夹：',
      placeholder: '例如: docs/weekly',
      confirmText: '创建',
    });
    if (!name) return;

    try {
      const res = await apiRequest('/api/create', {
        method: 'POST',
        body: JSON.stringify({ type: 'dir', path: name }),
      });
      state.expandedDirs.add(res.path);
      await loadTree();
      showToast(`已创建目录 ${res.path}`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleRenamePath(oldPath) {
    const nextPath = await openModal({
      title: '重命名文件',
      desc: `原路径：${oldPath}`,
      defaultValue: oldPath,
      confirmText: '确认重命名',
    });
    if (!nextPath || nextPath === oldPath) return;

    try {
      const res = await apiRequest('/api/rename', {
        method: 'POST',
        body: JSON.stringify({ oldPath, newPath: nextPath }),
      });
      if (state.activePath === oldPath) {
        state.activePath = res.path;
        el.currentFileLabel.textContent = res.path;
      }
      await loadTree();
      showToast(`已重命名为 ${res.path}`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleDeletePath(relPath, isDir) {
    const ok = await openModal({
      title: isDir ? '确认删除目录' : '确认删除文件',
      desc: isDir
        ? `确定要删除目录「${relPath}」及其中的全部内容吗？此操作不可恢复。`
        : `确定要永久删除文件「${relPath}」吗？`,
      showInput: false,
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/file?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' });
      if (state.activePath === relPath || (state.activePath && state.activePath.startsWith(`${relPath}/`))) {
        state.activePath = null;
        state.savedContent = '';
        state.dirty = false;
        el.mdEditor.value = '';
        el.currentFileLabel.textContent = '未选择文件';
        updateDirtyUI();
        updateEditorStats();
        renderPreview();
      }
      await loadTree(true);
      showToast('已删除');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleSwitchDir() {
    const nextDir = await openModal({
      title: '切换本地目录或打开指定文件',
      desc: '输入本机任意 Markdown 文件夹路径，或单个 .md 文件的完整路径：',
      defaultValue: state.rootDir,
      placeholder: '例如: D:\\Notes 或 D:\\Notes\\readme.md',
      confirmText: '打开',
      recentDirs: state.recentDirs.filter((d) => d !== state.rootDir),
    });
    if (!nextDir || nextDir === state.rootDir) return;

    try {
      const res = await apiRequest('/api/open-target', {
        method: 'POST',
        body: JSON.stringify({ targetPath: nextDir }),
      });
      state.openTabs = [];
      renderTabs();
      await loadTree(false);
      if (res.file) {
        await openFile(res.file, true);
        showToast(`已打开文件：${res.file}`);
      } else {
        state.activePath = null;
        state.droppedFile = null;
        state.dirty = false;
        el.mdEditor.value = '';
        el.currentFileLabel.textContent = '未选择文件';
        const first = findFirstFile(state.tree);
        if (first) await openFile(first);
        else renderPreview();
        showToast('已切换工作目录');
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // =========================================================
  // 编辑器快捷排版工具栏
  // =========================================================
  function insertMarkdown(action) {
    const ta = el.mdEditor;
    ta.focus();
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end);

    const wrap = (before, after, placeholder) => {
      const content = selected || placeholder;
      ta.setRangeText(`${before}${content}${after}`, start, end, 'select');
      if (!selected) {
        ta.setSelectionRange(start + before.length, start + before.length + content.length);
      }
    };

    const insertLine = (prefix, placeholder) => {
      const content = selected || placeholder;
      const needsNewline = start > 0 && ta.value[start - 1] !== '\n';
      const insertion = `${needsNewline ? '\n' : ''}${prefix}${content}`;
      ta.setRangeText(insertion, start, end, 'end');
    };

    switch (action) {
      case 'h2':
        insertLine('## ', '二级标题');
        break;
      case 'bold':
        wrap('**', '**', '加粗文字');
        break;
      case 'italic':
        wrap('*', '*', '斜体文字');
        break;
      case 'strike':
        wrap('~~', '~~', '删除线文字');
        break;
      case 'code':
        wrap('`', '`', 'code');
        break;
      case 'codeblock':
        wrap('\n```javascript\n', '\n```\n', '// 在这里输入代码');
        break;
      case 'quote':
        insertLine('> ', '引用内容');
        break;
      case 'link':
        wrap('[', '](https://example.com)', '链接描述');
        break;
      case 'list':
        insertLine('- ', '列表项');
        break;
      case 'task':
        insertLine('- [ ] ', '待办事项');
        break;
      case 'table': {
        const snippet =
          '\n| 列一 | 列二 | 列三 |\n| :--- | :---: | ---: |\n| 内容 | 内容 | 内容 |\n';
        ta.setRangeText(snippet, start, end, 'end');
        break;
      }
      case 'mermaid': {
        const snippet =
          '\n```mermaid\nflowchart LR\n  A["入口网关"] --> B["核心服务"]\n  B --> C["数据库 / 缓存"]\n```\n';
        ta.setRangeText(snippet, start, end, 'end');
        break;
      }
      case 'math': {
        const snippet = '\n$$\nE = mc^2\n$$\n';
        ta.setRangeText(snippet, start, end, 'end');
        break;
      }
      case 'details': {
        const body = selected || '在这里输入需要折叠的命令输出、日志或补充说明。';
        const snippet = `\n<details>\n<summary>点击展开详情</summary>\n\n${body}\n\n</details>\n`;
        ta.setRangeText(snippet, start, end, 'end');
        break;
      }
    }

    handleEditorInput();
  }

  // 插入彩色提示块（支持将已选中的多行文本直接包进提示块）
  const CALLOUT_PLACEHOLDERS = {
    NOTE: '在这里补充背景说明或参考信息。',
    TIP: '在这里分享实用技巧或最佳实践。',
    IMPORTANT: '在这里强调关键步骤或必须注意的事项。',
    WARNING: '在这里提示潜在风险或兼容性问题。',
    CAUTION: '在这里说明高危操作或可能的数据风险。',
  };

  function closeCalloutMenu() {
    if (!el.calloutMenu) return;
    el.calloutMenu.classList.add('hidden');
    el.calloutMenuBtn?.classList.remove('active');
  }

  function insertCalloutBlock(type) {
    closeCalloutMenu();
    const ta = el.mdEditor;
    ta.focus();
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end);
    const placeholder = CALLOUT_PLACEHOLDERS[type] || '在这里输入提示内容。';
    const bodyText = selected || placeholder;
    const quotedBody = bodyText
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');

    const needLeadingBlank = start > 0 && ta.value[start - 1] !== '\n' ? '\n\n' : start > 0 && ta.value[start - 2] !== '\n' ? '\n' : '';
    const needTrailingBlank = end < ta.value.length && ta.value[end] !== '\n' ? '\n\n' : '\n';
    const header = `> [!${type}]\n`;
    const snippet = `${needLeadingBlank}${header}${quotedBody}${needTrailingBlank}`;

    ta.setRangeText(snippet, start, end, 'end');
    if (!selected) {
      // 自动选中占位提示文字，用户可直接打字覆盖
      const bodyStart = start + needLeadingBlank.length + header.length + 2;
      ta.setSelectionRange(bodyStart, bodyStart + placeholder.length);
    }
    handleEditorInput();
  }

  function initCalloutMenu() {
    if (!el.calloutMenuBtn || !el.calloutMenu) return;

    el.calloutMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = el.calloutMenu.classList.contains('hidden');
      if (!isHidden) {
        closeCalloutMenu();
        return;
      }
      const rect = el.calloutMenuBtn.getBoundingClientRect();
      const menuWidth = 248;
      const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
      el.calloutMenu.style.left = `${left}px`;
      el.calloutMenu.style.top = `${rect.bottom + 6}px`;
      el.calloutMenu.classList.remove('hidden');
      el.calloutMenuBtn.classList.add('active');
    });

    el.calloutMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-callout]');
      if (!item) return;
      e.stopPropagation();
      insertCalloutBlock(item.dataset.callout);
    });

    document.addEventListener('click', (e) => {
      if (el.calloutMenu.classList.contains('hidden')) return;
      if (!el.calloutMenu.contains(e.target) && e.target !== el.calloutMenuBtn) {
        closeCalloutMenu();
      }
    });
  }

  function handleEditorInput() {
    state.dirty = el.mdEditor.value !== state.savedContent;
    clearEditorHighlight();
    invalidateSyncMetrics();
    updateDirtyUI();
    updateEditorStats();
    renderPreview();
    if (!el.editorReplaceBar.classList.contains('hidden')) {
      updateReplaceMatchCount();
    }

    if (state.autoSave && state.activePath && state.dirty && !state.readOnly) {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = setTimeout(() => {
        saveCurrentFile(true);
      }, 1500);
    }
  }

  // =========================================================
  // 剪贴板粘贴截图 & 本地插图上传到 assets/
  // =========================================================
  function uploadAndInsertImage(fileObj) {
    if (!fileObj || !fileObj.type || !fileObj.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const res = await apiRequest('/api/upload-image', {
          method: 'POST',
          body: JSON.stringify({
            dataUrl,
            filename: fileObj.name || 'screenshot.png',
            docPath: state.activePath || '',
          }),
        });
        const alt = (fileObj.name || '截图').replace(/\.[^.]+$/, '') || '截图';
        const mdImg = `![${alt}](${res.relPath})`;
        const ta = el.mdEditor;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.setRangeText(mdImg, start, end, 'end');
        handleEditorInput();
        showToast(`图片已保存到 ${res.relPath}`);
      } catch (err) {
        showToast(`图片上传失败: ${err.message}`, true);
      }
    };
    reader.readAsDataURL(fileObj);
  }

  // =========================================================
  // 源码查找与替换 (Ctrl + H)
  // =========================================================
  function toggleReplaceBar(forceOpen) {
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : el.editorReplaceBar.classList.contains('hidden');
    el.editorReplaceBar.classList.toggle('hidden', !shouldOpen);
    el.editorReplaceToggleBtn.classList.toggle('active', shouldOpen);
    if (shouldOpen) {
      const sel = el.mdEditor.value.slice(el.mdEditor.selectionStart, el.mdEditor.selectionEnd);
      if (sel && !sel.includes('\n') && sel.length <= 80) {
        el.replaceFindInput.value = sel;
      }
      el.replaceFindInput.focus();
      el.replaceFindInput.select();
      updateReplaceMatchCount();
    }
  }

  function updateReplaceMatchCount() {
    const query = el.replaceFindInput.value;
    if (!query) {
      el.replaceMatchCount.textContent = '0 处';
      return 0;
    }
    const text = el.mdEditor.value;
    let count = 0;
    let pos = 0;
    while ((pos = text.indexOf(query, pos)) !== -1) {
      count++;
      pos += query.length;
    }
    el.replaceMatchCount.textContent = `${count} 处`;
    return count;
  }

  function findNextInEditor() {
    const query = el.replaceFindInput.value;
    if (!query) return false;
    const text = el.mdEditor.value;
    let idx = text.indexOf(query, el.mdEditor.selectionEnd);
    if (idx === -1) idx = text.indexOf(query, 0);
    if (idx === -1) {
      showToast(`未找到 "${query}"`);
      return false;
    }
    const lineNum = text.slice(0, idx).split('\n').length;
    applyEditorHighlight(idx, idx + query.length, lineNum);
    el.mdEditor.setSelectionRange(idx, idx + query.length);
    return true;
  }

  function replaceOneInEditor() {
    const query = el.replaceFindInput.value;
    const replacement = el.replaceWithInput.value;
    if (!query) return;
    const ta = el.mdEditor;
    const currentSel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (currentSel !== query) {
      if (!findNextInEditor()) return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    ta.setRangeText(replacement, start, end, 'end');
    handleEditorInput();
    findNextInEditor();
  }

  function replaceAllInEditor() {
    const query = el.replaceFindInput.value;
    const replacement = el.replaceWithInput.value;
    if (!query) return;
    const count = updateReplaceMatchCount();
    if (count === 0) {
      showToast(`未找到 "${query}"`);
      return;
    }
    el.mdEditor.value = el.mdEditor.value.split(query).join(replacement);
    handleEditorInput();
    showToast(`已全部替换 ${count} 处`);
  }

  // =========================================================
  // 本地历史版本快照查看与恢复
  // =========================================================
  let selectedSnapshotContent = null;

  function formatTimestamp(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function closeHistoryModal() {
    el.historyModalBackdrop.classList.add('hidden');
    selectedSnapshotContent = null;
    el.historyRestoreBtn.disabled = true;
  }

  async function openHistoryModal() {
    if (!state.activePath) {
      return showToast('请先打开工作目录中的 Markdown 文件', true);
    }
    selectedSnapshotContent = null;
    el.historyRestoreBtn.disabled = true;
    el.historyModalTitle.textContent = `历史版本快照 · ${state.activePath}`;
    el.historyList.innerHTML = `<div class="tree-empty">加载历史快照中...</div>`;
    el.historyPreviewCode.textContent = '点击左侧任意历史快照查看完整源码...';
    el.historyModalBackdrop.classList.remove('hidden');

    try {
      const res = await apiRequest(`/api/history?path=${encodeURIComponent(state.activePath)}`);
      el.historyList.innerHTML = '';
      if (!res.items || res.items.length === 0) {
        el.historyList.innerHTML = `<div class="tree-empty">暂无历史快照。<br/>当你修改并保存过该文档后，系统会自动留存修改前的历史版本。</div>`;
        return;
      }

      for (const item of res.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'history-item';
        const kb = (item.size / 1024).toFixed(1);
        btn.innerHTML = `
          <div class="history-item-time">${formatTimestamp(item.ts)}</div>
          <div class="history-item-meta">${kb} KB · ${item.preview}</div>
        `;
        btn.addEventListener('click', async () => {
          el.historyList.querySelectorAll('.history-item.active').forEach((n) => n.classList.remove('active'));
          btn.classList.add('active');
          el.historyPreviewCode.textContent = '正在加载快照内容...';
          try {
            const detail = await apiRequest(
              `/api/history/item?path=${encodeURIComponent(state.activePath)}&id=${encodeURIComponent(item.id)}`
            );
            selectedSnapshotContent = detail.content;
            el.historyPreviewCode.textContent = detail.content;
            el.historyRestoreBtn.disabled = false;
          } catch (err) {
            el.historyPreviewCode.textContent = `加载失败：${err.message}`;
          }
        });
        el.historyList.appendChild(btn);
      }

      // 默认选中最新一条快照预览
      el.historyList.querySelector('.history-item')?.click();
    } catch (err) {
      el.historyList.innerHTML = `<div class="tree-empty">加载失败：${err.message}</div>`;
    }
  }

  // =========================================================
  // 预览区交互（复制代码 + 复选框双向同步 + 同步滚动）
  // =========================================================
  el.previewContent.addEventListener('click', async (e) => {
    // 0. Mermaid 工具栏按钮（放大 / 导出 PNG / 导出 SVG / 源码切换 / 复制）
    const mmdActBtn = e.target.closest('[data-mermaid-act]');
    if (mmdActBtn) {
      const wrap = mmdActBtn.closest('.mermaid-block-wrap');
      const mmdId = wrap?.dataset.mermaidId;
      const act = mmdActBtn.dataset.mermaidAct;
      if (act === 'zoom') {
        const svgEl = wrap?.querySelector('.mermaid-canvas svg');
        if (!svgEl) return showToast('图表尚未渲染完成', true);
        openLightbox({
          title: 'Mermaid 架构图放大预览',
          htmlContent: svgEl.outerHTML,
          mmdId,
        });
      } else if (act === 'png') {
        exportMermaidPng(mmdId);
      } else if (act === 'svg') {
        exportMermaidSvg(mmdId);
      } else if (act === 'toggle-source') {
        const srcEl = wrap?.querySelector('.mermaid-source');
        if (srcEl) {
          const showing = srcEl.classList.toggle('hidden');
          mmdActBtn.textContent = showing ? '源码' : '隐藏源码';
        }
      } else if (act === 'copy') {
        const raw = mermaidCodeMap.get(mmdId) || '';
        try {
          await navigator.clipboard.writeText(raw);
          mmdActBtn.textContent = '已复制 ✓';
          setTimeout(() => (mmdActBtn.textContent = '复制代码'), 1400);
        } catch {
          showToast('复制失败，请检查浏览器剪贴板权限', true);
        }
      }
      return;
    }

    // 0.5 点击已渲染的 Mermaid 画布直接放大查看
    const mmdCanvas = e.target.closest('.mermaid-canvas');
    if (mmdCanvas && mmdCanvas.querySelector('svg')) {
      const wrap = mmdCanvas.closest('.mermaid-block-wrap');
      const svgEl = mmdCanvas.querySelector('svg');
      openLightbox({
        title: 'Mermaid 架构图放大预览',
        htmlContent: svgEl.outerHTML,
        mmdId: wrap?.dataset.mermaidId || null,
      });
      return;
    }

    // 0.8 点击普通图片弹出灯箱大图
    const clickedImg = e.target.closest('img');
    if (clickedImg && !clickedImg.closest('.mermaid-canvas')) {
      openLightbox({
        title: clickedImg.alt || '图片预览',
        htmlContent: `<img src="${clickedImg.src}" alt="${(clickedImg.alt || '').replace(/"/g, '&quot;')}" />`,
      });
      return;
    }

    // 1. 复制普通代码块
    const copyBtn = e.target.closest('.code-copy-btn');
    if (copyBtn) {
      const codeEl = copyBtn.closest('.code-block-wrap')?.querySelector('code');
      const raw = codeEl ? codeEl.textContent : '';
      try {
        await navigator.clipboard.writeText(raw);
        copyBtn.textContent = '已复制 ✓';
        setTimeout(() => (copyBtn.textContent = '复制代码'), 1400);
      } catch {
        showToast('复制失败，请检查浏览器剪贴板权限', true);
      }
      return;
    }

    // 2. 点击任务列表复选框 -> 反向更新源码
    const checkbox = e.target.closest('input[type="checkbox"][data-task-line]');
    if (checkbox) {
      const lineIdx = Number(checkbox.dataset.taskLine);
      const lines = el.mdEditor.value.split('\n');
      if (lines[lineIdx] !== undefined) {
        lines[lineIdx] = checkbox.checked
          ? lines[lineIdx].replace(/\[ \]/, '[x]')
          : lines[lineIdx].replace(/\[[xX]\]/, '[ ]');
        el.mdEditor.value = lines.join('\n');
        handleEditorInput();
      }
    }
  });

  // =========================================================
  // 精准行锚点双向同步滚动（支持软换行测算 + 分段线性插值）
  // =========================================================
  let editorLineOffsets = [];
  let editorLineHeights = [];
  let editorMetricsDirty = true;
  let editorMeasureEl = null;

  function invalidateSyncMetrics() {
    editorMetricsDirty = true;
  }

  function ensureEditorMetrics() {
    if (!editorMetricsDirty) return;
    if (!el.mdEditor || el.mdEditor.clientWidth <= 0) return;

    if (!editorMeasureEl) {
      editorMeasureEl = document.createElement('div');
      Object.assign(editorMeasureEl.style, {
        position: 'fixed',
        top: '-99999px',
        left: '-99999px',
        visibility: 'hidden',
        pointerEvents: 'none',
        boxSizing: 'border-box',
        padding: '20px 24px 60px',
        fontFamily: 'var(--font-mono)',
        fontSize: `${14 + state.fontScale}px`,
        lineHeight: '1.72',
        tabSize: '2',
        whiteSpace: 'pre-wrap',
        wordWrap: 'break-word',
        overflowWrap: 'break-word',
      });
      document.body.appendChild(editorMeasureEl);
    }

    const innerWidth = el.mdEditor.clientWidth;
    editorMeasureEl.style.width = `${innerWidth}px`;
    if (el.editorHighlights) {
      el.editorHighlights.style.width = `${innerWidth}px`;
    }

    const lines = el.mdEditor.value.split('\n');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const div = document.createElement('div');
      div.textContent = lines[i] || '\u200b';
      frag.appendChild(div);
    }
    editorMeasureEl.textContent = '';
    editorMeasureEl.appendChild(frag);

    const basePaddingTop = 20;
    const offsets = new Array(lines.length);
    const heights = new Array(lines.length);
    const children = editorMeasureEl.children;
    for (let i = 0; i < children.length; i++) {
      offsets[i] = Math.max(0, children[i].offsetTop - basePaddingTop);
      heights[i] = children[i].offsetHeight || 24;
    }

    editorLineOffsets = offsets;
    editorLineHeights = heights;
    editorMetricsDirty = false;
  }

  function getEditorLineTop(lineIdx) {
    ensureEditorMetrics();
    if (editorLineOffsets.length === 0) return 0;
    const clamped = Math.max(0, Math.min(editorLineOffsets.length - 1, lineIdx));
    return editorLineOffsets[clamped];
  }

  function getEditorLineBottom(lineIdx) {
    ensureEditorMetrics();
    if (editorLineOffsets.length === 0) return 0;
    const clamped = Math.max(0, Math.min(editorLineOffsets.length - 1, lineIdx));
    return editorLineOffsets[clamped] + (editorLineHeights[clamped] || 24);
  }

  function buildSyncAnchors() {
    ensureEditorMetrics();
    const maxEd = Math.max(0, el.mdEditor.scrollHeight - el.mdEditor.clientHeight);
    const maxPv = Math.max(0, el.previewScroll.scrollHeight - el.previewScroll.clientHeight);
    if (maxEd <= 0 || maxPv <= 0) {
      return [
        { ed: 0, pv: 0 },
        { ed: maxEd, pv: maxPv },
      ];
    }

    const previewRect = el.previewScroll.getBoundingClientRect();
    const scrollTop = el.previewScroll.scrollTop;
    const previewPaddingTop = 28;

    // 收集所有带行号锚点的渲染块（忽略纯容器标签 ul/ol/table-wrap 若其内部已有更精细的 li/tr 锚点）
    const rawPoints = [];
    const nodes = el.previewContent.querySelectorAll('[data-line-start]');
    for (const node of nodes) {
      const tag = node.tagName;
      if (tag === 'UL' || tag === 'OL' || node.classList.contains('table-wrap')) continue;
      if (node.offsetParent === null) continue;

      const lineStart = Number(node.dataset.lineStart);
      const lineEnd = Number(node.dataset.lineEnd ?? lineStart);
      if (Number.isNaN(lineStart)) continue;

      const rect = node.getBoundingClientRect();
      const pvTop = Math.max(0, rect.top - previewRect.top + scrollTop - previewPaddingTop);
      const edTop = getEditorLineTop(lineStart);
      rawPoints.push({ ed: edTop, pv: pvTop });

      // 对较高的块（如 Mermaid 架构图、大代码块、Callout）同时加入底部锚点，保证滚过整个块时精确齐平
      if (rect.height > 72 && !Number.isNaN(lineEnd)) {
        const pvBottom = Math.max(pvTop, rect.bottom - previewRect.top + scrollTop - previewPaddingTop);
        const edBottom = getEditorLineBottom(lineEnd);
        rawPoints.push({ ed: edBottom, pv: pvBottom });
      }
    }

    rawPoints.sort((a, b) => a.ed - b.ed || a.pv - b.pv);

    // 过滤成严格单调递增的锚点序列，防止嵌套元素导致反向回跳
    const anchors = [{ ed: 0, pv: 0 }];
    for (const pt of rawPoints) {
      const ed = Math.min(maxEd, Math.max(0, pt.ed));
      const pv = Math.min(maxPv, Math.max(0, pt.pv));
      const prev = anchors[anchors.length - 1];
      if (ed > prev.ed + 2 && pv > prev.pv + 2) {
        anchors.push({ ed, pv });
      }
    }

    const last = anchors[anchors.length - 1];
    if (last.ed < maxEd || last.pv < maxPv) {
      anchors.push({ ed: maxEd, pv: maxPv });
    }
    return anchors;
  }

  function interpolateScroll(anchors, value, fromKey, toKey) {
    if (anchors.length <= 1) return 0;
    if (value <= anchors[0][fromKey]) return anchors[0][toKey];
    const last = anchors[anchors.length - 1];
    if (value >= last[fromKey]) return last[toKey];

    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (value >= a[fromKey] && value <= b[fromKey]) {
        const span = b[fromKey] - a[fromKey];
        if (span <= 0) return a[toKey];
        const ratio = (value - a[fromKey]) / span;
        return a[toKey] + ratio * (b[toKey] - a[toKey]);
      }
    }
    return last[toKey];
  }

  let ignoreScrollTarget = null;
  let ignoreScrollUntil = 0;

  function suppressScrollFor(targetName, durationMs = 110) {
    ignoreScrollTarget = targetName;
    ignoreScrollUntil = performance.now() + durationMs;
  }

  function syncBackdropScroll() {
    if (!el.editorBackdrop) return;
    el.editorBackdrop.scrollTop = el.mdEditor.scrollTop;
    el.editorBackdrop.scrollLeft = el.mdEditor.scrollLeft;
  }

  el.mdEditor.addEventListener('scroll', () => {
    syncBackdropScroll();
    if (!state.syncScroll || !state.panes.preview) return;
    if (ignoreScrollTarget === 'editor' && performance.now() < ignoreScrollUntil) return;

    const anchors = buildSyncAnchors();
    const targetPv = interpolateScroll(anchors, el.mdEditor.scrollTop, 'ed', 'pv');
    suppressScrollFor('preview');
    el.previewScroll.scrollTop = targetPv;
  });

  // 目录大纲当前章节自动高亮跟踪（ScrollSpy）
  let tocSpyRaf = 0;

  function updateTocActiveHeading() {
    if (!state.tocOpen) return;
    const headings = el.previewContent.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]');
    if (headings.length === 0) return;

    const containerTop = el.previewScroll.getBoundingClientRect().top;
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top - containerTop <= 72) {
        activeId = h.id;
      } else {
        break;
      }
    }
    el.tocList.querySelectorAll('.toc-item').forEach((item) => {
      item.classList.toggle('active', item.getAttribute('href') === `#${activeId}`);
    });
  }

  el.previewScroll.addEventListener('scroll', () => {
    if (state.tocOpen && !tocSpyRaf) {
      tocSpyRaf = requestAnimationFrame(() => {
        tocSpyRaf = 0;
        updateTocActiveHeading();
      });
    }
    if (!state.syncScroll || !state.panes.editor) return;
    if (ignoreScrollTarget === 'preview' && performance.now() < ignoreScrollUntil) return;

    const anchors = buildSyncAnchors();
    const targetEd = interpolateScroll(anchors, el.previewScroll.scrollTop, 'pv', 'ed');
    suppressScrollFor('editor');
    el.mdEditor.scrollTop = targetEd;
    syncBackdropScroll();
  });

  // 监听编辑区尺寸变化，确保高亮层宽度和折行测算完全同步
  if (typeof ResizeObserver !== 'undefined') {
    const syncResizeObserver = new ResizeObserver(() => {
      invalidateSyncMetrics();
      if (el.editorHighlights && el.mdEditor.clientWidth > 0) {
        el.editorHighlights.style.width = `${el.mdEditor.clientWidth}px`;
      }
    });
    syncResizeObserver.observe(el.mdEditor);
  }

  // 目录大纲点击平滑跳转（替代全局 CSS scroll-behavior: smooth，避免干扰同步滚动）
  el.tocList.addEventListener('click', (e) => {
    const link = e.target.closest('a.toc-item');
    if (!link) return;
    e.preventDefault();
    const id = link.getAttribute('href')?.slice(1);
    const target = id ? document.getElementById(id) : null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // =========================================================
  // 预览页选中文字 -> 编辑页实时高亮并居中定位
  // =========================================================
  let currentEditorHighlight = null; // { start, end, line }

  function escapeBackdropHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function buildLineCharOffsets(text) {
    const lines = text.split('\n');
    const starts = new Array(lines.length);
    let pos = 0;
    for (let i = 0; i < lines.length; i++) {
      starts[i] = pos;
      pos += lines[i].length + 1;
    }
    return { lines, starts };
  }

  // 去除常见 Markdown 语法符号，同时保留每个纯文本字符到原源码下标的映射
  function stripMarkdownWithMap(raw) {
    const chars = [];
    const map = [];
    const len = raw.length;
    let i = 0;
    let atLineStart = true;

    while (i < len) {
      // 行首块级前缀：标题 #、引用 >、列表 -/*/+/1.、任务 [x]/[ ]
      if (atLineStart) {
        const rest = raw.slice(i);
        const prefixMatch = rest.match(/^(?:[ \t]*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+))+/);
        if (prefixMatch && prefixMatch[0].length > 0) {
          i += prefixMatch[0].length;
          atLineStart = false;
          continue;
        }
        atLineStart = false;
      }

      const ch = raw[i];
      if (ch === '\n') {
        chars.push('\n');
        map.push(i);
        i++;
        atLineStart = true;
        continue;
      }

      // 跳过 <br/> / <br>
      if (ch === '<') {
        const brMatch = raw.slice(i).match(/^<br\s*\/?>/i);
        if (brMatch) {
          chars.push(' ');
          map.push(i);
          i += brMatch[0].length;
          continue;
        }
      }

      // 链接 [label](url) 或图片 ![alt](url)：保留 label/alt 的源码位置映射
      if (ch === '[' || (ch === '!' && raw[i + 1] === '[')) {
        const linkMatch = raw.slice(i).match(/^!?\[([^\]]+)\]\(([^)\n]+)\)/);
        if (linkMatch) {
          const labelStart = i + (ch === '!' ? 2 : 1);
          const label = linkMatch[1];
          for (let k = 0; k < label.length; k++) {
            chars.push(label[k]);
            map.push(labelStart + k);
          }
          i += linkMatch[0].length;
          continue;
        }
      }

      // 成对行内修饰符：*** / ** / __ / ~~ / == / ` / * / _
      const two = raw.slice(i, i + 2);
      if (two === '**' || two === '__' || two === '~~' || two === '==') {
        i += 2;
        continue;
      }
      if (ch === '`' || ch === '*') {
        i++;
        continue;
      }
      if (ch === '_' && (!raw[i - 1] || !/\w/.test(raw[i - 1]) || !raw[i + 1] || !/\w/.test(raw[i + 1]))) {
        i++;
        continue;
      }

      chars.push(ch);
      map.push(i);
      i++;
    }

    return { clean: chars.join(''), map };
  }

  function normalizeWhitespaceWithMap(str, origMap) {
    const out = [];
    const map = [];
    let lastWasSpace = true;
    for (let i = 0; i < str.length; i++) {
      const isSpace = /\s/.test(str[i]);
      if (isSpace) {
        if (!lastWasSpace) {
          out.push(' ');
          map.push(origMap ? origMap[i] : i);
          lastWasSpace = true;
        }
      } else {
        out.push(str[i]);
        map.push(origMap ? origMap[i] : i);
        lastWasSpace = false;
      }
    }
    if (out.length > 0 && out[out.length - 1] === ' ') {
      out.pop();
      map.pop();
    }
    return { text: out.join(''), map };
  }

  function findSpanInSlice(slice, selectedText) {
    const trimmed = selectedText.trim();
    if (!trimmed) return null;

    // 1. 精确匹配原文
    const exactIdx = slice.indexOf(trimmed);
    if (exactIdx !== -1) {
      return { start: exactIdx, end: exactIdx + trimmed.length };
    }

    // 2. 去除 Markdown 标记 + 折叠空白后精确映射回原源码位置
    const stripped = stripMarkdownWithMap(slice);
    const normClean = normalizeWhitespaceWithMap(stripped.clean, stripped.map);
    const normNeedle = trimmed.replace(/\s+/g, ' ');
    let matchIdx = normClean.text.indexOf(normNeedle);
    if (matchIdx === -1) {
      matchIdx = normClean.text.toLowerCase().indexOf(normNeedle.toLowerCase());
    }
    if (matchIdx !== -1 && normClean.map.length > 0) {
      const rawStart = normClean.map[matchIdx];
      const endPos = Math.min(normClean.map.length - 1, matchIdx + normNeedle.length - 1);
      const rawEnd = normClean.map[endPos] + 1;
      return { start: rawStart, end: rawEnd };
    }

    return null;
  }

  function locatePreviewSelectionInSource(selectedText, range) {
    const source = el.mdEditor.value;
    if (!source || !selectedText.trim()) return null;

    const getAnchorBlock = (node) => {
      const elem = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return elem ? elem.closest('[data-line-start]') : null;
    };

    const startBlock = getAnchorBlock(range.startContainer);
    const endBlock = getAnchorBlock(range.endContainer);

    const { lines, starts } = buildLineCharOffsets(source);
    const maxLine = Math.max(0, lines.length - 1);

    let lineStart = startBlock ? Number(startBlock.dataset.lineStart) : 0;
    let lineEnd = endBlock ? Number(endBlock.dataset.lineEnd ?? endBlock.dataset.lineStart) : maxLine;
    if (Number.isNaN(lineStart)) lineStart = 0;
    if (Number.isNaN(lineEnd)) lineEnd = lineStart;
    if (lineEnd < lineStart) [lineStart, lineEnd] = [lineEnd, lineStart];

    lineStart = Math.max(0, Math.min(maxLine, lineStart));
    lineEnd = Math.max(lineStart, Math.min(maxLine, lineEnd));

    const sliceStartChar = starts[lineStart];
    const sliceEndChar = starts[lineEnd] + lines[lineEnd].length;
    const blockSlice = source.slice(sliceStartChar, sliceEndChar);

    // 优先在选中块对应的精确行范围内匹配，避免误命中文档前面相同的词
    const inBlock = findSpanInSlice(blockSlice, selectedText);
    if (inBlock) {
      const absStart = sliceStartChar + inBlock.start;
      const absEnd = sliceStartChar + inBlock.end;
      const hitLine = source.slice(0, absStart).split('\n').length;
      return { start: absStart, end: absEnd, line: hitLine };
    }

    // 兜底：若选区跨块或来自特殊渲染节点，尝试在整篇文档搜索
    const inWhole = findSpanInSlice(source, selectedText);
    if (inWhole) {
      const hitLine = source.slice(0, inWhole.start).split('\n').length;
      return { start: inWhole.start, end: inWhole.end, line: hitLine };
    }

    // 最后兜底：高亮该块整行范围，确保用户依然能立刻定位位置
    if (startBlock) {
      return { start: sliceStartChar, end: sliceEndChar, line: lineStart + 1 };
    }
    return null;
  }

  function clearEditorHighlight() {
    currentEditorHighlight = null;
    if (el.editorHighlights) {
      el.editorHighlights.innerHTML = '';
    }
    if (el.syncLocateBadge) {
      el.syncLocateBadge.classList.add('hidden');
    }
  }

  function applyEditorHighlight(startIdx, endIdx, lineNum) {
    const text = el.mdEditor.value;
    if (!el.editorHighlights || !text) return;

    const safeStart = Math.max(0, Math.min(text.length, startIdx));
    const safeEnd = Math.max(safeStart, Math.min(text.length, endIdx));
    currentEditorHighlight = { start: safeStart, end: safeEnd, line: lineNum };

    // 找出包含高亮片段的完整首尾行，加上浅色整行底纹 + 醒目词块高亮
    const lineStartPos = text.lastIndexOf('\n', safeStart - 1) + 1;
    const nextNewline = text.indexOf('\n', safeEnd);
    const lineEndPos = nextNewline === -1 ? text.length : nextNewline;

    const beforeLine = escapeBackdropHtml(text.slice(0, lineStartPos));
    const linePrefix = escapeBackdropHtml(text.slice(lineStartPos, safeStart));
    const matched = escapeBackdropHtml(text.slice(safeStart, safeEnd));
    const lineSuffix = escapeBackdropHtml(text.slice(safeEnd, lineEndPos));
    const afterLine = escapeBackdropHtml(text.slice(lineEndPos));

    el.editorHighlights.style.width = `${el.mdEditor.clientWidth}px`;
    el.editorHighlights.innerHTML =
      `${beforeLine}<span class="editor-sync-line">${linePrefix}<mark class="editor-sync-highlight">${matched || ' '}</mark>${lineSuffix}</span>${afterLine}\n`;

    // 将编辑器平滑滚动到高亮词居中位置（同时暂时锁定同步滚动，防止预览页跟着跳走）
    if (state.panes.editor && el.mdEditor.clientHeight > 0) {
      const markEl = el.editorHighlights.querySelector('mark.editor-sync-highlight');
      const targetTop = markEl
        ? Math.max(0, markEl.offsetTop - Math.round(el.mdEditor.clientHeight * 0.35))
        : Math.max(0, getEditorLineTop(lineNum - 1) - Math.round(el.mdEditor.clientHeight * 0.35));

      suppressScrollFor('editor', 250);
      el.mdEditor.scrollTop = targetTop;
      syncBackdropScroll();
    }

    if (el.syncLocateBadge) {
      el.syncLocateBadge.textContent = `已定位第 ${lineNum} 行 · 点击编辑`;
      el.syncLocateBadge.classList.remove('hidden');
    }
  }

  let previewSelectTimer = null;

  function handlePreviewSelectionChange() {
    clearTimeout(previewSelectTimer);
    previewSelectTimer = setTimeout(() => {
      if (!state.panes.editor) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      if (!el.previewContent.contains(range.commonAncestorContainer)) return;

      const selectedText = sel.toString();
      if (!selectedText || !selectedText.trim()) return;

      const located = locatePreviewSelectionInSource(selectedText, range);
      if (located) {
        applyEditorHighlight(located.start, located.end, located.line);
      }
    }, 45);
  }

  el.previewContent.addEventListener('mouseup', handlePreviewSelectionChange);
  el.previewContent.addEventListener('keyup', handlePreviewSelectionChange);

  // 点击底部的定位胶囊，直接聚焦编辑区并选中对应源码准备修改
  if (el.syncLocateBadge) {
    el.syncLocateBadge.addEventListener('click', () => {
      if (!currentEditorHighlight) return;
      const { start, end } = currentEditorHighlight;
      suppressScrollFor('editor', 250);
      el.mdEditor.focus();
      el.mdEditor.setSelectionRange(start, end);
      updateEditorStats();
      syncBackdropScroll();
    });
  }

  // =========================================================
  // 导出独立 HTML
  // =========================================================
  function exportStandaloneHtml() {
    const rawName = state.activePath
      ? state.activePath.split('/').pop()
      : state.droppedFile
        ? state.droppedFile.name
        : 'document.md';
    const title = rawName.replace(/\.[^.]+$/, '');
    const rendered = el.previewContent.innerHTML;
    const docHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 36px 24px; background: #ffffff; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.78; }
    article { max-width: 820px; margin: 0 auto; }
    h1, h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 0.3em; }
    pre { background: #f6f8fa; padding: 14px 16px; border-radius: 8px; overflow-x: auto; border: 1px solid #e2e8f0; }
    code { font-family: Consolas, monospace; background: #eef2f7; padding: 2px 5px; border-radius: 4px; }
    pre code { background: transparent; padding: 0; }
    .code-block-header, .mermaid-header, .mermaid-source { display: none !important; }
    .mermaid-canvas { text-align: center; margin: 1.2em 0; }
    .mermaid-canvas svg { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 12px; }
    th { background: #f1f5f9; }
    blockquote, .callout { margin: 1em 0; padding: 10px 14px; border-left: 4px solid #2563eb; background: #f8fafc; border-radius: 0 8px 8px 0; }
    .callout-tip { border-left-color: #16a34a; background: #f0fdf4; }
    .callout-important { border-left-color: #7c3aed; background: #f5f3ff; }
    .callout-warning { border-left-color: #d97706; background: #fffbeb; }
    .callout-caution { border-left-color: #dc2626; background: #fef2f2; }
    .callout-title { font-weight: 700; margin-bottom: 4px; }
    .frontmatter-card { margin: 0 0 1.2em; padding: 10px 14px; border-radius: 8px; border: 1px solid #e2e8f0; background: #f8fafc; }
    .fm-grid { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 13px; }
    .fm-key { font-weight: 600; color: #64748b; margin-right: 5px; }
    details.md-details { margin: 1em 0; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 14px; background: #f8fafc; }
    details.md-details > summary { font-weight: 600; cursor: pointer; }
    kbd { font-family: Consolas, monospace; font-size: 0.85em; padding: 2px 6px; border: 1px solid #cbd5e1; border-radius: 4px; background: #f1f5f9; }
    mark { background: rgba(250, 204, 21, 0.42); padding: 1px 4px; border-radius: 3px; }
    .diff-add { background: rgba(22, 163, 74, 0.14); color: #15803d; display: block; }
    .diff-del { background: rgba(220, 38, 38, 0.14); color: #b91c1c; display: block; }
    li.task-item { list-style: none; margin-left: -1.4em; }
  </style>
</head>
<body>
  <article>${rendered}</article>
</body>
</html>`;

    const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出 ${title}.html`);
  }

  // =========================================================
  // SSE 实时监听本地磁盘变更
  // =========================================================
  function initEventStream() {
    const es = new EventSource('/api/events');

    es.addEventListener('connected', () => {
      el.sseStatus.classList.remove('offline');
      el.sseStatusText.textContent = '实时监听中';
    });

    es.addEventListener('fs-change', async (ev) => {
      // 忽略刚刚由自己保存触发的事件
      if (Date.now() - state.lastOwnSaveAt < 1000) return;

      let payload = {};
      try {
        payload = JSON.parse(ev.data || '{}');
      } catch {
        return;
      }

      await loadTree();

      if (state.activePath && payload.path === state.activePath) {
        if (!state.dirty) {
          await openFile(state.activePath, true);
          showToast('检测到外部更新，已自动刷新预览');
        } else {
          el.externalBanner.classList.remove('hidden');
        }
      }
    });

    es.addEventListener('root-changed', async (ev) => {
      let payload = {};
      try {
        payload = JSON.parse(ev.data || '{}');
      } catch {
        return;
      }
      await loadTree(false);
      if (payload.file) {
        await openFile(payload.file, true);
        showToast(`已打开：${payload.file}`);
      } else {
        const first = findFirstFile(state.tree);
        if (first) await openFile(first, true);
        else renderPreview();
      }
    });

    es.onerror = () => {
      el.sseStatus.classList.add('offline');
      el.sseStatusText.textContent = '重连中...';
    };
  }

  // =========================================================
  // 事件绑定与快捷键
  // =========================================================
  el.toggleSidebarBtn.addEventListener('click', () => togglePane('sidebar'));
  el.toggleEditorBtn.addEventListener('click', () => togglePane('editor'));
  el.togglePreviewBtn.addEventListener('click', () => togglePane('preview'));

  el.syncScrollBtn.addEventListener('click', () => {
    state.syncScroll = !state.syncScroll;
    applyLayout();
    savePrefs();
  });

  el.autosaveBtn.addEventListener('click', () => {
    state.autoSave = !state.autoSave;
    applyLayout();
    savePrefs();
    showToast(state.autoSave ? '已开启自动保存' : '已关闭自动保存');
  });

  el.tocToggleBtn.addEventListener('click', () => {
    state.tocOpen = !state.tocOpen;
    applyLayout();
    savePrefs();
  });
  el.tocCloseBtn.addEventListener('click', () => {
    state.tocOpen = false;
    applyLayout();
    savePrefs();
  });

  el.wideModeBtn.addEventListener('click', () => {
    state.wideMode = !state.wideMode;
    applyLayout();
    savePrefs();
  });

  el.printBtn.addEventListener('click', () => window.print());
  el.exportHtmlBtn.addEventListener('click', exportStandaloneHtml);
  el.historyBtn.addEventListener('click', openHistoryModal);
  el.historyModalClose.addEventListener('click', closeHistoryModal);
  el.historyCloseFooterBtn.addEventListener('click', closeHistoryModal);
  el.historyModalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.historyModalBackdrop) closeHistoryModal();
  });
  el.historyRestoreBtn.addEventListener('click', () => {
    if (typeof selectedSnapshotContent !== 'string') return;
    el.mdEditor.value = selectedSnapshotContent;
    closeHistoryModal();
    handleEditorInput();
    showToast('已恢复到所选历史版本（请按 Ctrl+S 保存确认）');
  });

  el.fontDecBtn.addEventListener('click', () => {
    state.fontScale = Math.max(-2, state.fontScale - 1);
    applyFontScale();
    savePrefs();
  });
  el.fontIncBtn.addEventListener('click', () => {
    state.fontScale = Math.min(4, state.fontScale + 1);
    applyFontScale();
    savePrefs();
  });

  el.themeToggleBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    savePrefs();
    // 切换明暗主题时自动重绘 Mermaid 配色
    if (lastMermaidBlocks.length > 0) {
      renderMermaidDiagrams(lastMermaidBlocks);
    }
  });

  el.docSearchToggleBtn.addEventListener('click', () => toggleDocSearch());
  el.docSearchClose.addEventListener('click', () => toggleDocSearch(false));
  el.docSearchInput.addEventListener('input', () => runDocSearch(el.docSearchInput.value));
  el.docSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      jumpDocSearch(docSearch.index + (e.shiftKey ? -1 : 1));
    } else if (e.key === 'Escape') {
      toggleDocSearch(false);
    }
  });
  el.docSearchPrev.addEventListener('click', () => jumpDocSearch(docSearch.index - 1));
  el.docSearchNext.addEventListener('click', () => jumpDocSearch(docSearch.index + 1));
  el.copyRichBtn.addEventListener('click', copyRichText);

  el.switchDirBtn.addEventListener('click', handleSwitchDir);
  el.newFileBtn.addEventListener('click', () => handleCreateFile(''));
  el.newFolderBtn.addEventListener('click', handleCreateFolder);
  el.refreshTreeBtn.addEventListener('click', () => {
    loadTree();
    showToast('目录已刷新');
  });

  el.searchModeNameBtn.addEventListener('click', () => {
    state.searchMode = 'name';
    el.searchModeNameBtn.classList.add('active');
    el.searchModeContentBtn.classList.remove('active');
    el.fileSearchInput.placeholder = '筛选 .md 文件...';
    renderFileTree();
  });

  el.searchModeContentBtn.addEventListener('click', () => {
    state.searchMode = 'content';
    el.searchModeContentBtn.classList.add('active');
    el.searchModeNameBtn.classList.remove('active');
    el.fileSearchInput.placeholder = '全文搜索所有 .md 正文...';
    if (state.searchQuery) runFullTextSearch(state.searchQuery);
  });

  el.fileSearchInput.addEventListener('input', () => {
    state.searchQuery = el.fileSearchInput.value.trim();
    el.fileSearchClear.classList.toggle('hidden', !state.searchQuery);
    if (state.searchMode === 'content') {
      clearTimeout(contentSearchTimer);
      contentSearchTimer = setTimeout(() => runFullTextSearch(state.searchQuery), 220);
    } else {
      renderFileTree();
    }
  });

  el.fileSearchClear.addEventListener('click', () => {
    el.fileSearchInput.value = '';
    state.searchQuery = '';
    el.fileSearchClear.classList.add('hidden');
    renderFileTree();
  });

  // 插图与剪贴板截屏贴图
  el.insertImageBtn.addEventListener('click', () => el.imageFileInput.click());
  el.imageFileInput.addEventListener('change', () => {
    const fileObj = el.imageFileInput.files && el.imageFileInput.files[0];
    if (fileObj) uploadAndInsertImage(fileObj);
    el.imageFileInput.value = '';
  });
  el.mdEditor.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
    if (!imgItem) return;
    const imgFile = imgItem.getAsFile();
    if (!imgFile) return;
    e.preventDefault();
    uploadAndInsertImage(imgFile);
  });

  // 源码查找与替换事件
  el.editorReplaceToggleBtn.addEventListener('click', () => toggleReplaceBar());
  el.replaceCloseBtn.addEventListener('click', () => toggleReplaceBar(false));
  el.replaceFindInput.addEventListener('input', updateReplaceMatchCount);
  el.replaceFindInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      findNextInEditor();
    } else if (e.key === 'Escape') {
      toggleReplaceBar(false);
    }
  });
  el.replaceNextBtn.addEventListener('click', findNextInEditor);
  el.replaceOneBtn.addEventListener('click', replaceOneInEditor);
  el.replaceAllBtn.addEventListener('click', replaceAllInEditor);

  el.saveBtn.addEventListener('click', () => saveCurrentFile(false));
  el.reloadExternalBtn.addEventListener('click', () => state.activePath && openFile(state.activePath, true));
  el.dismissExternalBtn.addEventListener('click', () => el.externalBanner.classList.add('hidden'));
  el.importDroppedBtn.addEventListener('click', importDroppedToWorkspace);
  el.dismissDroppedBtn.addEventListener('click', () => el.droppedBanner.classList.add('hidden'));

  document.querySelectorAll('.tool-btn[data-md]').forEach((btn) => {
    btn.addEventListener('click', () => insertMarkdown(btn.dataset.md));
  });

  el.mdEditor.addEventListener('input', handleEditorInput);
  el.mdEditor.addEventListener('keyup', updateEditorStats);
  el.mdEditor.addEventListener('click', updateEditorStats);

  // 编辑器内 Tab 缩进、智能回车续写列表/待办/引用、快捷排版
  el.mdEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = el.mdEditor.selectionStart;
      const end = el.mdEditor.selectionEnd;
      el.mdEditor.setRangeText('  ', start, end, 'end');
      handleEditorInput();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ta = el.mdEditor;
      if (ta.selectionStart === ta.selectionEnd) {
        const pos = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', pos - 1) + 1;
        const currentLine = ta.value.slice(lineStart, pos);

        // 任务列表续写
        const taskM = currentLine.match(/^(\s*[-*+]\s+)\[[ xX]\]\s+(.*)$/);
        if (taskM) {
          e.preventDefault();
          if (!taskM[2].trim()) {
            ta.setRangeText('', lineStart, pos, 'end');
          } else {
            ta.setRangeText(`\n${taskM[1]}[ ] `, pos, pos, 'end');
          }
          handleEditorInput();
          return;
        }
        // 无序列表续写
        const ulM = currentLine.match(/^(\s*[-*+]\s+)(.*)$/);
        if (ulM) {
          e.preventDefault();
          if (!ulM[2].trim()) {
            ta.setRangeText('', lineStart, pos, 'end');
          } else {
            ta.setRangeText(`\n${ulM[1]}`, pos, pos, 'end');
          }
          handleEditorInput();
          return;
        }
        // 有序列表自动递增续写
        const olM = currentLine.match(/^(\s*)(\d+)\.\s+(.*)$/);
        if (olM) {
          e.preventDefault();
          if (!olM[3].trim()) {
            ta.setRangeText('', lineStart, pos, 'end');
          } else {
            ta.setRangeText(`\n${olM[1]}${Number(olM[2]) + 1}. `, pos, pos, 'end');
          }
          handleEditorInput();
          return;
        }
        // 引用块 / 提示块续写
        const qtM = currentLine.match(/^(\s*>\s?)(.*)$/);
        if (qtM) {
          e.preventDefault();
          if (!qtM[2].trim()) {
            ta.setRangeText('', lineStart, pos, 'end');
          } else {
            ta.setRangeText(`\n${qtM[1].trimEnd()} `, pos, pos, 'end');
          }
          handleEditorInput();
          return;
        }
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      insertMarkdown('bold');
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      insertMarkdown('italic');
    }
  });

  // 全局快捷键
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (el.historyModalBackdrop && !el.historyModalBackdrop.classList.contains('hidden')) {
        closeHistoryModal();
        return;
      }
      if (el.calloutMenu && !el.calloutMenu.classList.contains('hidden')) {
        closeCalloutMenu();
        return;
      }
      if (!el.lightboxBackdrop.classList.contains('hidden')) {
        closeLightbox();
        return;
      }
      if (!el.editorReplaceBar.classList.contains('hidden')) {
        toggleReplaceBar(false);
        return;
      }
      if (currentEditorHighlight) {
        clearEditorHighlight();
      }
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      saveCurrentFile(false);
    } else if (key === 'h') {
      e.preventDefault();
      toggleReplaceBar(true);
    } else if (key === 'f' && e.shiftKey) {
      e.preventDefault();
      toggleDocSearch(true);
    } else if (key === '1') {
      e.preventDefault();
      togglePane('sidebar');
    } else if (key === '2') {
      e.preventDefault();
      togglePane('editor');
    } else if (key === '3') {
      e.preventDefault();
      togglePane('preview');
    }
  });

  // =========================================================
  // 启动初始化
  // =========================================================
  applyTheme();
  applyFontScale();
  applyLayout();
  initResizers();
  initLightbox();
  initCalloutMenu();
  initDragAndDrop();
  loadTree(true);
  initEventStream();
})();
