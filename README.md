# 词间 Open · WordFlow Open

**Local-first, zero-backend, BYOK (Bring Your Own Key) vocabulary & phrase learning PWA.**  
**词间开源版 · 零后端、本地离线优先、自带 API Key 的单词与短语学习 PWA。**

- **Live App (Global / Cloudflare Pages):** https://wordflow-open.pages.dev
- **Live App (Mirror / Tencent EdgeOne Pages — may be accessible from Mainland China / 大陆可能可以连接):** https://wordflow-open.edgeone.dev
- **Offline Downloads (Windows EXE, macOS DMG, Linux deb/rpm/AppImage, Android APK & Single-File HTML / 离线 Windows、macOS、三系 Linux、安卓与单文件 HTML 下载):** https://github.com/yliu0989-ship-it/wordflow-open/releases/latest ([First-launch guide / 首次打开说明](#offline-app-first-launch-guide--离线安装包首次打开说明))
- **License:** MIT

---

## Features / 核心特性

- **Freely Editable Cards — Far Beyond Ordinary Vocab Apps:** Both the English front and Chinese/meaning back of every card can be edited completely freely.  
  **卡片中英文完全自由编辑，可自定义程度远超普通背词软件：** 每张卡片的正面英文与背面释义都可以随心改写。

  ![Freely editable card example](docs/custom-card-edit.png)
- **Zero Backend, Zero Account, Local-First:** All decks, study progress, and optional API keys stay strictly inside your browser (`IndexedDB` / `localStorage` or session-only `sessionStorage`). Compatible with JSON backups exported from WordFlow (`词间-词库与进度.json`).  
  **零后端、免登录、本地优先：** 所有词组、学习进度与可选的 API Key 仅保存在当前浏览器本地（`IndexedDB` / `localStorage`，或仅本次会话有效的 `sessionStorage`），并兼容原版词间导出的 JSON 备份（`词间-词库与进度.json`）。
- **Installable PWA (Safari & Chrome):** Works offline on iOS Safari (*Share → Add to Home Screen*), Android Chrome (*Install App*), and Desktop browsers.  
  **可安装 PWA（支持 Safari 与 Chrome）：** 支持 iOS Safari（*分享 → 添加到主屏幕*）、Android Chrome（*安装应用*）及桌面浏览器安装，断网也可离线背词。
- **Recommended: Generate & Import TXT / CSV Decks with Any AI Chat (Zero API Cost):** Click **Import TXT / CSV** to load decks generated directly by free AI chat apps like **ChatGPT, Gemini, Doubao, or DeepSeek** — with both English phrases and Chinese meanings included in the right format. This saves API costs completely and is our recommended workflow, since conversational AI produces far more flexible, personalized definitions than rigid API outputs.  
  **推荐玩法：直接让糖包 / 大肥鱼 / ChatGPT / Gemini 等 AI 生成词书导入（省掉 API 钱）：** 点击右上角 **导入 TXT / CSV**，可以直接导入让各类 AI 对话工具按格式生成好的词书，中文释义也能一并生成——既能直接省下 API 费用，也是最推荐的使用方式，因为直接调 API 生成的释义往往比较死板，而用对话式 AI 可以按你的语境和偏好灵活定制。

  ![Import TXT or CSV deck button highlighted](docs/import-txt-csv.png)
- **Opt-In Auto-Pronounce for Shadowing (Off by Default):** Check **Auto-Pronounce** in the top-right corner during study to automatically hear each card and read along aloud. It is intentionally off by default so your device never unexpectedly speaks out loud in quiet or public places.  
  **可选自动发音跟读（默认关闭防社死）：** 背词时可以勾选右上角的 **自动发音**，翻到新卡片自动朗读、方便直接跟读记忆；默认不自动开启，防止在图书馆、办公室或公共场合突然外放社死。

  ![Auto-pronounce checkbox highlighted](docs/auto-pronounce.png)
- **Try Immediately Without Any API Key:** Ships with a built-in demo deck, full manual/CSV/TSV deck editor, local browser speech pronunciation, and optional zero-key English dictionary lookup (`dictionaryapi.dev`).  
  **无需 API Key 即可上手：** 内置体验词组、完整的手动/CSV/TSV 词表编辑、本机浏览器英语朗读，以及可选的免 Key 免费英英词典查词（`dictionaryapi.dev`）。
- **Bring Your Own AI Key (BYOK):** Built-in presets for **OpenAI, DeepSeek, Google Gemini, OpenRouter, Groq, SiliconFlow, Local Ollama**, and any HTTPS OpenAI-compatible `/v1` endpoint. Direct browser-to-provider requests with **no auto-retries** on billable calls.  
  **自带 AI API Key（BYOK）：** 内置 **OpenAI、DeepSeek、Google Gemini、OpenRouter、Groq、硅基流动、本机 Ollama** 预设，也支持任意 HTTPS OpenAI 兼容 `/v1` 接口；浏览器直连服务商，计费请求**绝不自动重试**。
- **Calm Editorial UI + Adaptive Dark Mode:** Warm sage-green light & dark themes following system preference with a 3-state theme override in Settings.  
  **柔和纸感界面 + 自适应深色模式：** 豆沙绿浅色与深色双主题，默认跟随系统，并可在设置中自由切换「跟随系统 / 浅色 / 深色」。
