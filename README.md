<div align="center">

# 星潮 · ChatGPT Theme

给 macOS 上的 ChatGPT 换一片会动的星空与远海。21 套 WebGPU 场景，含可拨动星潮海面与 12 套远海海况，支持侧边聊天、智能阅读宽度、专注计时与本地音效。

[![macOS](https://img.shields.io/badge/macOS-ChatGPT%20Desktop-111827?style=flat-square&logo=apple&logoColor=white)](https://github.com/Bryant-Yang/chatgpt-theme)
[![WebGPU](https://img.shields.io/badge/WebGPU-21%20Scenes%20%2B%20FFT%20Ocean-0f766e?style=flat-square)](https://github.com/Bryant-Yang/chatgpt-theme)
[![Release](https://img.shields.io/badge/Release-Latest-1d4ed8?style=flat-square)](https://github.com/Bryant-Yang/chatgpt-theme/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-374151?style=flat-square)](LICENSE)

[下载源码](https://github.com/Bryant-Yang/chatgpt-theme/releases/latest) · [有声演示](https://github.com/Bryant-Yang/chatgpt-theme/releases/download/v1.1.0/tide-atelier-demo.mp4) · [纯净首屏](previews/星潮.png) · [声音工坊](previews/声音.jpg) · [Antigravity 姊妹版](https://github.com/Bryant-Yang/antigravity-theme)

<br />

<img src="previews/侧栏入口.jpg" alt="星潮主题与场景选择器的离线预览" width="100%" />

</div>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="previews/远海海平线.jpg" alt="远海海平线与 12 套海况预设" width="100%" />
      <sub><b>远海海平线</b> · 3 级联 FFT 涌浪与 12 套海况预设</sub>
    </td>
    <td width="50%" align="center">
      <img src="previews/侧边聊天-星潮.jpg" alt="侧边聊天共享星潮景深" width="100%" />
      <sub><b>侧边聊天 · 星潮</b> · 主窗与分屏共享同一片动态景深</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="previews/侧边聊天-水墨.jpg" alt="水墨云海浅色宣纸与侧边聊天" width="100%" />
      <sub><b>侧边聊天 · 水墨</b> · 浅色宣纸阅读底色与柔和远山</sub>
    </td>
    <td width="50%" align="center">
      <img src="previews/智能宽度.jpg" alt="视觉工坊与智能对话宽度" width="100%" />
      <sub><b>视觉工坊</b> · 智能正文宽度、背景遮罩与毛玻璃模糊</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="previews/动效.jpg" alt="动效工坊" width="100%" />
      <sub><b>动效工坊</b> · 掠过星环的流星、点击涟漪与打字火花</sub>
    </td>
    <td width="50%" align="center">
      <img src="previews/专注.jpg" alt="禅模式与专注计时" width="100%" />
      <sub><b>专注计时</b> · <code>⌥⇧Z</code> 禅模式与环形番茄钟</sub>
    </td>
  </tr>
</table>

## 开始使用

下载解压后双击 [`preview.html`](preview.html) 即可离线体验。桌面版适配 `/Applications/ChatGPT.app`（`com.openai.codex`，测试版本 `26.1209.22210`），需要 Swift 6 和 Node.js 22+（优先使用客户端自带 Node）：

1. 保存工作，按 `⌘Q` 退出 ChatGPT。
2. 运行 `./service/install.command && ./launcher/install.command`。
3. 打开 `~/Applications/ChatGPT 星潮.app`，点击侧栏「主题工坊」或按 `⌥⇧T`；按 `⌥⇧Z` 切换禅模式。

**可选 · Dock 自动切换**（先把原版 ChatGPT 固定在 Dock，切换时 Dock 会短暂重启）：

```sh
swift launcher/dock.swift replace
swift launcher/dock.swift auto
```

## 还原与隐私

- **还原 / 卸载**：菜单栏「ChatGPT → 服务 → 星潮 · 还原默认外观」；还原 Dock 用 `launcher/restore-dock.command`；卸载先还原并退出，再运行 `service/uninstall.command` 并移除「ChatGPT 星潮.app」。
- **隐私**：非官方项目，通过本地调试管道注入 CSS/JS，不改应用包、不开放外部端口；请只运行可信源码。主题音效默认关闭且无需录音权限（ChatGPT 自带「音频可视化」会另行请求系统音频权限）。

[MIT](LICENSE) · 20 个场景来自 [Antigravity Theme Studio](https://github.com/Bryant-Yang/antigravity-theme)，保留[原许可](LICENSE.warm-atelier)。
