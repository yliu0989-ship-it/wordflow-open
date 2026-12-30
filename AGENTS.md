# Repository Agent Rules

## Targeted Platform Changes Only (Strict)
- When fixing a bug or making a change for a specific platform (Android APK, Windows EXE, macOS DMG, Linux deb/rpm/AppImage, or Web PWA), **only modify and rebuild that specific platform**.
- Do **not** touch, bump versions for, or rebuild unaffected platforms unless the user explicitly asks for a full multi-platform release.
- If a fix requires changing shared code, isolate it cleanly and only rebuild/publish the requested platform's artifact unless the user explicitly approves rebuilding other platforms.

## Project Boundaries
- Never modify or push to the original private `yliu0989-ship-it/wordflow` repository or its original Cloudflare Worker.
- Do not upload release binaries to Google Drive.
- Keep hosting and distribution strictly zero-cost ($0).
