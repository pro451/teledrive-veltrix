# TeleVault — Telegram Drive by Veltrix Solutions

Use your own Telegram account as a file drive, **right in your browser. No terminal.**

Live: https://pro451.github.io/teledrive-veltrix/

## How
1. Get `api_id` / `api_hash` from https://my.telegram.org → API development tools (your own app — never share the hash).
2. Open the site, paste them, connect with your phone + code (2FA supported).
3. Pick **Saved Messages** or create/select a **private channel**.
4. Upload (drag & drop), folders, search, download, delete.

Keys + session stay only in your browser's localStorage and talk directly to Telegram. There is no Veltrix server.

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
- Original code by Veltrix Solutions, inspired by the Telegram-as-drive idea (e.g. Tele2Drive). No code or branding copied. Built on Teleproto (maintained GramJS fork).

## Dev
`npm install && npm test && npm run build` — static site, deploy anywhere (GitHub Pages / Vercel).
