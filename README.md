# Relay
Run: install Node.js 18+, then `npm install` and `npm start`. Open http://localhost:3000

## Updating your existing site
1. Back up `data.json`.
2. Replace everything else with these files (`server.js`, `unfurl.js`, `package.json`, `public/`). **Do not delete `data.json`.**
3. Restart, and have everyone refresh.

The old Home server is removed (with its messages). Every server people made stays.
A copy of your old data is saved as `data.json.before-relay`.

**If servers disappear after updating or restarting**, your host is wiping its disk. Add a persistent disk and set `DATA` to a path on it (for example `/var/data/data.json`). Copy your old data.json there.

## GIF search
Tenor's API was shut down by Google on June 30, 2026, so Relay uses KLIPY.
Get a free key at https://partner.klipy.com (API Keys, Add Platform) and set it as `KLIPY_KEY` on your host.
Without a key, pasted GIF links and favorites still work.

## Forgot a password?
Set `RESET=username:newpassword`, restart once, then remove the setting and restart again.

## Features
- Servers, roles and permissions, private/read-only/slowmode channels
- Right-click anyone: mute for yourself, volume up to 200%, nickname, roles, server mute/deafen, move, disconnect, timeout, kick, ban, block
- Voice, camera, screen share, full screen, push to talk, device choice
- Profiles: display name, pronouns, banner, effects, avatar decorations
- Friends, DMs, replies, reactions, pins, search, link previews, YouTube, GIFs with favorites, polls
- Commands: /poll Question | A | B, /roll, /flip, /shrug, /tableflip, /me, /spoiler

## Hosting notes
- Must be served over https, or browsers block the mic, camera and screen share.
- Calls connect people directly, so they suit small groups. Some networks also need a TURN server (add it to ICE in public/call.js).
- Phone browsers can watch a screen share but most cannot start one.
- Anyone who knows the address can sign up. Share it with friends only.
