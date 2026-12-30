# TeleVault — Telegram Drive by Veltrix Solutions

Use your own Telegram account as a file drive, **right in your browser. No terminal.**

Live: https://pro451.github.io/teledrive-veltrix/

## How — two modes
**Phone + OTP mode (recommended for big files)**
1. Get `api_id` / `api_hash` from https://my.telegram.org → API development tools (your own app — never share the hash).
2. Open the site, paste them, connect with your phone + OTP code (2FA supported).
3. Pick **Saved Messages** or create/select a **private channel**. Parts up to 1.9 GB, full download back.

**Bot mode (no phone login — files get sent to your own bot)**
1. Open [@BotFather](https://t.me/BotFather) → `/newbot` → copy the bot token.
2. Paste token in TeleVault → **Check bot** → open your bot → press **Start**, send “hi”.
3. **Detect my chat** finds your `chat_id` via `getUpdates` (or paste a chat/channel id yourself).
4. Upload — files are sent as documents to your bot chat, one part at a time.

⚠️ **Honest Bot API limits:** uploads max **50 MB/part** (TeleVault splits into 49 MB parts sequentially; 12 GB ≈ 245 parts, slow), downloads back through the bot max **20 MB/part** (`getFile`) — bigger parts must be saved manually from the bot chat in Telegram. Bots also can't list chat history, so Bot mode keeps a file index in this browser's localStorage (clearing it loses the listing, not the files — forward a file to the bot to re-import it). Token stays only on your device; never share it.

Keys + session stay only in your browser's localStorage and talk directly to Telegram. There is no Veltrix server.

## v2.1 — Bot mode
- UI toggle: Phone + OTP (recommended, 1.9 GB parts) vs Bot mode (BotFather token, Start bot, auto chat_id detect via getUpdates)
- Bot uploads: sequential 49 MB `sendDocument` parts with progress, retry (incl. 429 retry_after), resume + local file index
- Bot downloads via `getFile` for parts ≤20 MB; honest in-app message for bigger parts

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
