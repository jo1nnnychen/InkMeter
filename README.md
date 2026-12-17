# InkMeter · 墨尺

[简体中文](使用说明.md) · [Download for Windows](https://github.com/jo1nnnychen/InkMeter/releases/latest)

Local token totals and an optional Liquid Glass interface for the Microsoft Store edition of Codex on Windows. This is an independent project. The on-screen labels and setup messages are in Simplified Chinese.

[Dark preview](docs/media/preview-dark-en.png) · [Light preview](docs/media/preview-light-en.png) · [Usage details](#reading-the-footer) · [Switching chats](#switching-chats)

These demos use a sample wallpaper, fictional conversations and simulated counts. Blurred shapes stand in for project and chat names. No personal workspace was captured.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/preview-dark-en.png">
  <img width="100%" src="docs/media/preview-light-en.png" alt="InkMeter shows 614K for this turn, 3.2M for the session and 18.5M today. The sidebar uses blurred placeholders.">
</picture>

## Installation

1. **Read this before enabling the optional interface.** The statistics plugin alone opens no port. After you consent, the wallpaper launcher starts Codex with a random debug port on `127.0.0.1`. Other local programs with access to the port could read or control the window. InkMeter disconnects after loading. **The port may remain open until you fully quit Codex.** Only enable it on a trusted device. The regular Codex shortcut remains available.
2. Extract the complete `InkMeter-v2.0.0.zip` to a local folder you can keep. Double-click **安装统计插件.cmd** (Install statistics). Keep the hidden `.agents` folder. No npm install is required.
3. In Codex, review the InkMeter Stop hook under Settings → Hooks. The Windows command runs `scripts/stop.ps1` and then `scripts/report.cjs` inside the plugin. Approve it only after review. Start a new local chat. If the hook is missing, save work, fully exit Codex from the tray and reopen it.
4. For the optional compact footer and glass, save your work, fully quit ChatGPT / Codex and double-click **启动带壁纸的 Codex.cmd**. Read the consent dialog. A wallpaper image is optional. With the regular shortcut you still get the original hook notification.

Setup, the hook and the launcher look for Node.js 22+ in PATH, then Program Files, then the client's bundled cua_node. Older candidates are skipped. If none qualify, install Node.js 22+ or update the client. If Windows blocks a script, verify the download and follow local policy.

## Reading the footer

**本轮 614K · 会话 3.2M · 今日 18.5M** means this turn, this session and today across sessions. Hover or focus the meter for exact input, output, cache percentage and tokens per second. Narrow windows use shorter labels. Missing data shows `Token —`.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/token-details.png">
  <img width="100%" src="docs/media/token-details.gif" alt="Hovering over the footer reveals input and output tokens, cache percentage and response speed.">
</picture>

- Only valid completed local turns observed since installation are counted. No history import. Duplicate, nested and subagent Stop events are excluded. Session totals span days. The local calendar day updates at the next valid Stop. Messages are snapshots.
- Turn accounting follows the client's usage records, including the existing legacy fallback. Cache percentage is cached input divided by input. Speed uses the final message timing when available, otherwise the whole turn or a dash. Counts are informational.
- The hook reads the current local transcript on demand. Totals, the local date and hashed identifiers for deduplication live in `inkmeter/usage.json` under `CODEX_HOME` or `%USERPROFILE%\.codex`. No prompt, reply, transcript path or raw ID is saved in that file. Optional wallpaper data stays in the client's IndexedDB.
- Counting runs offline. The optional launcher uses verified loopback connections. The Codex application manages its own network traffic independently.

## Switching chats

Select another chat to see its session total. In the example, the session changes from **3.2M** to **1.95M** while today’s total stays at **18.5M**. The sidebar animation is slowed down for clarity.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/preview-dark-en.png">
  <img width="100%" src="docs/media/switch-chats.gif" alt="The sidebar highlight follows the selected chat and the footer shows its usage.">
</picture>

## Controls

| Shortcut | Action |
| --- | --- |
| Ctrl + Alt + G | Restore glass after a slowdown, or switch between glass and native appearance |
| Ctrl + Alt + M | Toggle the compact meter for this window |
| Ctrl + Alt + B | Open or close wallpaper settings |

Automatic mode samples foreground frames after a 1.5 second warm-up for up to 15 seconds. Three consecutive two-second intervals below 30 fps activate a persistent solid background. Manual choices take precedence. The UI respects reduced motion, reduced transparency and high contrast. If the client structure is incompatible, InkMeter leaves the native UI in place and shows a short notice.

## Update or uninstall

Run the installer from a complete new copy to update while keeping totals. Keep the previous directory until the update succeeds. Review the hook again if prompted.

**Uninstall removes InkMeter usage data, preferences and its stored copy of the wallpaper.** If you used the optional interface, keep a window open through this version's wallpaper launcher for cleanup. Once tasks finish, run **卸载统计插件.cmd** (Uninstall) from the registered folder. Fully exit Codex to close the port. You can then delete the extracted folder and ZIP yourself. The original image and conversations stay in place.

## Tests

Run `node --test tests/inkmeter.test.cjs` on Node 22+. Tests use synthetic data. Use an isolated `CODEX_HOME` for installation tests and avoid including personal transcripts in bug reports.
