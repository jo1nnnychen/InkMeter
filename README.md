**English** | [简体中文](使用说明.md)

# InkMeter 2.4.1

[Download InkMeter v2.4.1 for Windows](https://github.com/jo1nnnychen/InkMeter/releases/tag/v2.4.1)

Local token totals and an optional Liquid Glass interface for the Microsoft Store edition of Codex on Windows. InkMeter is an independent project. Its footer, usage details and wallpaper panel follow the Codex display language. Chinese interfaces use Simplified Chinese. Other languages use English.

[Background settings](#background-settings) · [Dark preview](docs/media/preview-dark-en.png) · [Light preview](docs/media/preview-light-en.png) · [Usage details](#reading-the-footer) · [Switching chats](#switching-chats)

The examples use synthetic data and blurred placeholders for project and chat names. Select **简体中文** above for the Chinese guide and matching demos.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/preview-dark-en.png">
  <img width="100%" src="docs/media/preview-light-en.png" alt="InkMeter shows 614K for this turn, 3.2M for the session and 18.5M today. The sidebar uses blurred placeholders.">
</picture>

## New in 2.4.1 · Adaptive text contrast

**Project chats.** Suggested follow-ups and empty-field hints now adjust line by line, including when you return to a project. The suggestion stays separate from your draft.

Scroll a pale image behind the glass composer. Text over the image turns black while the rest of the same line stays white against the dark background. The token totals adjust too. This works automatically when glass is on.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/contrast-en.png">
  <img width="100%" src="docs/media/contrast-en.gif" alt="A pale trail map scrolls under the composer. Text over the map turns black while text on the dark side stays white.">
</picture>

[View a still image](docs/media/contrast-en.png) · The route and usage totals are fictional.

InkMeter estimates brightness locally from loaded images, wallpaper and supported solid panels. It changes how text is painted without taking screenshots, uploading images or rewriting drafts. Browser restrictions may prevent sampling some cross-origin images. High contrast, reduced transparency and solid mode keep their existing colors.

## 2.3.0 launcher and wallpaper updates

- **Desktop and Start menu shortcuts.** Double-click **Create shortcuts.cmd** once, then open **Codex InkMeter**. No sign-in task or startup service is installed.
- **Launch after a Store update.** InkMeter finds the installed version at launch and checks the interface again after loading. If the regular app is already open, you can let InkMeter wait for you to quit it from the tray.
- **More reliable loading.** A minimized main window can load the theme, wallpaper and footer. If the image database is unavailable, InkMeter tries a size-limited local backup for the selected image and settings.
- **Window dragging.** Wallpaper layers now leave the native drag area clear. Drag the blank space between the top menu and the window controls.

## Installation

1. **Read this before enabling the optional interface.** The statistics plugin alone opens no port. After you consent, the wallpaper launcher starts Codex with a random debug port on `127.0.0.1`. Other local programs with access to the port could read or control the window. InkMeter disconnects after loading. **The port may remain open until you fully quit Codex.** Only enable it on a trusted device. The regular Codex shortcut remains available.
2. Extract the complete `InkMeter-v2.4.1.zip` to a local folder you can keep. Double-click **Install.cmd**. Keep the hidden `.agents` folder. No npm install is required.
3. In Codex, review the InkMeter Stop hook under Settings → Hooks. The Windows command runs `scripts/stop.ps1` and then `scripts/report.cjs` inside the plugin. Approve it only after review. Start a new local chat. If the hook is missing, save work, fully exit Codex from the tray and reopen it.
4. To use the optional interface, double-click **Create shortcuts.cmd** and open **Codex InkMeter** from the desktop or Start menu. You can also run **Launch.cmd** directly. Review the local debugging prompt each time you start a new InkMeter session.

### After a Codex update

If the update opens the regular app, open **Codex InkMeter** and choose **OK** to wait. Save your work and fully quit Codex from the tray. The launcher finds the new installation and asks for confirmation before reopening Codex. Choose **Cancel** to stay in the current session.

If InkMeter is already running, opening the shortcut again checks for missing components. A major change to the Codex interface may still require an InkMeter update. The original shortcut remains available.


Setup, the hook and the launcher look for Node.js 22+ in PATH, then Program Files, then the client's bundled cua_node. Older candidates are skipped. If none qualify, install Node.js 22+ or update the client. If Windows blocks a script, verify the download and follow local policy.

## Reading the footer

**Turn 614K · Session 3.2M · Today 18.5M** shows usage for the last turn, this chat and all local chats today. Hover or focus the meter for exact input, output, cache percentage and tokens per second. Narrow windows use shorter labels. Missing data shows `Token —`.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/token-details-en.png">
  <img width="100%" src="docs/media/token-details-en.gif" alt="Hovering over the footer reveals input and output tokens, cache percentage and response speed.">
</picture>

- Only completed local turns since installation are counted. Duplicate, nested and subagent Stop events are excluded. Session totals span days. The daily total follows the local date and updates with the next valid receipt. Messages are snapshots.
- Turn accounting follows the client's usage records, including the existing legacy fallback. Cache percentage is cached input divided by input. Speed uses the final message timing when available, otherwise the whole turn or a dash. Counts are informational.
- The hook reads the current local transcript on demand. Totals, the local date and hashed identifiers for deduplication live in `inkmeter/usage.json` under `CODEX_HOME` or `%USERPROFILE%\.codex`. No prompt, reply, transcript path or raw ID is saved in that file. Optional wallpaper data stays in the client's IndexedDB.
- With **Launch.cmd**, a local Node process checks completed turns while Codex is open. It follows local usage records, skips aborted turns and fills gaps when Stop did not run. Both writers share a lock and check the same session and turn identifiers. Backfilling updates the totals without generating a new notification. The check exits when Codex closes or InkMeter is disabled. The standard Codex shortcut uses Stop alone.
- Counting runs offline. The optional launcher uses verified loopback connections. The Codex application manages its own network traffic independently.

## Switching chats

Select another chat to see its session total. In the example, the session changes from **3.2M** to **1.95M** while today’s total stays at **18.5M**. The sidebar animation is slowed down for clarity.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/preview-dark-en.png">
  <img width="100%" src="docs/media/switch-chats-en.gif" alt="The sidebar highlight follows the selected chat and the footer shows its usage.">
</picture>

## Background settings

Right-click the readout or press **Ctrl + Alt + B**. Choose a local JPG, PNG or WebP up to 24 MB. Try the [sample wallpaper](docs/media/silk.webp) included in the download.

**Top only** keeps the image above the conversation. **Chat** covers the conversation area. **Window** extends it across the header and sidebar. At 0% transparency the image is fully visible. At 100% it disappears. **Fade out at bottom** stays within the selected area.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/background-en.png">
  <img width="100%" src="docs/media/background-en.gif" alt="The Background panel switches between Top only, Window and Chat, adjusts transparency and toggles the bottom fade.">
</picture>

Select **Done** to save locally or **Esc** to cancel the preview. If an older window still has the previous shortcut, press **Ctrl + Alt + Shift + B** until you relaunch. [View a still image](docs/media/background-en.png).

## Answering a question

The single-line composer stays clear for your answer. When the toolbar returns, InkMeter shows the readout again without changing how it counts tokens.

<img width="100%" src="docs/media/question-en.png" alt="A sample PDF question with two choices and an unobstructed single-line composer below.">

## Display language

Change the language in Codex to switch the compact footer and the wallpaper panel. Both English and Chinese usage messages can be displayed in either language. The links at the top switch the guide and its images independently.

Outside the interface, the installer and plain Stop report use available locale information from Codex and fall back to the system language. If the desktop language is unavailable, these messages may differ from the footer. The original Chinese command filenames are still supported.

## Controls

| Shortcut | Action |
| --- | --- |
| Ctrl + Alt + G | Restore glass after a slowdown, or switch between glass and native appearance |
| Ctrl + Alt + M | Toggle the compact meter for this window |
| Ctrl + Alt + B | Open or close wallpaper settings |

Automatic mode samples foreground frames after a 1.5 second warm-up for up to 15 seconds. Three consecutive two-second intervals below 30 fps activate a persistent solid background. Manual choices take precedence. The UI respects reduced motion, reduced transparency and high contrast. If the client structure is incompatible, InkMeter leaves the native UI in place and shows a short notice.

## Update or uninstall

Run the installer from a complete new copy to update while keeping totals. Keep the previous directory until the update succeeds. Review the hook again if prompted. If you change folders, remove the old InkMeter shortcuts from the desktop and Start menu and run **Create shortcuts.cmd** in the new folder.

**Uninstall removes InkMeter usage data, preferences and its stored copy of the wallpaper.** If you used the optional interface, keep a window open through this version's wallpaper launcher for cleanup. Once tasks finish, run **Uninstall.cmd** from the registered folder. Fully exit Codex to close the port. You can then delete the extracted folder and ZIP yourself. The original image and conversations stay in place.

## Tests

Run `node --test tests/inkmeter.test.cjs tests/receipts.test.cjs tests/ui.test.cjs tests/contrast.test.cjs` on Node 22+. Tests use synthetic data. The UI test requires Playwright, pngjs and Microsoft Edge and is skipped when they are unavailable. Use an isolated `CODEX_HOME` for installation tests and avoid including personal transcripts in bug reports.
