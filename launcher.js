/**
 * MarkPane 智能启动器
 * - 支持直接双击启动，或将 .md 文件 / 文件夹拖到 start.bat 上打开
 * - 若 3456 端口已运行 MarkPane，则复用现有服务并自动切换目录/定位文件后打开浏览器
 */

const http = require('http');
const path = require('path');
const { exec, spawn } = require('child_process');

const HOST = '127.0.0.1';
const PORT = 3456;
const targetArg = process.argv[2] ? path.resolve(process.argv[2]) : '';

function openInBrowser(url) {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function requestJson(method, pathname, bodyObj) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        hostname: HOST,
        port: PORT,
        path: pathname,
        method,
        timeout: 1200,
        headers: payload
          ? {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let data = {};
          try {
            data = JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}');
          } catch {
            // 忽略非 JSON
          }
          resolve({ statusCode: res.statusCode, data });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  // 1. 探测已有 MarkPane 实例
  let isRunning = false;
  try {
    const info = await requestJson('GET', '/api/info');
    if (info.statusCode === 200 && info.data && info.data.rootDir) {
      isRunning = true;
    }
  } catch {
    isRunning = false;
  }

  // 2. 若服务已运行：直接复用并在浏览器中打开目标文件或主页
  if (isRunning) {
    let targetUrl = `http://${HOST}:${PORT}`;
    if (targetArg) {
      try {
        const res = await requestJson('POST', '/api/open-target', { targetPath: targetArg });
        if (res.statusCode === 200) {
          if (res.data.file) {
            targetUrl = `${targetUrl}/?file=${encodeURIComponent(res.data.file)}`;
          }
          console.log(`MarkPane 服务已在运行，已切换到：${res.data.rootDir}`);
          if (res.data.file) {
            console.log(`正在浏览器中打开文件：${res.data.file}`);
          }
        } else {
          console.error(`打开失败：${res.data.error || '未知错误'}`);
          process.exit(1);
        }
      } catch (err) {
        console.error(`与运行中的服务通信失败：${err.message}`);
        process.exit(1);
      }
    } else {
      console.log('MarkPane 服务已在运行，正在为你打开浏览器窗口...');
    }
    openInBrowser(targetUrl);
    setTimeout(() => process.exit(0), 600);
    return;
  }

  // 3. 若服务未运行：直接启动 server.js 并自动打开浏览器
  const serverArgs = [path.join(__dirname, 'server.js'), '--open'];
  if (targetArg) {
    serverArgs.push(targetArg);
  }
  const child = spawn(process.execPath, serverArgs, { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code || 0));
}

main();
