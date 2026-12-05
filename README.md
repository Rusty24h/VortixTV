# VortixTV — Native Samsung Tizen 4.0+ Smart TV IPTV Player (Stalker / Xtream / M3U8 / MPEG-DASH / DRM)

![Version](https://img.shields.io/badge/Version-2.2.5-00e676?style=for-the-badge)
![Tizen OS](https://img.shields.io/badge/Tizen_OS-4.0%2B_(2018--2026)-0072ff?style=for-the-badge&logo=samsung)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20This%20Project-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white)](https://ko-fi.com/rusty24h)
![Protocols](https://img.shields.io/badge/Protocols-Stalker_MAG_%7C_Xtream_%7C_M3U8_%7C_MPEG--DASH_%7C_DRM-a855f7?style=for-the-badge)

**VortixTV** is a high-performance, native Samsung Smart TV IPTV application engineered for **Tizen OS 4.0+ (2018–2026 TV models)**. It pairs Samsung's hardware-accelerated `webapis.avplay` multimedia pipeline and an integrated **Shaka Player EME engine** (for MPEG-DASH & DRM) with a bundled **Tizen Background Node.js Local Proxy (`127.0.0.1:3001`)** to bypass CORS restrictions, emulate MAG Set-Top Box hardware headers (`MAG250` / `MAG254` / `MAG322`), support QR/PIN setup from your phone or PC, and deliver smooth playback across **Stalker Middleware Portals**, **Xtream Codes API**, and **M3U / M3U8 / MPEG-DASH / DRM Playlists**.

---

## 📑 Table of Contents

- [✨ Key Features](#-key-features)
  - [1. Multi-Protocol IPTV, Multi-Profile & Phone/PC QR Setup](#1-multi-protocol-iptv-multi-profile--phonepc-qr-setup)
  - [2. Dual Playback Engine: Hardware Tizen AVPlay + MPEG-DASH & DRM](#2-dual-playback-engine-hardware-tizen-avplay--mpeg-dash--drm)
  - [3. 2D Timeline EPG Grid, Global Search, Catch-Up TV & DVR Manager](#3-2d-timeline-epg-grid-global-search-catch-up-tv--dvr-manager)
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
- [License](#license)
- [Disclaimer](#disclaimer)

---

## ✨ Key Features

### 1. Multi-Protocol IPTV, Multi-Profile & Phone/PC QR Setup
- **Stalker Middleware (MAG Portal) Support**:
  - Complete handshake, profile authentication, ordered catalog loading, and stream link creation with automatic token refresh and hardware MAG Set-Top Box header emulation (`MAG250`, `MAG254`, `MAG322`).
- **Xtream Codes API Support**:
  - Native support for Live TV, Movies (VOD), Series (Seasons & Episodes), Short EPG, and Full Archive EPG with automatic Base64 programme decoding and account expiration badge display.
- **Advanced M3U / M3U8 / MPEG-DASH Playlist Engine**:
  - Supports remote URLs and local `.m3u` / `.m3u8` uploads with streaming parsing of `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `#EXTGRP`, catch-up tags, multi-link backup failover, custom HTTP headers (`Referer`, `User-Agent` presets, pipe headers), and configurable **Auto-Update Playlist** schedules (`Every Startup`, `6h`, `12h`, `24h`, or `Manual`).
- **Phone / PC Wi-Fi Remote Setup & QR Pairing (`/setup`)**:
  - Scan the on-screen QR code (or open the local TV URL with your 4-digit pairing PIN) from any phone or computer on the same Wi-Fi to push Portal credentials, M3U playlists, external `.SRT`/`.VTT` subtitles, or full profile backups directly to your TV—no TV keyboard typing required.
- **"Who's Watching?" Profile Switcher & Context-Aware Blue Button**:
  - Manage unlimited portal profiles with instant switching and configurable startup modes (`Resume Last TV`, `Open Main Guide`, `Open ★ Favorites`, or `Profile Picker`).
  - Pressing **Blue** on **Main Menu (Col 0)** or **Categories (Col 1)** opens the Profile Switcher; on **Channels / Items (Col 2)** opens the **Column Filter**; and in fullscreen video opens **Audio & Subtitles**.

### 2. Dual Playback Engine: Hardware Tizen AVPlay + MPEG-DASH & DRM
- **Native 4K/8K UHD & 60fps Hardware Decoding (`webapis.avplay`)**:
  - Unlocks `SET_MODE_4K` and `VIDEOCODEC_H265` (`3840×2160 @ 60fps`) with native hardware routing for Live TV, non-DRM HLS (`.m3u8`), VOD, and Series, selectable buffer profiles (`Fast Zap 1s`, `Balanced 2s`, `Stable 4s`), and automatic local proxy fallback when custom headers or byte-range seeking (`206 Partial Content`) are needed.
- **MPEG-DASH & Multi-DRM Support (Shaka Player + EME)**:
  - Full support for **Widevine**, **PlayReady**, and **ClearKey** protected streams—including `#KODIPROP` directives (`license_type`, `license_key`, `drm_legacy`, `stream_headers`, `server_certificate`), inline hex/JSON/base64 ClearKey wrappers, and encrypted HLS (`#EXT-X-KEY`), with safe CDM teardown and proxy CORS/header rescue.
- **Audio, Subtitles, Trailers & VOD Controls**:
  - Runtime audio and subtitle track switching, default preferred audio/subtitle languages, **Subtitle Timing Offset (`-5.0s` to `+5.0s`)**, customizable subtitle color/size, external `.SRT`/`.VTT` subtitle upload via Wi-Fi, **VOD Playback Speed (`0.5x` – `2.0x`)**, auto-play Next Episode countdown, official YouTube trailers (in-app or native YouTube TV launch), and automatic watch-progress resume bars.
- **Dynamic Playing Indicator & Fullscreen Mini-Zap Drawer**:
  - Real-time green `▶` playing indicator across the channel list and fullscreen Quick Channel Switcher (`OK`), configurable OSD timeout (`3s`–`10s`), auto-hiding 4-column browse overlay, and a clean Exit Confirmation modal with proper stream/proxy teardown.

### 3. 2D Timeline EPG Grid, Global Search, Catch-Up TV & DVR Manager
- **Interactive 2D Multi-Channel EPG Grid & External XMLTV Merger**:
  - Horizontal time-slot EPG matrix with live programme progress bars, adjustable **EPG Time-Shift (`-4h` to `+4h`)**, programme reminders, and streaming background merging of external `.xml`, `.xml.gz`, and Brotli-compressed XMLTV feeds.
- **Scoped Global Search & Live Column Filter**:
  - Fast search across **All**, **EPG Programs**, **Live TV**, **Movies**, and **Series** with recent search history, plus live multi-word filtering on any column.
- **Catch-Up / Archive TV & Live DVR Recording (`.ts`)**:
  - Play past archive programmes, schedule or record live `.ts` streams to persistent TV storage, play or delete clips in the **DVR Recordings Manager**, export recordings directly to **USB**, or download them to your phone/PC over Wi-Fi via `/setup`.

### 4. Automatic Self-Updates, Customization & Tizen 4.0+ Optimization
- **Built-In GitHub Releases Self-Updater**:
  - Quietly checks `Rusty24h/VortixTV` Latest Releases in the background (or on-demand via **⬇ Check Updates** in Settings), verifies archive checksums and SHA-256 integrity over local loopback storage, automatically rolls back to the bundled version if an update fails to boot, and alerts you when a release requires a native `.wgt` reinstall via Apps2Samsung.
- **7 UI Themes, Parental Control & Backup Tools**:
  - Choose from 7 color themes (`Classic Blue`, `Royal Purple`, `Cyber Cyan`, `Emerald Green`, `Crimson Red`, `Gold Amber`, `Rose Quartz`), lock adult categories with a 4-digit **Parental PIN**, Hide/Pin categories, set a **Sleep Timer (`15m`–`120m`)**, protect OLED panels with the **Anti-Burn-In Screensaver**, Export/Import full configuration backups, and inspect live bitrate/codec telemetry via **Stream Diagnostics (`Info`)**.
- **Tizen 4.0–9.0 Stability & Performance Tuning**:
  - Engineered for smooth, freeze-free operation even on 2018–2020 Samsung TVs with bounded MSE memory buffers, fail-fast faulty channel handling, deferred channel logo loading, and high-throughput streaming M3U/XMLTV parsers.

---

## 🎮 Samsung TV Remote Control Map

| Remote Button | KeyCode | Primary Action (Browse Mode) | Fullscreen Video Action |
| :--- | :---: | :--- | :--- |
| **D-Pad ▲ / ▼ / ◀ / ▶** | `38 / 40 / 37 / 39` | Navigate 4-Column Layout / 3×3 Poster Grid / 2D EPG | **◀ / ▶**: Seek `-30s / +30s` (VOD) • **▲ / ▼**: Zap Channel |
| **OK / Enter** | `13` | **List View**: Play / Select • **3×3 Grid**: 1st Press = Load Details & EPG, 2nd Press = Play | Open **Mini-Zap Channel Drawer** & Info Banner |
| **Return / Back** | `10009` | Exit Fullscreen → Close Modal → Return to Categories → Exit Prompt | Exit Fullscreen back to 4-Column Browse Overlay |
| **CH ▲ / CH ▼** | `427 / 428` | Page Up / Page Down (`±10` rows) in Lists & Categories | Instant Next / Previous Channel Zap |
| **0 – 9 Number Keys** | `48 – 57` | Direct Numeric Channel Jump (`1.5s` OSD auto-commit) | Direct Numeric Channel Jump |
| **🔴 Red Button** | `403` | **Categories**: Hide/Pin Category • **Items**: Toggle ★ Favorite | Start / Stop **Live DVR Stream Recording (`.ts`)** |
| **🟢 Green Button** | `404` | Cycle **Display Aspect Ratio** (`Original Fit` / `16:9` / `Zoom`) | Cycle **Display Aspect Ratio** (or Launch YouTube App in Trailer Modal) |
| **🟡 Yellow Button** | `405` | **Profile Picker**: Edit Profile • **Browse**: Open **2D EPG Grid** / Cycle **Sort** | Recall **Last Watched Channel** |
| **🔵 Blue Button** | `406` | **Col 0/1**: Open **"Who's Watching?"** Switcher • **Col 2**: Filter | Open **Audio & Subtitle Track Selector + Sync Offset** |
| **Play / Pause / Stop** | `415 / 19 / 413` | Play / Pause / Stop Active Stream | Play / Pause / Stop Active Stream |
| **Rewind / Fast-Forward**| `412 / 417` | Seek `-30s / +30s` on Active VOD Stream | Seek `-30s / +30s` on Active VOD / Catch-Up Stream |
| **Info** | `457` | Toggle **Real-Time Stream Diagnostics (`stream-diag`)** | Toggle **Info OSD & Stream Bitrate Telemetry** |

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

**Tizen IPTV Player** is officially available in the **[Apps2Samsung Community Packages](https://github.com/Apps2Samsung/tizen-community-packages)** catalog `iptv` category, allowing you to install the app without downloading or configuring Tizen Studio.

1. **Enable Developer Mode on your Samsung TV**:
   - Turn on your Samsung TV, open the **Apps** screen, and press **`1` `2` `3` `4` `5`** on your remote control.
   - Toggle **Developer Mode** to **ON**, enter your computer's local IP address (e.g., `192.168.1.100`), and click **OK**.
   - Hold down the **Power** button on your remote for **3–5 seconds** until the Samsung logo appears to restart the TV.
2. **Download & Open Apps2Samsung**:
   - Download **[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung)** for Windows, macOS, or Linux.
3. **Connect to Your TV & Sign In**:
   - Enter your Samsung TV's local IP address in **Apps2Samsung** to connect.
   - Sign in with your free **Samsung Account** when prompted so Apps2Samsung can generate your TV's **Partner** certificate automatically.
4. **Install Tizen IPTV Player**:
   - Browse the **Community Packages** list (under the **IPTV** category) and select **Tizen IPTV Player** (`Rusty24h/Tizen-IPTV-Player`).
   - Click **Install** — Apps2Samsung will automatically download `SmartSTBcloneV2.wgt`, sign it for your TV's DUID with a Partner certificate, and install it on your TV!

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
tizen install -s <TV_DEVICE_ID> -n SmartSTBcloneV2.wgt

# 4. (Optional) Launch the app directly from terminal
tizen run -s <TV_DEVICE_ID> -p smartstbv2.SmartSTBclone
```

---

## 📂 Tizen `.wgt` Project Structure (`/public/tizen/`)

```text
public/tizen/
├── config.xml                 
├── index.html                 
├── app.js
├── lib/
│   └── shaka-player.compiled.js    
├── icon.png                   
├── README.md                  
├── css/
│   └── style.css              
└── service/
    └── proxy.js
```
---

## License

This project is licensed under the [MIT License](LICENSE) — free for personal and community use.
Samsung and Tizen are trademarks of their respective owners. This application is an independent client implementation.

## Disclaimer

This application is provided for personal use with legally obtained content. The developer is not responsible for third-party playlists, external content, or compatibility issues on unsupported devices.
