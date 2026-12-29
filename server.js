/**
 * 轻量本地 Markdown 预览与编辑服务（零外部依赖）
 * 启动方式：
 *   node server.js
 *   node server.js --port 3456 --dir "D:\MyNotes"
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');

// 解析命令行参数（支持 --dir / --file / 直接拖入文件或文件夹路径）
function applyTargetPath(args, rawTarget) {
  if (!rawTarget) return;
  const resolved = path.resolve(rawTarget);
  if (!fs.existsSync(resolved)) return;
  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    args.dir = resolved;
  } else if (stat.isFile()) {
    args.dir = path.dirname(resolved);
    args.initialFile = path.basename(resolved);
  }
}

function parseArgs(argv) {
  const args = {
    port: 3456,
    host: '127.0.0.1',
    dir: path.join(__dirname, 'docs'),
    initialFile: null,
    open: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if ((token === '--port' || token === '-p') && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 65536) {
        args.port = parsed;
      }
    } else if ((token === '--dir' || token === '-d' || token === '--file' || token === '-f') && argv[i + 1]) {
      applyTargetPath(args, argv[++i]);
    } else if (token === '--host' && argv[i + 1]) {
      args.host = argv[++i];
    } else if (token === '--open' || token === '-o') {
      args.open = true;
    } else if (!token.startsWith('-')) {
      applyTargetPath(args, token);
    }
  }
  return args;
}

// 在系统默认浏览器中打开页面
function openInBrowser(url) {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {
    // 忽略浏览器启动回调异常
  });
}

const config = parseArgs(process.argv);
const PUBLIC_DIR = path.join(__dirname, 'public');
const HISTORY_DIR = path.join(__dirname, '.history');
const IGNORED_NAMES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.DS_Store',
  'Thumbs.db',
  '.idea',
  '.vscode',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
  '.markdown': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

// 确保默认文档目录存在
let currentRootDir = config.dir;
if (!fs.existsSync(currentRootDir)) {
  fs.mkdirSync(currentRootDir, { recursive: true });
}

// 维护 SSE 客户端集合与目录监听器
const sseClients = new Set();
let dirWatcher = null;
let watchDebounceTimer = null;

function broadcastEvent(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

function setupWatcher(targetDir) {
  if (dirWatcher) {
    try {
      dirWatcher.close();
    } catch {
      // 忽略关闭异常
    }
    dirWatcher = null;
  }

  try {
    // Windows 与 macOS 原生支持 recursive: true
    dirWatcher = fs.watch(targetDir, { recursive: true }, (eventType, filename) => {
      if (!filename) return;
      const normalized = filename.replace(/\\/g, '/');
      if (normalized.split('/').some((seg) => IGNORED_NAMES.has(seg))) return;

      clearTimeout(watchDebounceTimer);
      watchDebounceTimer = setTimeout(() => {
        broadcastEvent('fs-change', {
          eventType,
          path: normalized,
          timestamp: Date.now(),
        });
      }, 180);
    });

    dirWatcher.on('error', () => {
      // 避免监听错误导致进程崩溃
    });
  } catch {
    // 若系统不支持 recursive watch，则降级为手动刷新/保存同步
  }
}

setupWatcher(currentRootDir);

// 校验并解析相对路径，防止路径穿越攻击
function resolveSafePath(rootDir, relPath = '') {
  const cleaned = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, cleaned);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return resolvedTarget;
}

function isMarkdownFile(name) {
  const lower = name.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown');
}

// 检测文件是否只读（兼容 Windows ReadOnly 属性与 POSIX 权限位）
function isFileReadOnly(fullPath) {
  try {
    const stat = fs.statSync(fullPath);
    if ((stat.mode & 0o200) === 0) return true;
    fs.accessSync(fullPath, fs.constants.W_OK);
    return false;
  } catch {
    return true;
  }
}

// 为文件生成独立历史快照目录（不污染用户自己的文档/Git 目录）
function getHistoryDirForFile(fullPath) {
  const hash = crypto.createHash('sha1').update(path.resolve(fullPath).toLowerCase()).digest('hex');
  return path.join(HISTORY_DIR, hash);
}

function recordHistorySnapshot(fullPath, previousContent) {
  try {
    if (typeof previousContent !== 'string' || previousContent.length === 0) return;
    const dir = getHistoryDirForFile(fullPath);
    fs.mkdirSync(dir, { recursive: true });
    const ts = Date.now();
    const id = `${ts}-${Math.random().toString(36).slice(2, 6)}`;
    const snapshot = {
      id,
      ts,
      size: Buffer.byteLength(previousContent, 'utf-8'),
      content: previousContent,
    };
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(snapshot), 'utf-8');

    // 仅保留最近 15 份快照
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of files.slice(15)) {
      try {
        fs.unlinkSync(path.join(dir, stale));
      } catch {
        // 忽略清理失败
      }
    }
  } catch {
    // 快照失败不影响正常保存
  }
}

// 递归全文检索当前目录下所有 Markdown 文件
function searchMarkdownContent(rootDir, query, maxMatches = 80) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const results = [];

  const walk = (dir) => {
    if (results.length >= maxMatches) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxMatches) break;
      if (IGNORED_NAMES.has(entry.name) || entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && isMarkdownFile(entry.name)) {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > 2 * 1024 * 1024) continue;
          const text = fs.readFileSync(fullPath, 'utf-8');
          const lines = text.split(/\r?\n/);
          const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          let perFile = 0;
          for (let i = 0; i < lines.length; i++) {
            const lineText = lines[i];
            const idx = lineText.toLowerCase().indexOf(q);
            if (idx !== -1) {
              const start = Math.max(0, idx - 26);
              const end = Math.min(lineText.length, idx + q.length + 54);
              const snippet = (start > 0 ? '…' : '') + lineText.slice(start, end).trim() + (end < lineText.length ? '…' : '');
              results.push({
                path: relPath,
                name: entry.name,
                line: i + 1,
                snippet,
              });
              perFile++;
              if (results.length >= maxMatches || perFile >= 6) break;
            }
          }
        } catch {
          // 忽略不可读取文件
        }
      }
    }
  };

  walk(rootDir);
  return results;
}

// 递归构建目录树（仅包含目录和 Markdown 文件）
function buildFileTree(dirPath, rootDir) {
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const folders = [];
  const files = [];

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name) || entry.name.startsWith('.')) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      const children = buildFileTree(fullPath, rootDir);
      folders.push({
        type: 'dir',
        name: entry.name,
        path: relPath,
        children,
      });
    } else if (entry.isFile() && isMarkdownFile(entry.name)) {
      let stat = null;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        // 忽略临时不可读取文件
      }
      files.push({
        type: 'file',
        name: entry.name,
        path: relPath,
        size: stat ? stat.size : 0,
        mtime: stat ? stat.mtimeMs : 0,
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  return [...folders, ...files];
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    const MAX_BYTES = 25 * 1024 * 1024; // 25MB 上限（兼容高清截图粘贴）

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('JSON 格式无效'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  // 1. 服务信息
  if (req.method === 'GET' && pathname === '/api/info') {
    return sendJson(res, 200, {
      rootDir: currentRootDir,
      defaultDir: config.dir,
      platform: process.platform,
    });
  }

  // 2. 切换工作目录
  if (req.method === 'POST' && pathname === '/api/root') {
    try {
      const body = await readJsonBody(req);
      const nextDir = path.resolve(String(body.dir || '').trim());
      if (!nextDir || !fs.existsSync(nextDir) || !fs.statSync(nextDir).isDirectory()) {
        return sendJson(res, 400, { error: '目录不存在或不是有效文件夹' });
      }
      currentRootDir = nextDir;
      setupWatcher(currentRootDir);
      broadcastEvent('root-changed', { rootDir: currentRootDir, file: null });
      return sendJson(res, 200, {
        rootDir: currentRootDir,
        tree: buildFileTree(currentRootDir, currentRootDir),
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 2.5 通过本地路径打开文件或目录（供 start.bat 拖入 .md 文件或文件夹时调用）
  if (req.method === 'POST' && pathname === '/api/open-target') {
    try {
      const body = await readJsonBody(req);
      const rawTarget = String(body.targetPath || '').trim();
      if (!rawTarget) {
        return sendJson(res, 400, { error: '目标路径不能为空' });
      }
      const resolved = path.resolve(rawTarget);
      if (!fs.existsSync(resolved)) {
        return sendJson(res, 404, { error: '文件或目录不存在' });
      }
      const stat = fs.statSync(resolved);
      let fileToOpen = null;
      if (stat.isDirectory()) {
        currentRootDir = resolved;
      } else if (stat.isFile()) {
        if (!isMarkdownFile(resolved)) {
          return sendJson(res, 400, { error: '仅支持打开 .md / .markdown 文件' });
        }
        currentRootDir = path.dirname(resolved);
        fileToOpen = path.basename(resolved);
      } else {
        return sendJson(res, 400, { error: '不支持的目标类型' });
      }
      setupWatcher(currentRootDir);
      broadcastEvent('root-changed', { rootDir: currentRootDir, file: fileToOpen });
      return sendJson(res, 200, {
        ok: true,
        rootDir: currentRootDir,
        file: fileToOpen,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 3. 获取文件树
  if (req.method === 'GET' && pathname === '/api/tree') {
    return sendJson(res, 200, {
      rootDir: currentRootDir,
      tree: buildFileTree(currentRootDir, currentRootDir),
    });
  }

  // 4. 读取单个 Markdown 文件
  if (req.method === 'GET' && pathname === '/api/file') {
    const relPath = urlObj.searchParams.get('path') || '';
    const fullPath = resolveSafePath(currentRootDir, relPath);
    if (!fullPath || !isMarkdownFile(fullPath)) {
      return sendJson(res, 400, { error: '无效的 Markdown 文件路径' });
    }
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      return sendJson(res, 404, { error: '文件不存在' });
    }
    const content = fs.readFileSync(fullPath, 'utf-8');
    const stat = fs.statSync(fullPath);
    return sendJson(res, 200, {
      path: path.relative(currentRootDir, fullPath).replace(/\\/g, '/'),
      name: path.basename(fullPath),
      content,
      size: stat.size,
      mtime: stat.mtimeMs,
      readOnly: isFileReadOnly(fullPath),
    });
  }

  // 5. 保存 Markdown 文件内容（支持只读检测、一键解锁保存、自动记录版本快照）
  if (req.method === 'PUT' && pathname === '/api/file') {
    try {
      const body = await readJsonBody(req);
      const relPath = String(body.path || '').trim();
      const content = typeof body.content === 'string' ? body.content : '';
      const forceUnlock = Boolean(body.forceUnlock);
      const fullPath = resolveSafePath(currentRootDir, relPath);
      if (!fullPath || !isMarkdownFile(fullPath)) {
        return sendJson(res, 400, { error: '仅支持保存 .md / .markdown 文件' });
      }
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });

      let unlocked = false;
      if (fs.existsSync(fullPath)) {
        if (isFileReadOnly(fullPath)) {
          if (!forceUnlock) {
            return sendJson(res, 423, {
              error: '该文件当前为只读属性，无法直接覆盖保存',
              code: 'READ_ONLY',
              readOnly: true,
            });
          }
          fs.chmodSync(fullPath, 0o666);
          unlocked = true;
        }
        // 保存前若内容变化，自动留一份历史版本快照
        try {
          const prev = fs.readFileSync(fullPath, 'utf-8');
          if (prev !== content) {
            recordHistorySnapshot(fullPath, prev);
          }
        } catch {
          // 忽略快照读取异常
        }
      }

      fs.writeFileSync(fullPath, content, 'utf-8');
      const stat = fs.statSync(fullPath);
      return sendJson(res, 200, {
        ok: true,
        unlocked,
        readOnly: false,
        path: path.relative(currentRootDir, fullPath).replace(/\\/g, '/'),
        size: stat.size,
        mtime: stat.mtimeMs,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5.2 全文内容检索
  if (req.method === 'GET' && pathname === '/api/search') {
    const q = urlObj.searchParams.get('q') || '';
    const matches = searchMarkdownContent(currentRootDir, q);
    return sendJson(res, 200, { query: q, matches });
  }

  // 5.4 粘贴 / 上传本地图片到当前文档同级 assets/ 目录
  if (req.method === 'POST' && pathname === '/api/upload-image') {
    try {
      const body = await readJsonBody(req);
      const dataUrl = String(body.dataUrl || '');
      const docPath = String(body.docPath || '').trim();
      const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,(.+)$/i);
      if (!m) {
        return sendJson(res, 400, { error: '不支持的图片格式（仅支持 PNG/JPG/GIF/WebP/SVG）' });
      }
      const extMap = { png: '.png', jpeg: '.jpg', jpg: '.jpg', gif: '.gif', webp: '.webp', 'svg+xml': '.svg' };
      const ext = extMap[m[1].toLowerCase()] || '.png';
      const buffer = Buffer.from(m[2], 'base64');

      // 优先存放在当前文档所在目录的 assets/ 下，保持相对路径最简洁
      const docDirRel = docPath && docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/')) : '';
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const rand = Math.random().toString(36).slice(2, 6);
      const safeName = `img-${stamp}-${rand}${ext}`;
      const relFromRoot = docDirRel ? `${docDirRel}/assets/${safeName}` : `assets/${safeName}`;
      const fullImgPath = resolveSafePath(currentRootDir, relFromRoot);
      if (!fullImgPath) {
        return sendJson(res, 400, { error: '图片保存路径不合法' });
      }
      fs.mkdirSync(path.dirname(fullImgPath), { recursive: true });
      fs.writeFileSync(fullImgPath, buffer);

      const relForMarkdown = `assets/${safeName}`;
      return sendJson(res, 201, {
        ok: true,
        relPath: relForMarkdown,
        rootRelPath: relFromRoot,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5.6 获取文件历史版本快照列表
  if (req.method === 'GET' && pathname === '/api/history') {
    const relPath = urlObj.searchParams.get('path') || '';
    const fullPath = resolveSafePath(currentRootDir, relPath);
    if (!fullPath || !isMarkdownFile(fullPath)) {
      return sendJson(res, 400, { error: '无效的文件路径' });
    }
    const dir = getHistoryDirForFile(fullPath);
    if (!fs.existsSync(dir)) {
      return sendJson(res, 200, { items: [] });
    }
    const items = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .map((f) => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
          const firstLine = String(data.content || '')
            .split(/\r?\n/)
            .find((l) => l.trim()) || '(空文档)';
          return {
            id: data.id,
            ts: data.ts,
            size: data.size,
            preview: firstLine.slice(0, 60),
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return sendJson(res, 200, { items });
  }

  // 5.7 读取单个历史快照完整内容
  if (req.method === 'GET' && pathname === '/api/history/item') {
    const relPath = urlObj.searchParams.get('path') || '';
    const id = String(urlObj.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const fullPath = resolveSafePath(currentRootDir, relPath);
    if (!fullPath || !id) {
      return sendJson(res, 400, { error: '参数无效' });
    }
    const snapFile = path.join(getHistoryDirForFile(fullPath), `${id}.json`);
    if (!fs.existsSync(snapFile)) {
      return sendJson(res, 404, { error: '快照不存在' });
    }
    const data = JSON.parse(fs.readFileSync(snapFile, 'utf-8'));
    return sendJson(res, 200, data);
  }

  // 6. 新建文件或文件夹
  if (req.method === 'POST' && pathname === '/api/create') {
    try {
      const body = await readJsonBody(req);
      const type = body.type === 'dir' ? 'dir' : 'file';
      let relPath = String(body.path || '').trim().replace(/\\/g, '/');
      if (!relPath) {
        return sendJson(res, 400, { error: '名称不能为空' });
      }
      if (type === 'file' && !isMarkdownFile(relPath)) {
        relPath += '.md';
      }
      const fullPath = resolveSafePath(currentRootDir, relPath);
      if (!fullPath) {
        return sendJson(res, 400, { error: '路径不合法' });
      }
      if (fs.existsSync(fullPath)) {
        return sendJson(res, 409, { error: '同名文件或文件夹已存在' });
      }
      if (type === 'dir') {
        fs.mkdirSync(fullPath, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        const title = path.basename(fullPath, path.extname(fullPath));
        const initialContent =
          typeof body.content === 'string' ? body.content : `# ${title}\n\n`;
        fs.writeFileSync(fullPath, initialContent, 'utf-8');
      }
      return sendJson(res, 201, {
        ok: true,
        type,
        path: path.relative(currentRootDir, fullPath).replace(/\\/g, '/'),
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 7. 重命名文件或文件夹
  if (req.method === 'POST' && pathname === '/api/rename') {
    try {
      const body = await readJsonBody(req);
      const oldRel = String(body.oldPath || '').trim();
      let newRel = String(body.newPath || '').trim();
      const oldFull = resolveSafePath(currentRootDir, oldRel);
      if (!oldFull || !fs.existsSync(oldFull)) {
        return sendJson(res, 404, { error: '源文件或目录不存在' });
      }
      const isDir = fs.statSync(oldFull).isDirectory();
      if (!isDir && !isMarkdownFile(newRel)) {
        newRel += '.md';
      }
      const newFull = resolveSafePath(currentRootDir, newRel);
      if (!newFull) {
        return sendJson(res, 400, { error: '目标路径不合法' });
      }
      if (fs.existsSync(newFull)) {
        return sendJson(res, 409, { error: '目标名称已存在' });
      }
      fs.mkdirSync(path.dirname(newFull), { recursive: true });
      fs.renameSync(oldFull, newFull);
      return sendJson(res, 200, {
        ok: true,
        path: path.relative(currentRootDir, newFull).replace(/\\/g, '/'),
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 8. 删除文件或空目录
  if (req.method === 'DELETE' && pathname === '/api/file') {
    const relPath = urlObj.searchParams.get('path') || '';
    const fullPath = resolveSafePath(currentRootDir, relPath);
    if (!fullPath || fullPath === path.resolve(currentRootDir)) {
      return sendJson(res, 400, { error: '无效的删除路径' });
    }
    if (!fs.existsSync(fullPath)) {
      return sendJson(res, 404, { error: '文件或目录不存在' });
    }
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        fs.rmSync(fullPath, { recursive: true, force: true });
      } else {
        fs.unlinkSync(fullPath);
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // 9. 读取相对路径图片等静态资源（用于预览本地图片）
  if (req.method === 'GET' && pathname === '/api/asset') {
    const relPath = urlObj.searchParams.get('path') || '';
    const fullPath = resolveSafePath(currentRootDir, relPath);
    if (!fullPath || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      res.writeHead(404);
      res.end('Asset not found');
      return;
    }
    return serveStaticFile(res, fullPath);
  }

  // 10. SSE 实时监听通道
  if (req.method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ rootDir: currentRootDir })}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
    return;
  }

  return sendJson(res, 404, { error: 'API 路由不存在' });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);

  if (urlObj.pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }

  // 静态资源路由
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const staticPath = resolveSafePath(PUBLIC_DIR, reqPath);
  if (!staticPath || !fs.existsSync(staticPath) || !fs.statSync(staticPath).isFile()) {
    return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
  }
  return serveStaticFile(res, staticPath);
});

function startServer(port, attemptsLeft = 10) {
  const onListening = () => {
    const baseUrl = `http://${config.host}:${port}`;
    const openUrl = config.initialFile
      ? `${baseUrl}/?file=${encodeURIComponent(config.initialFile)}`
      : baseUrl;
    console.log('====================================================');
    console.log(`  MarkPane 本地 Markdown 预览服务已启动`);
    console.log(`  访问地址: ${openUrl}`);
    console.log(`  当前目录: ${currentRootDir}`);
    if (config.initialFile) {
      console.log(`  目标文件: ${config.initialFile}`);
    }
    console.log(`  关闭本窗口或按 Ctrl+C 即可停止服务`);
    console.log('====================================================');
    if (config.open) {
      openInBrowser(openUrl);
    }
  };

  server.once('listening', onListening);
  server.once('error', (err) => {
    server.removeListener('listening', onListening);
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      console.log(`端口 ${port} 已被占用，尝试切换到端口 ${port + 1}...`);
      startServer(port + 1, attemptsLeft - 1);
    } else {
      console.error('服务启动失败:', err.message);
      process.exit(1);
    }
  });

  server.listen(port, config.host);
}

startServer(config.port);
