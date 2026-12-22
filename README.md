# 星潮 · ChatGPT Theme

给 macOS 上的 ChatGPT 换一片会动的星空。21 个 WebGPU 场景，含可拨动的星潮海面和 12 套远海海况。支持侧边聊天、智能对话宽度、专注计时和本地音效。

![星潮主题与场景选择器的离线预览](previews/侧栏入口.jpg)

[下载源码](https://github.com/Bryant-Yang/chatgpt-theme/releases/latest) · [有声演示](https://github.com/Bryant-Yang/chatgpt-theme/releases/download/v1.1.0/tide-atelier-demo.mp4) · [智能宽度](previews/智能宽度.jpg) · [水墨侧聊](previews/侧边聊天-水墨.jpg)

## 开始使用

下载解压后，双击 `preview.html` 即可离线体验。

桌面版适配 `/Applications/ChatGPT.app`（`com.openai.codex`，测试版本 26.1209.22210）。需要 Swift 6 和 Node.js 22+，优先使用客户端自带的 Node。

1. 保存工作，按 ⌘Q 退出 ChatGPT。
2. 在项目目录运行 `./service/install.command && ./launcher/install.command`。
3. 打开 `~/Applications/ChatGPT 星潮.app`，点击侧栏「主题工坊」或按 ⌥⇧T。按 ⌥⇧Z 切换禅模式。

**可选的 Dock 自动切换**　先把原版 ChatGPT 固定在 Dock，再运行以下命令。启动后原版接管同一位置，完全退出后换回星潮。切换时 Dock 会短暂重启。

```sh
swift launcher/dock.swift replace
swift launcher/dock.swift auto
```

## 还原与隐私

- 还原外观用「ChatGPT → 服务 → 星潮 · 还原默认外观」。还原 Dock 用 `launcher/restore-dock.command`。
- 卸载时先还原，退出 ChatGPT，运行 `service/uninstall.command`，再移除「ChatGPT 星潮.app」。
- 星潮是非官方项目，通过本地调试管道在 ChatGPT 窗口中运行 CSS 和 JavaScript，不改应用包，不开放调试端口。请只运行可信源码。主题音效默认关闭，无需录音权限。ChatGPT 自带的「音频可视化」会另行请求系统音频权限。

[MIT](LICENSE) · 20 个场景来自 [Antigravity Theme Studio](https://github.com/Bryant-Yang/antigravity-theme)，保留[原许可](LICENSE.warm-atelier)。
