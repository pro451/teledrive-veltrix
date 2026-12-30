# TeleVault — Telegram Drive by Veltrix Solutions

Use your own Telegram account as a file drive, **right in your browser. No terminal.**

Live: https://pro451.github.io/teledrive-veltrix/

## How
1. Get `api_id` / `api_hash` from https://my.telegram.org → API development tools (your own app — never share the hash).
2. Open the site, paste them, connect with your phone + code (2FA supported).
3. Pick **Saved Messages** or create/select a **private channel**.
4. Upload (drag & drop), folders, search, download, delete.

Keys + session stay only in your browser's localStorage and talk directly to Telegram. There is no Veltrix server.

## v2
- Dark Google Drive-style UI (original): sidebar, search, grid/list, preview thumbnails, asymmetric sign-in hero
- Telegram OTP verification: 5-box code entry with paste/autofill, 2FA supported
- **12 GB+ uploads**: split into 1.9 GB parts, queue uploads one file/part at a time, streamed in 512 KB chunks (low RAM), pause/resume, speed + ETA
- **Resume**: interrupted? Re-add the same file — finished parts are skipped (job record in localStorage)
- **Dedupe**: same name+size+folder already in drive, or already queued, is skipped
- Android APK: native WebView wrapper (`android/`), file picker upload, downloads saved to Downloads folder

## Features
- Browser login (phone code + 2FA), saved session on this browser only
- Saved Messages or private channel storage, create channel in-app
- Virtual folders, search, drag & drop upload with progress
- Files over ~1.9 GB split into parts, re-joined on download (Telegram's per-file limit is 2 GB)
- Optional client-side encryption (AES-256-GCM, PBKDF2) before upload — forget the password, lose the file

## Honest warnings
- **Beta. Not a backup.** Test with files you can afford to lose; keep irreplaceable files elsewhere too.
- Big files use lots of browser memory (parts are buffered). Keep originals until upload finishes.
- Listing reads the latest 500 messages in the target.
- Not affiliated with Telegram. Respect Telegram's terms; abuse can get accounts limited/banned.
- Original code by Veltrix Solutions — no Tele2Drive code or branding copied. Reference/credit: [Tele2Drive](https://github.com/dimzfrantic/Tele2Drive) by dimzfrantic, an English fork of Xerife TeleDisco — **Created by Xerife Tech** (youtube.com/@xerifetech). Their license allows free use and studying the code to build your own copy with your own Telegram app key; it does not allow selling it or passing modified versions off as the original, so TeleVault keeps its own name, UI and codebase, and is free. Built on Teleproto (maintained GramJS fork, MIT).

## Dev
`npm install && npm test && npm run build` — static site, deploy anywhere (GitHub Pages / Vercel).
