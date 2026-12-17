# Folder Edition · 对话存档

将多轮问答存入自己的文件夹。支持 Windows 桌面 Chrome、Edge 和 Tampermonkey。保留 ChatGPT Exporter 原菜单。

**[安装 ChatGPT 文件夹版 2.44.0.7](https://github.com/aiyinsitan520/chatgpt-exporter/releases/download/folder-v2.44.0.7/ChatGPT-Folder-2.44.0.7.user.js)** · [全部版本与校验和](https://github.com/aiyinsitan520/chatgpt-exporter/releases) · [使用与回滚](使用说明.md) · [构建与测试](维护说明.md)

在油猴确认脚本名称为 **ChatGPT Exporter · Folder Edition**。使用这个版本时，同一网站只启用一个导出器。刷新后，点页面右下角的“文件夹”。

| 想做什么 | 操作 |
| --- | --- |
| 保存这一整条会话 | 选文件夹、选格式，再点“保存当前对话”。保存当前分支的多轮问答。 |
| 切换常用文件夹 | 点“切换”或在面板内按 Alt+1 至 Alt+4。 |
| 有新回答就自动保存 | 先选范围，再打开开关。刷新、重新授权后需手动开启。 |
| 补存某个项目最近一周的内容 | 批量导出 → 指定项目 → 近 7 天 → 查找对话 → 勾选后保存。 |

同一目录、账号、工作区、会话、分支和格式通常维护一个文件。已保存且未变的内容会跳过。遇到手改、早期问答缺失或无法确认的同名文件时，旧文件会保留。建议把个人批注写在单独的笔记里。

**只授权专用目录。** 目录记忆需显式同意，文件夹句柄保存在当前站点的 IndexedDB。同源网页脚本可能使用仍获授权的目录。浏览器权限失效时需要点击“重新授权”。脚本不启用远程自动更新。

## 从源码构建

在本目录运行以下命令。Python 构建只用标准库。测试使用 Node.js 24 和 Python Playwright，浏览器测试只处理合成数据。

```powershell
python -B build.py
node --check ChatGPT-Folder.user.js
node verify.cjs
node --test --test-reporter=spec tests/folder.test.mjs
python -X utf8 -B test.py
```

本目录固定使用 MIT 许可的 [pionxzh/chatgpt-exporter 2.44.0](https://github.com/pionxzh/chatgpt-exporter/tree/84952cf52baef55e8d8d003650331edcfe1fcab2) 构建产物，校验摘要后注入文件夹模块。仓库根目录的上游工程保留其原有版本和构建方式。本目录独立构建，打包后的脚本随 Release 提供。