- **Keyboard & Gamepad Support:** Study with `←` / `→` / `Space`, standard USB/Bluetooth controllers (`L2` unknown, `R2` known + haptic rumble, `A/×` speak), and PS5 DualSense WebHID.  
  **支持键盘与游戏手柄背词：** 支持电脑快捷键 `←` / `→` / `空格`，以及标准 USB/蓝牙手柄（`L2` 不认识、`R2` 认识并震动、`A/×` 发音）和 PS5 DualSense WebHID 直连震动。

---

## Offline App First-Launch Guide / 离线安装包首次打开说明

Because this is a free, open-source app without paid Apple / Microsoft code-signing certificates, macOS and Windows may show a security prompt the **first time** you open the desktop app. You only need to allow it once:  
因免费开源版未购置付费的 Apple / Microsoft 代码签名证书，**首次打开**桌面版时系统可能会弹出安全拦截提示，按下方步骤放行一次即可永久正常使用：

### macOS (`.dmg` — Apple Silicon M1–M4 & Intel)

Open the `.dmg` and drag **WordFlow Open** into **Applications**. If macOS shows **“WordFlow Open” Not Opened** (do **not** click *Move to Bin*):  
打开 `.dmg` 将 **WordFlow Open** 拖入「应用程序」。如果弹出 **“WordFlow Open” Not Opened / 无法验证开发者**（**千万不要点 Move to Bin / 移到废纸篓**）：

1. **Option 1 — System Settings / 方法一（系统设置，推荐）：**  
   Click **Done** → open **System Settings → Privacy & Security** → scroll down to **Security** → click **Open Anyway** and confirm with your password / Touch ID.  
   点 **Done / 完成** → 打开 **系统设置 → 隐私与安全性** → 滑到最下方点击 **Open Anyway / 仍要打开**，输入密码或 Touch ID 确认即可。
2. **Option 2 — Terminal (1 command) / 方法二（终端一行命令，若未看到按钮或提示“已损坏”）：**  
   Open **Terminal** and run: / 打开「终端」粘贴执行：
   ```bash
   xattr -cr "/Applications/WordFlow Open.app"
   ```
   Then double-click **WordFlow Open** in Applications. / 之后即可正常双击打开。

### Windows (`.exe` — Portable & Setup)

If Windows Defender SmartScreen prompts **Windows protected your PC**, click **More info → Run anyway**.  
如遇 Windows SmartScreen 蓝屏提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行** 即可。

- **No sound after plugging in a PS5 DualSense controller via USB / USB 连接 PS5 手柄后发不了声：**  
  Windows automatically switches the default audio output to the controller's built-in USB audio device (`Wireless Controller` / `DualSense Wireless Controller`), which routes stereo sound to the controller's 3.5mm jack.  
  Windows 会自动把默认音频输出切换到手柄自带的 USB 声卡（`Wireless Controller` / `DualSense Wireless Controller`），导致声音被路由到手柄的 3.5mm 耳机孔而静音。
  1. **Quick fix / 临时解决：** Click the **speaker icon** on the Windows taskbar → switch the output device back to your PC speakers or headphones, then restart the WordFlow `.exe` if it is still silent.  
     点击任务栏右下角 **小喇叭图标** → 将输出设备切回电脑扬声器或耳机；若仍无声，重启一次 WordFlow `.exe`。
  2. **Permanent fix / 一劳永逸（推荐）：** Press `Win + R`, run `mmsys.cpl` → under the **Playback** tab, right-click `Wireless Controller` / `DualSense Wireless Controller` → click **Disable** (optionally disable it under **Recording** too).  
     按 `Win + R` 运行 `mmsys.cpl` → 在 **播放（Playback）** 标签页右键 `Wireless Controller` / `DualSense Wireless Controller` → 点击 **禁用（Disable）**（不需要手柄麦克风时也可在「录制」里一并禁用）。

### Linux (`.deb` / `.rpm` / `.AppImage` — x86_64 & ARM64 / 三系双架构免源码安装)

- **Debian / Ubuntu / Mint / Pop!_OS / Raspberry Pi OS (`.deb`):**
  - x86_64: `sudo apt install ./wordflow-open-linux-amd64.deb`
  - ARM64: `sudo apt install ./wordflow-open-linux-arm64.deb`
- **Fedora / RHEL / Rocky / openSUSE (`.rpm`):**
  - x86_64: `sudo dnf install ./wordflow-open-linux-x86_64.rpm` (or `sudo zypper install` on openSUSE)
  - ARM64: `sudo dnf install ./wordflow-open-linux-aarch64.rpm` (or `sudo zypper install` on openSUSE)
- **Arch / Manjaro / All Distros (`.AppImage`):**
  - x86_64: `chmod +x wordflow-open-linux-x86_64.AppImage && ./wordflow-open-linux-x86_64.AppImage`
  - ARM64: `chmod +x wordflow-open-linux-aarch64.AppImage && ./wordflow-open-linux-aarch64.AppImage`

---

## Local Development / 本地开发

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

---

## Self-Hosting for Free / 免费自托管

- **Cloudflare Pages (`*.pages.dev`):** Build command `npm run build`, output directory `dist`. `public/_headers` is automatically applied by Cloudflare Pages.
- **GitHub Pages (`*.github.io/<repo>/`):** Build with `BASE_PATH=/<repo>/ npm run build` and publish `dist/`.
