<div align="center">

# Kompri

**Compress a video to a target size in one click.**

Choose Discord (20 MB), WhatsApp (16 MB), Gmail (25 MB), Telegram (50 MB) or your own size limit.

Convert video, audio and images **entirely on your computer**. No uploads, accounts or ads.

### [Download Kompri](https://github.com/Hugodlg91/Kompri/releases/latest)

[![Version](https://img.shields.io/badge/version-1.4.0-6366f1?style=flat-square)](https://github.com/Hugodlg91/Kompri/releases)
[![CI](https://github.com/Hugodlg91/Kompri/actions/workflows/ci.yml/badge.svg)](https://github.com/Hugodlg91/Kompri/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-lightgrey?style=flat-square)](https://github.com/Hugodlg91/Kompri/releases)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%20v2-24c8db?style=flat-square)](https://tauri.app)

![Kompri compresses a video with the Discord 20 MB preset and shows the result in conversion history](docs/assets/kompri-demo.gif)

</div>

---

## Installation & First Launch

Choose an installer for **Kompri v1.4.0**. See the [changelog](CHANGELOG.md) for what’s new.

- **Windows x64** — [Kompri_1.4.0_x64-setup.exe](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri_1.4.0_x64-setup.exe) (recommended) or [Kompri_1.4.0_x64_en-US.msi](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri_1.4.0_x64_en-US.msi)
- **macOS (Apple Silicon)** — [Kompri_1.4.0_aarch64.dmg](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri_1.4.0_aarch64.dmg)
- **Linux x64** — [Kompri_1.4.0_amd64.AppImage](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri_1.4.0_amd64.AppImage), [Kompri_1.4.0_amd64.deb](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri_1.4.0_amd64.deb) or [Kompri-1.4.0-1.x86_64.rpm](https://github.com/Hugodlg91/Kompri/releases/download/v1.4.0/Kompri-1.4.0-1.x86_64.rpm)

### First launch

Windows SmartScreen or macOS Gatekeeper may ask you to confirm that you want to open Kompri because they can’t verify the publisher.

- **Windows** — If SmartScreen displays “Windows protected your PC”, select **More info** → **Run anyway**.
- **macOS** — Move `Kompri.app` to `/Applications`. If Gatekeeper blocks it, right-click the app and choose **Open**, or use **System Settings → Privacy & Security → Open Anyway**. If macOS reports that the app is damaged, run `xattr -cr /Applications/Kompri.app` in Terminal.

### Upgrading from MediaForge (v1.2.1 and earlier)

MediaForge was renamed **Kompri** in v1.2.2. Your settings and conversion history are kept on every platform (the app identifier `com.mediaforge.app` did not change).

- **Windows** — Use the same installer format as your MediaForge installation. To switch between `.exe` and `.msi`, uninstall MediaForge from **Settings → Apps** first.
  - The `.exe` offers to close MediaForge, then removes its program files, shortcuts and right-click menu. If enabled, the menu returns as **Kompri** on first launch. Pin Kompri to the taskbar again if needed.
  - The `.msi` replaces the MediaForge MSI installation and installs Kompri in `Program Files\Kompri`.
- **macOS**: the new `Kompri.app` does **not** replace `MediaForge.app` (different app name). After installing Kompri, drag `/Applications/MediaForge.app` to the Trash. Your settings are shared and stay in place.
- **Linux**: the `.deb` / `.rpm` package name changed, so the MediaForge package is not removed automatically. Remove it with your package manager (for example `dpkg -l | grep -i forge` to find its name, then `sudo apt remove <name>`). AppImage users can simply delete the old `MediaForge_*.AppImage`.

---

## Features

### 🖼️ Images
- Formats: **PNG, JPG, WEBP, BMP, TIFF**
- Resize with aspect-ratio lock (custom dimensions or presets: 50%, 25%, 720p, 1080p)
- Adjustable quality for JPG (1–100); WEBP uses lossless encoding
- Transparent images are composited onto a white background when converted to JPG
- Single file or batch conversion

### 🎬 Video & 1-Click "Target Size" Compression
- Formats: **MP4, MKV, AVI, MOV, WEBM**
- Standard options: resolution, video codec, bitrate
- **Trim a single video** before converting it or compressing it to a target size. Open **Trim video** and drag the handles, enter start and end times, or use **Start here** and **End here** in the preview. The panel starts collapsed.
  - Clips must be at least 0.5 seconds long. Trimming requires a known video duration of at least 1 second. If the preview is unavailable, you can still set the times.
  - The output name includes the selected range, e.g. `game_clip_20.5s-27.75s.mp4`. Trimming is available in the single-file converter only.
- **1-Click "Target Size" Mode**:
  - Built-in presets for **Discord (20 MB)**, **WhatsApp (16 MB)**, **Gmail (25 MB)**, **Telegram (50 MB)**, plus **Custom MB** (default preset sizes are customizable in Settings)
  - **2-Pass H.264 / H.265 encoding** with a **95% container safety budget** (`1 MB = 1,000,000 B`) so output files strictly stay under platform upload limits
  - **H.264 is the default codec.** H.265 gives better quality at the same size, but some recipients won't be able to play it. Choosing H.265 shows a short, non-blocking warning.
  - **"Max quality (slower)"** (off by default): a switch in the Video converter, with a default in Settings. It uses the x264/x265 `slow` preset instead of `medium`, plus a light `hqdn3d` denoise before resizing. In our measurements the quality gain comes mainly from the `slow` preset; the light denoise was neutral on our synthetic test clips (no measurable gain or loss). The target bitrate, the size check and the -10% retry are unchanged. It takes longer to encode (about 1.4× to 2.7× in our measurements). From the CLI, add `--max-quality` (see below). Without the flag, the Settings default applies.
  - **Automatic resolution & FPS downscaling** (orientation-aware for both landscape and 9:16 portrait videos) with live pre-conversion quality/resolution estimate
  - Automatic **-10% bitrate retry** if an encode ever exceeds the target size, and instant **copy/remux** for an untrimmed source already below the target. Trimmed clips are always re-encoded.
- Single file or batch conversion with real-time progress (`Pass 1/2` & `Pass 2/2`) and cancel support

### 🎵 Audio
- Formats: **MP3, FLAC, WAV, OGG, AAC, M4A**
- Options: bitrate, sample rate, audio normalization
- Single file or batch conversion
- Real-time progress with cancel support

### 📋 Copy a converted file (Windows only)
- After converting a single image, video or audio file, click **Copy file** in the result. Press **Ctrl+V** in Explorer or an app that accepts pasted files.

### 🖱️ Windows Explorer Right-Click Context Menu & CLI
- **Native cascading context menu** on Windows (`.mp4`, `.mov`, `.mkv`, `.avi`, `.webm`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.tiff`, `.mp3`, `.wav`, `.flac`, `.ogg`, `.aac`, `.m4a`) registered under `HKCU\Software\Classes\SystemFileAssociations` (**no administrator rights required**)
- One-click actions directly from Windows Explorer:
  - *Compress for Discord (20 MB)* / *WhatsApp (16 MB)*
  - *Convert to MP4 / MP3 / JPG / PNG / WEBP*
  - *Open in Kompri…*
- **Compact 420×220 mini-window** for context-menu conversions with auto-close on completion, single-instance multi-file queue forwarding, and clean NSIS uninstall hook
- **Known Windows 11 limitation**: Because Windows 11's modern top-level context menu requires a paid EV code-signing certificate (`IExplorerCommand` + Sparse MSIX identity), Kompri's cascading menu appears under the classic context menu (**`Shift + F10`** or **"Show more options"**).

### 💻 Command-Line Interface (CLI)
Kompri can also be automated from a terminal or script:

```bash
# Compress video(s) to a platform preset (discord | whatsapp | gmail | telegram)
Kompri.exe --action compress --preset discord -- "C:\Videos\clip.mp4"

# Compress with Max quality (slow preset + light denoise); without the flag, the Settings default applies
Kompri.exe --action compress --preset discord --max-quality -- "C:\Videos\clip.mp4"

# Force it off when the Settings default is on
Kompri.exe --action compress --preset discord --max-quality=false -- "C:\Videos\clip.mp4"

# Convert media file(s) directly to a target format (mp4 | mp3 | jpg | png | webp)
Kompri.exe --action convert --to mp4 -- "C:\Videos\clip.mov"
Kompri.exe --action convert --to webp -- "C:\Images\photo.png"

# Open file(s) directly inside the Kompri converter UI
Kompri.exe --action open -- "C:\Audio\track.wav"

# Headless / synchronous execution for scripts (--wait / --headless)
Kompri.exe --action compress --preset whatsapp --wait -- "C:\Videos\clip.mp4"
```

### ✨ General
- **Native drag & drop** — drop files directly onto the converter
- **Conversion history** — browse, filter, search, and re-open past conversions
- **Light / dark theme** — Liquid Glass design system, persisted locally
- **5 languages** — French, English, Spanish, German, Portuguese (auto-detected from system)
- **100% offline** — no telemetry, no network requests, no data leaves your machine

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop framework | [Tauri v2](https://tauri.app) |
| Frontend | React 19 + TypeScript + Vite |
| Styling | Tailwind CSS v4 (Vite plugin) |
| i18n | i18next + react-i18next |
| Video & audio conversion | FFmpeg (bundled sidecar) |
| Image conversion | Rust `image` crate v0.25 |
| Settings, history & single-instance | `tauri-plugin-store`, `tauri-plugin-single-instance`, `winreg` (Windows) |
| Tests | Vitest (104 tests) + Rust `#[cfg(test)]` (96 tests) |

---

## Getting Started (Development)

### Prerequisites

- **Node.js** 24 (the version used in CI)
- **Rust** (stable toolchain) — [rustup.rs](https://rustup.rs)
- **FFmpeg & FFprobe binaries** placed in `src-tauri/binaries/`
  → See [`src-tauri/binaries/README.md`](src-tauri/binaries/README.md) for naming conventions and download instructions

### Setup

```bash
# Install frontend dependencies
npm install

# Start the dev server (hot-reload)
npm run tauri dev

# Run unit tests (Vitest + Rust)
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# Regenerate with npm run record-demo
npm run record-demo
```

Regenerate with `npm run record-demo` (requires Playwright Chromium or `CHROME_PATH` and `ffmpeg` in `PATH` — see [`scripts/record-demo/README.md`](scripts/record-demo/README.md)).

### Production Build

```bash
npm run tauri build
```

The [native installers](#installation--first-launch) are generated in `src-tauri/target/release/bundle/`. Each platform builds its own installers. The [release workflow](.github/workflows/release.yml) builds all three platforms.

---

## License

GNU General Public License v3.0 ([`GPL-3.0-only`](LICENSE)) — © 2026 VladimirWRLD
Free and open-source software: free to use, modify, and redistribute under the same GPLv3 license.

---

## Third-Party Licenses

Kompri bundles standalone **FFmpeg** and **FFprobe** binaries executed as external sidecar processes (`tauri-plugin-shell`) for video and audio processing. Because these prebuilt FFmpeg/FFprobe binaries are compiled with `--enable-gpl --enable-version3` (including `libx264` and `libx265`), they are governed by the **GNU General Public License v3.0 (GPLv3)**.

See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for platform-specific versions, build providers, and corresponding source code URLs, and [`licenses/FFmpeg-GPLv3.txt`](licenses/FFmpeg-GPLv3.txt) for the full GPLv3 license text.
