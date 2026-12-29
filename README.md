# 词间 Open · WordFlow Open

**Local-first, zero-backend, BYOK (Bring Your Own Key) vocabulary & phrase learning PWA.**  
**词间开源版 · 零后端、本地离线优先、自带 API Key 的单词与短语学习 PWA。**

- **Live App (Free Cloudflare Pages):** https://wordflow-open.pages.dev
- **License:** MIT

---

## Features / 核心特性

- **Zero Backend, Zero Account, Local-First:** All decks, study progress, and optional API keys stay strictly inside your browser (`IndexedDB` / `localStorage` or session-only `sessionStorage`). Compatible with JSON backups exported from WordFlow (`词间-词库与进度.json`).
- **Installable PWA (Safari & Chrome):** Works offline on iOS Safari (*Share → Add to Home Screen*), Android Chrome (*Install App*), and Desktop browsers.
- **Try Immediately Without Any API Key:** Ships with a built-in demo deck, full manual/CSV/TSV deck editor, local browser speech pronunciation, and optional zero-key English dictionary lookup (`dictionaryapi.dev`).
- **Bring Your Own AI Key (BYOK):** Built-in presets for **OpenAI, DeepSeek, Google Gemini, OpenRouter, Groq, SiliconFlow, Local Ollama**, and any HTTPS OpenAI-compatible `/v1` endpoint. Direct browser-to-provider requests with **no auto-retries** on billable calls.
- **Calm Editorial UI + Adaptive Dark Mode:** Warm sage-green light & dark themes following system preference with a 3-state theme override in Settings.
- **Keyboard & Gamepad Support:** Study with `←` / `→` / `Space`, standard USB/Bluetooth controllers (`L2` unknown, `R2` known + haptic rumble, `A/×` speak), and PS5 DualSense WebHID.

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
