@echo off
chcp 65001 >nul
title MarkPane - 本地 Markdown 预览服务
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 后再运行本脚本。
  pause
  exit /b 1
)

node "%~dp0launcher.js" %*

if errorlevel 1 (
  echo.
  echo 服务异常退出，按任意键关闭窗口...
  pause >nul
)
