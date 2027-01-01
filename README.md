# VortixTV — Native Samsung Tizen 4.0+ Smart TV IPTV Player (Stalker / Xtream / M3U8 / MPEG-DASH / DRM)

![Version](https://img.shields.io/badge/Version-2.3.6-00e676?style=for-the-badge)
![Tizen OS](https://img.shields.io/badge/Tizen_OS-4.0%2B_(2018--2026)-0072ff?style=for-the-badge&logo=samsung)
[![Android App](https://img.shields.io/badge/Android_App-VortixTV_for_Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/Rusty24h/VortixTV-Android)
[![Windows App](https://img.shields.io/badge/Windows_App-VortixTV_for_Windows-0078D6?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0wIDBoMTEuNHYxMS40SDB6bTEyLjYgMEgyNHYxMS40SDEyLjZ6TTAgMTIuNmgxMS40VjI0SDB6bTEyLjYgMEgyNFYyNEgxMi42eiIvPjwvc3ZnPg%3D%3D)](https://github.com/Rusty24h/VortixTV-Windows)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20This%20Project-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white)](https://ko-fi.com/rusty24h)
![Protocols](https://img.shields.io/badge/Protocols-Stalker_MAG_%7C_Xtream_%7C_M3U8_%7C_MPEG--DASH_%7C_DRM-a855f7?style=for-the-badge)

**VortixTV** is a high-performance, native Samsung Smart TV IPTV application engineered for **Tizen OS 4.0+ (2018–2026 TV models)**. It pairs Samsung's hardware-accelerated `webapis.avplay` multimedia pipeline and an integrated **Shaka Player v5.3.5 EME engine** (for MPEG-DASH & DRM) with a bundled **Tizen Background Node.js Local Proxy (`127.0.0.1:3001`)** to bypass CORS restrictions, deliver high-throughput 4K streaming, emulate MAG Set-Top Box hardware headers (`MAG250` / `MAG254` / `MAG322`), support QR/PIN setup from your phone or PC, and provide a full-screen cinema VOD & Live TV experience across **Stalker Middleware Portals**, **Xtream Codes API**, and **M3U / M3U8 / MPEG-DASH / DRM Playlists**.

> 🌐 **Also available on Android & Windows!**
> - 📱 **[VortixTV for Android](https://github.com/Rusty24h/VortixTV-Android)** — native **Android TV, Google TV, Fire TV, Tablet & Phone** player powered by **Media3 / ExoPlayer + FFmpeg audio**, with Widevine / PlayReady / ClearKey DRM, 4-pane Multi-View, Catch-Up & DVR, **Black OLED / Liquid Glass** themes, **43 languages**, and full **`VTX1:` QR Sync** with your Samsung TV.
> - 💻 **[VortixTV for Windows](https://github.com/Rusty24h/VortixTV-Windows)** — standalone **Windows 10/11 (x64)** desktop player with **Liquid Glass UI**, **GPU Ambient Cinema Glow**, built-in **Dolby AC-3 / E-AC-3 audio**, pre-bundled **MPV**, and full **`VTX1:` Sync** compatibility.

---

## 📑 Table of Contents

- [📸 Screenshots](#-screenshots)
- [✨ Key Features](#-key-features)
  - [1. Multi-Protocol IPTV, Multi-Profile & Phone/PC QR Setup](#1-multi-protocol-iptv-multi-profile--phonepc-qr-setup)
  - [2. Dual Playback Engine: Hardware Tizen AVPlay + MPEG-DASH & DRM](#2-dual-playback-engine-hardware-tizen-avplay--mpeg-dash--drm)
  - [3. 2D Timeline EPG Grid, Global Search, Catch-Up TV & DVR Manager](#3-2d-timeline-epg-grid-global-search-catch-up-tv--dvr-manager)
  - [4. Automatic Self-Updates, Customization & Tizen 4.0+ Optimization](#4-automatic-self-updates-customization--tizen-40-optimization)
- [🎮 Samsung TV Remote Control Map](#-samsung-tv-remote-control-map)
- [🛠️ How to Install on Your Samsung Smart TV (Tizen 4.0+ / 2018–2026)](#️-how-to-install-on-your-samsung-smart-tv-tizen-40--20182026)
  - [Prerequisites: Enable Developer Mode on Your Samsung TV](#prerequisites-enable-developer-mode-on-your-samsung-tv)
- [Step-by-Step Installation on Samsung Tizen TV](#step-by-step-installation-on-samsung-tizen-tv)
  - [Method 1: One-Click Install via Apps2Samsung (Recommended)](#method-1-one-click-install-via-apps2samsung-recommended)
  - [Method 2: Manual Build & Install via Tizen Studio](#method-2-manual-build--install-via-tizen-studio)
    - [Phase 1: Enable Developer Mode on your Samsung TV](#phase-1-enable-developer-mode-on-your-samsung-tv)
    - [Phase 2: Install Tizen Studio & TV Extension](#phase-2-install-tizen-studio--tv-extension)
    - [Phase 3: Generate Samsung Certificates (Author & Distributor)](#phase-3-generate-samsung-certificates-author--distributor)
    - [Phase 4: Connect Tizen Studio to your Samsung TV](#phase-4-connect-tizen-studio-to-your-samsung-tv)
    - [Phase 5: Build and Deploy the `.wgt` Package](#phase-5-build-and-deploy-the-wgt-package)
- [📂 Tizen `.wgt` Project Structure (`/public/tizen/`)](#-tizen-wgt-project-structure-publictizen)
- [📱 VortixTV for Android (TV, Tablet, Phone)](#-vortixtv-for-android-tv-tablet-phone)
- [💻 VortixTV for Windows (Desktop App)](#-vortixtv-for-windows-desktop-app)
- [License](#license)
- [Disclaimer](#disclaimer)

---

## 📸 Screenshots

### Unified Home Hub (Liquid Glass UI & Live Sports Spotlight)
![VortixTV Home Hub — Liquid Glass UI & Live Sports Spotlight](.github/screenshots/home-hub-liquid-glass.png)

| Live TV 4-Column Guide & EPG Preview | 2D Multi-Channel EPG Timeline Grid |
| :---: | :---: |
| ![VortixTV Live TV 4-Column Guide](.github/screenshots/live-tv-guide.png) | ![VortixTV 2D Timeline EPG Grid](.github/screenshots/epg-2d-grid.png) |

| Cinema Poster Grid (Movies & VOD) | Settings — Liquid Glass & Appearance |
| :---: | :---: |
| ![VortixTV Cinema Poster Grid](.github/screenshots/movies-cinema-grid.png) | ![VortixTV Settings — Appearance](.github/screenshots/settings-appearance.png) |

### OLED Ambient Screensaver (Radio Mode) & Phone LAN Remote Pad (`/setup`)

<table>
  <tr>
    <th align="center" width="66%">OLED Ambient Screensaver &amp; Radio Mode</th>
    <th align="center" width="34%">Phone Remote Control Pad (<code>/setup</code>)</th>
  </tr>
  <tr>
    <td align="center" valign="middle">
      <img src=".github/screenshots/oled-ambient-radio.png" alt="VortixTV OLED Ambient Screensaver & Radio Mode" width="100%" />
    </td>
    <td align="center" valign="middle">
      <img src=".github/screenshots/phone-companion-remote.png" alt="VortixTV Phone LAN Companion & Remote Control Pad" width="290" />
    </td>
  </tr>
</table>

---

## ✨ Key Features

### 1. Multi-Protocol IPTV, Multi-Profile & Phone/PC QR Setup
- **Stalker Middleware (MAG Portal) Support**:
  - Complete handshake, profile authentication, ordered catalog loading, and stream link creation with automatic token refresh, one-shot **HLS ↔ TS failover**, query-parameter HLS routing (`?extension=m3u8`), and hardware MAG Set-Top Box header emulation (`MAG250`, `MAG254`, `MAG322`).
- **Xtream Codes API & Mega-Portal (250k+) Support**:
  - Native support for Live TV, Movies (VOD), Series (Seasons & Episodes), Short EPG, and Full Archive EPG with streaming `/xtream` loading (no 64 MB truncation), 260k VOD/Series caching, automatic Base64 programme decoding, account expiration & connection badges, **SmartersPro-style Live Stream Format Switcher (TS / HLS)** with automatic bidirectional failover, and **Quick Clean** bulk category prefix filtering for mega-portals.
- **Advanced M3U / M3U8 / MPEG-DASH Playlist Engine**:
  - Supports remote URLs and local `.m3u` / `.m3u8` uploads with streaming parsing of `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `#EXTGRP`, catch-up tags, multi-link backup failover, custom HTTP headers (`Referer`, 4-step `User-Agent` fallback presets, pipe headers, auth-query propagation), incomplete-transfer protection, and configurable **Auto-Update Playlist** schedules (`Every Startup`, `6h`, `12h`, `24h`, or `Manual`).
- **Phone / PC Wi-Fi Remote Setup, Remote Control Pad (`/setup`) & Portable Sync Codes**:
  - Scan the on-screen QR code (or open the local TV URL with your 4-digit pairing PIN) from any phone or computer on the same Wi-Fi to push Portal credentials, M3U playlists, external `.SRT`/`.VTT` subtitles, **Trakt.tv / TMDB** integration keys, **Portable `VTX1` Sync Codes**, or full profile backups directly to your TV—plus control your TV live from the **Phone Remote Control Pad** tab (tactile D-Pad, Home/Guide/Ambient/Volume/Channel keys, Instant Phone Keyboard Search, live Now Playing sync, and One-Tap Channel Switcher).
- **"Who's Watching?" Profile Switcher & Context-Aware Blue Button**:
  - Manage unlimited portal profiles with instant switching and configurable startup modes (`Resume Last TV`, `Open Main Guide`, `Open ★ Favorites`, or `Profile Picker`).
  - Pressing **Blue** on **Main Menu (Col 0)** or **Categories (Col 1)** opens the Profile Switcher; on **Channels / Items (Col 2)** opens the **Column Filter**; and in fullscreen video opens **Audio & Subtitles**.

### 2. Dual Playback Engine: Hardware Tizen AVPlay + MPEG-DASH & DRM
- **Native 4K/8K UHD & 60fps Hardware Decoding (`webapis.avplay`)**:
  - Unlocks `SET_MODE_4K`, `VIDEOCODEC_H265` (`3840×2160 @ 60fps`), **Audio Pass-Through**, and **4K UHD ABR** controls with selectable Live TV (`Fast Zap 1s`, `Balanced 2s`, `Stable 4s`) and **Configurable VOD Buffer** profiles, **512 KB high-throughput proxy piping (`TCP_NODELAY`)**, a 4-stream sustained **Speed Diagnostics (`/speed-diag`)** benchmark, and automatic local proxy fallback for custom headers and byte-range seeking (`206 Partial Content`).
- **MPEG-DASH & Multi-DRM Support (Shaka Player v5.3.5 + EME)**:
  - Full support for **Widevine**, **PlayReady**, and **ClearKey** protected streams—including in-band PSSH, `#KODIPROP` directives (`license_type`, `license_key`, `drm_legacy`, `stream_headers`, `server_certificate`), ClearKey URL pre-fetch with miss caching, inline hex/JSON/base64 ClearKey wrappers, dummy HLS key detection, `KODIPROP`/`EXTHTTP` cookie propagation, Widevine AVPlay fallback, and encrypted HLS (`#EXT-X-KEY`).
- **Full-Screen Cinema VOD Details, Trailers & Binge-Watching Controls**:
  - Dedicated **Full-Screen Cinema VOD Details Modal** featuring blurred backdrop artwork, clickable **Genres / Director / Cast** discovery chips, **Inline Series Seasons & Episodes** with instant 1-click episode playback, and a horizontally scrollable **More Like This** shelf (6 large posters visible at once, scroll right across up to 18 titles).
  - **Official YouTube Trailer Modal** with Tizen hardware punch-through transparency, anti-fullscreen box containment, automatic backup trailer search recovery, and one-press **GREEN** deep-linking into the native Samsung YouTube TV / Cobalt app.
  - **Professional VOD Seeking & Playback Tools**: Adaptive seek acceleration, `0–9` percentage jumps, async `READY`-state 4K VOD resume, **Resume Prompt**, **Custom Skip Intro**, **In-Player Episodes Drawer**, **Up-Next Episode Countdown**, **Season Progress Badges**, **VOD Playback Speed (`0.5x` – `2.0x`)**, **Multi-View** with max-connection guards, **Smart Multi-Encoding Subtitles** (`UTF-8`, `UTF-16LE`, `Windows-1256` Arabic, `Latin-1`), customizable subtitle box/position/color/size, and **Subtitle Timing Offset (`-5.0s` to `+5.0s`)**.
- **Guide Mini-Picture (Mini-PiP), Seamless Resume, Instant Channel Surfing & Telemetry HUD**:
  - Live TV **Guide Mini-Picture** with unzoomed AVPlay scaling, 4K TS preservation, 720p ABR cap while minimized, and **seamless resume** when returning to or from fullscreen without restarting/rewinding the stream.
  - **Unified Home Hub & Live Sports & Events Spotlight**: Automatically surfaces live and upcoming sports matches with sport badges, channel logos, countdowns, and progress bars alongside Continue Watching, Favorites, and Quick Jump.
  - **Instant Channel-Surfing Debounce** (rapidly browse channels without stalling the tuner), real-time **Stream Telemetry & Health HUD** (resolution, FPS, HDR/Dolby Vision, audio codec, bitrate, and health badge), fullscreen **Mini-Zap Drawer (`OK`)**, configurable OSD timeout (`3s`–`10s`), and a clean Exit Confirmation modal with proper stream/proxy teardown.

### 3. 2D Timeline EPG Grid, Global Search, Catch-Up TV & DVR Manager
- **Interactive 2D Multi-Channel EPG Grid & External XMLTV Merger**:
  - Horizontal time-slot EPG matrix with live programme progress bars, adjustable **EPG Time-Shift (`-4h` to `+4h`)**, **Watchlist Auto-Tune** programme reminders, **trigram-indexed fuzzy EPG matching**, and streaming background merging of external `.xml`, `.xml.gz`, and Brotli-compressed XMLTV feeds with byte-bounded proxy LRU caching.
- **Scoped Global Search, Quick Clean & Live Column Filter**:
  - Fast search across **All**, **EPG Programs**, **Live TV**, **Movies**, and **Series** (covering mega-catalogs with 600+ categories) with improved result ranking, category-local search, recent search history, live multi-word column filtering, and **Quick Clean** bulk category prefix management.
- **Catch-Up / Archive TV, Time-Shift & Live DVR Recording (`.ts`)**:
  - Play past archive programmes, use **Live Restart / HLS Time-Shift**, schedule or record live `.ts` / HLS / DASH streams to persistent TV storage, manage clips in the **DVR Recordings Manager**, export recordings directly to **USB**, or download them to your phone/PC over Wi-Fi via `/setup`.

### 4. Automatic Self-Updates, Customization & Tizen 4.0+ Optimization
- **Built-In GitHub Releases Self-Updater**:
  - Quietly checks `Rusty24h/VortixTV` Latest Releases in the background (or on-demand via **⬇ Check Updates** in Settings), verifies archive checksums and SHA-256 integrity over local loopback storage, automatically rolls back to the bundled version if an update fails to boot, and alerts you when a release requires a native `.wgt` reinstall via Apps2Samsung.
- **Liquid Glass UI, 7 Accent Themes, 43 Languages, OLED Ambient & Radio Mode**:
  - Choose between **Classic Dark** and **Liquid Glass (Translucent)** UI surfaces across 7 accent themes (`Classic Blue`, `Royal Purple`, `Cyber Cyan`, `Emerald Green`, `Crimson Red`, `Gold Amber`, `Rose Quartz`), full **43-language localization** (including native **RTL** layouts), optional **Reduced Effects** mode, **Trakt.tv** & **TMDB** integrations, 4-digit **Parental PIN** locking, Hide/Pin/Quick Clean categories, **Sleep Timer (`15m`–`120m`)**, **OLED Ambient Screensaver & Radio Mode** (configurable idle timeout, 8-anchor burn-in-safe pixel drift, live now-playing logo/clock, animated Radio EQ visualizer, and wake-on-any-key), and full Export/Import configuration backups.
- **Tizen 4.0–9.0 Stability & Modular Strict-ES5 Architecture**:
  - Engineered from 11 strictly validated ES5 source modules for smooth, freeze-free operation even on 2018–2020 Samsung TVs (Chromium 56), with bounded MSE memory buffers, fail-fast faulty channel handling, deferred poster/logo loading, and high-throughput streaming M3U/XMLTV/Xtream parsers.

---

## 🎮 Samsung TV Remote Control Map

| Remote Button | KeyCode | Primary Action (Browse Mode) | Fullscreen Video Action |
| :--- | :---: | :--- | :--- |
| **D-Pad ▲ / ▼ / ◀ / ▶** | `38 / 40 / 37 / 39` | Navigate 4-Column Layout / Poster Grid / Full-Screen VOD Details / 2D EPG (▲ from top Category = **Quick Clean**) | **◀ / ▶**: Adaptive VOD Seek • **▲ / ▼**: Instant Debounced Channel Zap |
| **OK / Enter** | `13` | **Live TV**: Play / Select • **Movies & Series**: Open **Full-Screen Cinema VOD Details** • **Grid**: Load Details / Open | Open **Mini-Zap Channel Drawer**, OSD Controls & Info Banner |
| **Return / Back** | `10009` | Exit Fullscreen → Close Modal → Return to Categories → Exit Prompt | Exit Fullscreen back to 4-Column Browse Overlay (or Cancel Surf) |
| **CH ▲ / CH ▼** | `427 / 428` | Page Up / Page Down (`±10` rows) in Lists & Categories | Instant Next / Previous Channel Zap |
| **0 – 9 Number Keys** | `48 – 57` | Direct Numeric Channel Jump (`1.5s` OSD auto-commit) | **Live TV**: Numeric Channel Jump • **VOD**: Jump to `0%–90%` Timeline |
| **🔴 Red Button** | `403` | **Categories**: Hide/Pin Category • **Items**: Toggle ★ Favorite | Start / Stop **Live DVR Stream Recording (`.ts`)** |
| **🟢 Green Button** | `404` | Cycle **Display Aspect Ratio** (`Original Fit` / `16:9` / `Zoom`) | Cycle **Display Aspect Ratio** (or Launch Native YouTube TV App in Trailer Modal) |
| **🟡 Yellow Button** | `405` | **Profile Picker**: Edit Profile • **VOD Details**: Favorite • **Browse**: Open **2D EPG Grid** / Cycle **Sort** | Recall **Last Watched Channel** |
| **🔵 Blue Button** | `406` | **Col 0/1**: Open **"Who's Watching?"** Switcher • **Col 2**: Filter | Open **Audio & Subtitle Track Selector + Sync Offset** |
| **Play / Pause / Stop** | `415 / 19 / 413` | Play / Pause / Stop Active Stream | Play / Pause / Stop Active Stream |
| **Rewind / Fast-Forward**| `412 / 417` | Seek `-30s / +30s` on Active VOD Stream | Adaptive Seek on Active VOD / Catch-Up / Time-Shift Stream |
| **Info** | `457` | Toggle **Live Stream Telemetry & Health HUD** | Toggle **Info OSD, Quality Badges & Live Bitrate Telemetry** |

---

## 🛠️ How to Install on Your Samsung Smart TV (Tizen 4.0+ / 2018–2026)

### Prerequisites: Enable Developer Mode on Your Samsung TV
1. Turn on your Samsung Smart TV and connect it to the **same local network (Wi-Fi or Ethernet)** as your computer.
2. Open the native **Apps** panel on your TV.
3. On your remote control, press **`1` → `2` → `3` → `4` → `5`** in sequence inside the Apps screen.
4. In the **Developer Mode** dialog:
   - Toggle **Developer Mode** to **ON**.
   - Enter the **IPv4 address of your PC**.
5. Hold the **Power button** on your remote for **5 seconds** until the TV reboots.

---

## Step-by-Step Installation on Samsung Tizen TV


### Method 1: One-Click Install via Apps2Samsung (Recommended)

**VortixTV** is officially available in the **[Apps2Samsung Community Packages](https://github.com/Apps2Samsung/tizen-community-packages)** catalog `iptv` category, allowing you to install the app without downloading or configuring Tizen Studio.

1. **Enable Developer Mode on your Samsung TV**:
   - Turn on your Samsung TV, open the **Apps** screen, and press **`1` `2` `3` `4` `5`** on your remote control.
   - Toggle **Developer Mode** to **ON**, enter your computer's local IP address (e.g., `192.168.1.100`), and click **OK**.
   - Hold down the **Power** button on your remote for **3–5 seconds** until the Samsung logo appears to restart the TV.
2. **Download & Open Apps2Samsung**:
   - Download **[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung)** for Windows, macOS, or Linux.
3. **Connect to Your TV & Sign In**:
   - Enter your Samsung TV's local IP address in **Apps2Samsung** to connect.
   - Sign in with your free **Samsung Account** when prompted so Apps2Samsung can generate your TV's **Partner** certificate automatically.
4. **Install VortixTV**:
   - Browse the **Community Packages** list (under the **IPTV** category) and select **VortixTV** (`Rusty24h/VortixTV`).
   - Click **Install** — Apps2Samsung will automatically download `VortixTV.wgt`, sign it for your TV's DUID with a Partner certificate, and install it on your TV!

---

### Method 2: Manual Build & Install via Tizen Studio

#### Phase 1: Enable Developer Mode on your Samsung TV

1. Turn on your Samsung TV and press the **Home** button on your remote.
2. Navigate to **Apps** on the Smart Hub menu.
3. Inside the **Apps** screen, enter the numeric sequence **`1` `2` `3` `4` `5`** using your physical remote keypad (or on-screen numeric keypad).
4. A **Developer Mode Configuration** popup will appear:
   - Toggle **Developer Mode** to **ON**.
   - In the **Host PC IP** field, enter your computer's local IP address (e.g., `192.168.1.100`).
   - Click **OK**.
5. **Restart your TV**: Hold down the **Power** button on your remote control for **3–5 seconds** until the Samsung logo appears on screen (or unplug the TV power cord for 10 seconds).

---

#### Phase 2: Install Tizen Studio & TV Extension

1. Download and install **Tizen Studio** (with IDE or CLI) from the official Samsung Developer portal.
2. Launch **Tizen Package Manager**:
   - Under the **Main SDK** tab, install **Tizen SDK Tools**.
   - Under the **Extension SDK** tab, install:
     - **TV Extensions** (matching or higher than your TV's Tizen version, e.g., 7.0 or 6.5).
     - **Samsung Certificate Extension**.

---

#### Phase 3: Generate Samsung Certificates (Author & Distributor)

Samsung Smart TVs reject unsigned `.wgt` packages. You must generate a free Samsung certificate tied to your TV's Unique Device ID (DUID):

1. Open **Tizen Studio**.
2. Go to **Tools** > **Certificate Manager**.
3. Click the **+** (New) button:
   - Select **Samsung** (do not select Tizen).
   - Choose **TV**.
   - Create a new **Author Certificate** (enter your name and a password).
   - Sign in with your free **Samsung Account**.
4. In the next step, create a **Distributor Certificate**:
   - Set the privilege level to **Partner** (required for `<tizen:service>`, `avplay`, `productinfo`, and `appcommon`).
   - Under **Individual DUIDs**, connect your TV or manually add your TV's DUID (found in TV Menu > Support > About This TV).
5. Click **Finish**. Ensure the new certificate profile is checked as **Active**.

---

#### Phase 4: Connect Tizen Studio to your Samsung TV

1. In Tizen Studio, go to **Tools** > **Device Manager**.
2. Click the **Remote Device Manager** icon (top right).
3. Click **Scan** (or click **+** to add your TV manually):
   - **Name**: `SamsungTV`
   - **IP Address**: Enter your TV's local IP (e.g., `192.168.1.150`).
   - **Port**: `26101` (default).
4. Toggle the connection switch to **ON**.
5. Once connected, right-click your TV in Device Manager and select **"Permit to install applications"** (this uploads your distributor certificate to the TV).

---

#### Phase 5: Build and Deploy the `.wgt` Package

##### Method A: Using Tizen Studio GUI (Recommended)
1. Open Tizen Studio.
2. Select **File** > **Import** > **Tizen** > **Tizen Project**.
3. Choose **Archive file** or **Directory** pointing to the repository folder containing `config.xml`.
4. Right-click the imported project in Project Explorer.
5. Select **Run As** > **Tizen Web Application**.
6. Tizen Studio will automatically package the app, sign it with your certificate, transfer it to your TV, and launch it!

##### Method B: Using Tizen CLI
Open your terminal inside the project directory:

```bash
# 1. Package into a .wgt file with your active certificate profile
tizen package -t wgt -s <YourCertificateProfileName> -- .

# 2. Check connected devices
sdb devices

# 3. Install on the TV
tizen install -s <TV_DEVICE_ID> -n VortixTV.wgt

```

---

## 📂 Tizen `.wgt` Project Structure (`/public/tizen/`)

```text
public/tizen/
├── config.xml
├── index.html
├── i18n.js
├── icon.png
├── README.md
├── css/
│   └── style.css
├── lib/
│   └── shaka-player.compiled.js
├── service/
│   └── proxy.js
└── src/
    ├── modules.json
    ├── 01-core-state.js
    ├── 02-parsers-m3u-xmltv.js
    ├── 03-protocol-clients.js
    ├── 04-favorites-dvr-osd.js
    ├── 05-player-engines.js
    ├── 06-tracks-and-epg.js
    ├── 07-browse-and-preview.js
    ├── 08-settings-profiles-search.js
    ├── 09-input-and-lifecycle.js
    ├── 10-multiview-dvr.js
    └── 11-integrations-sync-init.js
```
---

## 📱 VortixTV for Android (TV, Tablet, Phone)

Want VortixTV on **Android TV, Google TV, Fire TV, tablets, or phones**? **[VortixTV for Android](https://github.com/Rusty24h/VortixTV-Android)** is the official native Kotlin & Jetpack Compose app:

- **Repository:** [github.com/Rusty24h/VortixTV-Android](https://github.com/Rusty24h/VortixTV-Android)
- **Latest Releases (Signed `.apk`):** [Releases Page](https://github.com/Rusty24h/VortixTV-Android/releases/latest)
- **Highlights:** Native **Media3 / ExoPlayer + FFmpeg audio**, **Stalker / Xtream / M3U8 / MPEG-DASH / Widevine / PlayReady / ClearKey DRM**, **4-Pane Multi-View**, **Catch-Up & DVR**, **43 languages**, and built-in GitHub self-updates.
- **Seamless TV ↔ Android Sync:** Scan or paste a **`VTX1:`** sync code from VortixTV on your Samsung TV directly into VortixTV for Android to transfer your playlists, favorites, and settings in seconds.

---

## 💻 VortixTV for Windows (Desktop App)

Want the same VortixTV experience on your PC? **[VortixTV for Windows](https://github.com/Rusty24h/VortixTV-Windows)** is the official standalone Windows 10/11 (x64) companion app:

- **Repository:** [github.com/Rusty24h/VortixTV-Windows](https://github.com/Rusty24h/VortixTV-Windows)
- **Latest Releases (Installer & Portable `.exe`):** [Releases Page](https://github.com/Rusty24h/VortixTV-Windows/releases/latest)
- **Seamless TV ↔ PC Sync:** Export a **`VTX1:`** sync code (or scan QR) from VortixTV on your Samsung TV and paste it straight into VortixTV for Windows to bring over all your profiles, favorites, and appearance settings.

---

## License

This project is licensed under the [MIT License](LICENSE) — free for personal and community use.
Samsung and Tizen are trademarks of their respective owners. This application is an independent client implementation.

## Disclaimer

This application is provided for personal use with legally obtained content. The developer is not responsible for third-party playlists, external content, or compatibility issues on unsupported devices.

