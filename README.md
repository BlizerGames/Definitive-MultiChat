<p align="center"><img src="build/icon.png" width="128" alt="Definitive MultiChat"></p>
<h1 align="center">Definitive MultiChat</h1>
<p align="center"><b>English</b> · <a href="README.es.md">Español</a></p>
<p align="center"><b>Twitch, YouTube, Kick, TikTok, Instagram, X and Starvios</b> chat in a single floating window for Windows.<br>No API keys, no developer accounts, no quotas: type your channel and press Connect.</p>

https://github.com/user-attachments/assets/02082ff5-d1c2-4e9c-924f-1b5e6f1d850d

<p align="center"><a href="https://github.com/BlizerGames/Definitive-MultiChat/releases/latest"><b>⬇ Download the latest version for Windows</b></a></p>

## Install
1. Open the [latest release page](https://github.com/BlizerGames/Definitive-MultiChat/releases/latest) and download **Definitive-MultiChat-Setup-X.Y.Z.exe**.
2. Run it. If Windows shows "Windows protected your PC", click **More info → Run anyway** (the app has no paid code-signing certificate).
3. Shortcuts are created on the desktop and in the Start menu.

**It updates itself.** On startup it checks for the latest version, downloads it in the background and installs it when you close the app. No need to download anything again.

**Languages:** English, Spanish, French, Italian and German. The installer and the app use your Windows language; you can change it in Settings → General → Language.

If you had *MultiChat Blizer*, the installer replaces it and keeps your settings.

## Usage
1. Open the app → ⚙ Settings → **Connections**.
2. **Twitch:** your channel (`yourchannel`, or several separated by commas).
3. **YouTube:** `@yourchannel` (it waits until you go live) or the live URL / video ID.
4. **Kick:** `yourchannel` or `kick.com/yourchannel`.
5. **TikTok:** your `@username` (it waits until you start a LIVE).
6. **Instagram:** the `@username` of the account going live. The first time, the official Instagram site opens so you can log in with **another account** (Instagram doesn’t let you watch your own live with the same account).
7. **X (Twitter):** your `@username` or the stream URL (`x.com/i/broadcasts/…`). Logging in is optional.
8. Connections are remembered and reconnect automatically when the app opens.

The header indicator shows **ONLINE** when any connected platform has a live stream and **OFFLINE** when none does.

**OBS:** Settings → **OBS** gives you a browser source address (`http://127.0.0.1:4848/chat`) with its own look settings (transparency, size, font, spacing, badges, fade-out, hide bot commands…), separate from the chat window.

**Events:** colour-coded alerts (subs, gifts, bits/Super Chat/Kicks, raids, follows, streaks); sub anniversaries and watch streaks; mass gifts in one alert with the recipients' names; follower alerts on Kick and TikTok; Twitch highlighted messages (channel points) stay pinned at the top for 1 minute.

**Shortcuts:** **Ctrl+Shift+I** click-through · **Ctrl+Alt+Shift+T** always on top (on/off).

Other features: minimize and full-screen buttons, update prompt when the app opens (update now or later), game mode, position lock, Twitch and 7TV emotes, configurable badges (Settings → General → Badges) and a Twitch user card when you click a name.

## What you get
| | Twitch | YouTube | Kick | TikTok |
|---|---|---|---|---|
| Messages and emotes | ✔ (Twitch + 7TV emotes) | ✔ (including channel custom emojis) | ✔ (channel emotes) | ✔ (text and emojis) |
| Subscriptions / memberships | ✔ subs, resubs, gifts | ✔ new members, gifted memberships | ✔ subs and gifted subs | — |
| Raids | ✔ | — | ✔ (hosts) | — |
| Bits / Super Chat / gifts | ✔ bits | ✔ Super Chat and Super Stickers | ✔ Kicks | Gifts, if the website shows them in chat |
| Channel point redemptions | Only those with a message | — | — | — |

Instagram and X: live chat messages.

Starvios: messages, badges and redemptions; if you log in (optional), also followers, subs, starvies and raids.

**Limitation without an API (Twitch):** redemptions without text don't appear, because Twitch only sends them to authorized apps.

## Notes
- **YouTube, Kick, TikTok, Instagram, X and Starvios support is unofficial:** the app reads the same public chat your browser sees. If they change their website, it may stop working until the next update (which arrives automatically).
- **7TV** and **IVR** are public APIs that need no key. If they don't respond, chat keeps working without those extras.

Full changelog (Spanish): [CHANGELOG.md](CHANGELOG.md).

---

## For developers
Requires Windows 10/11 and [Node.js LTS](https://nodejs.org/).

| Folder / file | Contents |
|---|---|
| `src/main.cjs` | Main process: windows, settings, connections, ONLINE/OFFLINE and updates |
| `src/preload.cjs`, `src/webchat-preload.cjs`, `src/hidden-page.cjs` | Secure bridge to the UI and reading of hidden pages (Kick, TikTok, Instagram, X, Starvios) |
| `src/platforms/` | Twitch, YouTube, Kick, TikTok, Instagram, X and Starvios readers |
| `src/ui/` | Chat and Settings UI (`i18n.js` translates each window) |
| `src/i18n.cjs`, `src/locales.cjs` | Languages: the Spanish text is the key and `locales.cjs` holds the English, French, Italian and German translations |
| `build/` | App icon (SVG, PNG and ICO) |
| `scripts/` | Windows shortcuts |
| `tests/` | Tests (`npm test`) |

- `npm install`, then `npm start` (or `scripts/abrir-en-desarrollo.bat`): runs the app without installing.
- `npm test`: reader and anti-freeze watchdog tests.
- `scripts/crear-instalador.bat`: builds a local installer in `release/` without publishing it.

### Publishing a new version
1. Bump `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Run `scripts/publicar-version.bat` (requires [GitHub CLI](https://cli.github.com/) signed in: `gh auth login`).
3. Tests run, the installer is built and published to GitHub Releases. Installed apps download it automatically.

To add a new text: write it in Spanish wrapped in `t('…')` and add its row to `src/locales.cjs`.
