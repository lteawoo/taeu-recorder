<div align="center">
  <img src="studio/src-tauri/icons/128x128.png" width="96" alt="">
  <h1>taeu-recorder</h1>
  <p><b>Create product demos with AI.</b></p>
  <p>Describe a scene and AI can record it in your browser. Retake just the scene that changed, or edit captions and styling without recording again.</p>
  <p>
    <a href="https://github.com/lteawoo/taeu-recorder/releases/latest"><img src="https://img.shields.io/github/v/release/lteawoo/taeu-recorder" alt="Latest release"></a>
    <a href="https://github.com/lteawoo/taeu-recorder/actions/workflows/ci.yml"><img src="https://github.com/lteawoo/taeu-recorder/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="https://github.com/lteawoo/taeu-recorder/releases"><img src="https://img.shields.io/github/downloads/lteawoo/taeu-recorder/total" alt="Downloads"></a>
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue" alt="Platform: Windows | macOS">
    <a href="LICENSE"><img src="https://img.shields.io/github/license/lteawoo/taeu-recorder" alt="License"></a>
  </p>
  <p>
    <a href="https://recorder.taeu.dev/">Website</a> ·
    <a href="https://recorder.taeu.dev/download/">Download</a> ·
    <a href="https://recorder.taeu.dev/guide/">User guide</a> ·
    <a href="https://recorder.taeu.dev/faq/">FAQ</a>
  </p>
  <p>
    <a href="#install">Install</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="docs/guide.md">Studio reference</a> ·
    <a href="docs/development.md">Development</a> ·
    <a href="README.ko.md">한국어</a>
  </p>
</div>

![Example video: the search box is zoomed while typing, a product is added and ordered, with captions and a section label on top](docs/images/demo.gif)

Each scene is a script of browser actions such as clicks, typing and zooms. When the site changes, update the script and record that scene again.

## Why taeu-recorder?

- **No more full re-recordings**: Traditional screen recorders force you to re-record from scratch whenever your UI changes. Here, each scene is a script — update and re-record only the scene that changed.
- **Two-pass editing**: Captions, covers, section labels and themes are composited separately from recording, so text or styling edits render in seconds without touching the browser.
- **AI-assisted, local and open-source**: Let Claude Code, Codex or Antigravity CLI explore your site, write scene scripts and test-record them — all locally on Windows and macOS.

## Features

- **Video** follows saved AI changes and lets you split scenes, remove ranges and double-click captions to edit them.
- **AI review** helps plan shots and request changes at the playhead. Compare and restore individual files in Project history.
- **Post-production** adds camera motion, masks, annotations, brand cards, portrait output and localized captions.
- **Project tools** package a project or template and queue full or partial exports.

- **Record** pointer movement, click ripples, zooms and highlights. AI can explore the site and write scene scripts for you.
- **Arrange** covers and scenes in the sequence. Trim each scene and set its playback speed.
- **Time captions** on the source take and check their positions on the final video timeline.
- **Preview designs** for frames, captions and covers. Choose which AI suggestions to apply to text and styling.
- **Render** an MP4 video with a separate SRT subtitle file. You can also export a GIF.

![Sequence on the left, final video and timeline in the center, caption properties on the right](docs/images/studio.png)

## Install

### Requirements

- Windows 10 or 11 (x64) or macOS (Apple Silicon / Intel).
- Microsoft Edge or Google Chrome, used for recording.
- To write or revise scenes with AI, sign in to Claude Code, Codex or Antigravity CLI. You can record, edit and render the example without an AI account.

### Download

On macOS, install via Homebrew (Apple Silicon & Intel; the cask clears `com.apple.quarantine` during install so the unsigned app launches directly):

```bash
brew install --cask lteawoo/tap/taeu-recorder
```

Or download the installer from [Releases](https://github.com/lteawoo/taeu-recorder/releases/latest). To build it yourself (needs Node 24 and Rust):

```bash
git clone https://github.com/lteawoo/taeu-recorder.git
cd taeu-recorder/studio
npm install
npm run dist      # Windows → bundle/nsis/*_x64-setup.exe, macOS → bundle/dmg/*_<arch>.dmg
```

Installers include Node and FFmpeg. Operating systems may warn about builds without a verified publisher. Compare the download checksum with the official release SHA-256.

### Updating

Starting with v1.5.0, direct installs on Windows and macOS (Applications) check GitHub at launch. Save your edits, finish any recording or export, then choose **Update and restart** in the lower right. Studio verifies the signed package and reopens the last project. **Later** dismisses the notice until the next launch. For v1.4.2 and earlier, install the first upgrade manually.

Back up project folders and quit Studio. Run the new Windows installer or replace the app in Applications on macOS. For Homebrew use `brew upgrade --cask lteawoo/tap/taeu-recorder`. Existing takes can be reused. Keep a copy of the original project because older versions may reject new editing fields.

## Quick start

### Make your first video with the demo store

1. Choose **Open the example**. If a project is already open, use **Manage projects → Open the example** at the top right. Studio reuses your existing copy, including saved edits.
2. Click **Record all**. When you see **Recording complete**, select `search` in the sequence on the left and open **Video** to watch the search.
3. Open **Export**. Keep **Full video** selected and click **Export**. After it finishes, close the dialog and choose **View last export** from the arrow next to **Export**. Look for a cover between the search and order scenes and a caption track below the video.
4. Click a caption bar to jump to its start. Edit the text in **Properties** on the right and export the MP4 and subtitles again.
5. Right-click the final video and choose **Show in folder**. The English example produces `out/hello.mp4` and `out/hello.srt`.

![Start screen with Open the example, New project and Open project](docs/images/welcome.png)

See the [Studio guide](docs/guide.md#studio) for caption timing, trimming, export settings and recovery.

### Record your own site with AI

1. Choose **New project** and enter a name and site URL. Use a test account for actions that change data.
2. In **Setup**, sign in through the browser if needed, then click **Explore with AI**.
3. In **AI**, choose **Explore and record too** and describe the scene. Review the take and use **Export** to create the MP4 and subtitles.

   > Zoom into the to-do input, add "Buy groceries", then mark the first item as done. Add captions.

## How it works

| Pass | What it holds | When it changes |
|---|---|---|
| Record | Browser actions, pointer, click ripple, zoom, highlight | Re-record that scene only |
| Render | Covers, the section label, captions, their design | Render again, no re-recording |

A project folder holds `project.yml` (the timeline, captions and theme) and `scenes/*.ts` (what happens on screen). The AI works through a small set of engine commands: it looks at a page, records a scene, and pulls frames out of the take to check its own work. See the [guide](docs/guide.md) for the project format, everything a scene can do, and the commands.

![The Design tab: captions and the label previewed on a recorded scene, with the settings on the right](docs/images/design.png)

## Security and privacy

- **Recording clicks for real.** It drives an actual browser. Order, submit and delete buttons do what they say, so record against a test account or a development environment.
- **AI-written code runs on your PC.** Scenes are code, and recording runs them in your signed-in browser. With Claude Code and Antigravity, command execution is restricted to the engine commands (`tvr`) in explore-and-record mode and denied in files-only mode. Codex runs in its `workspace-write` sandbox and cannot restrict shell commands to `tvr` only. That is a limit, not full isolation.
- **No telemetry.** taeu-recorder collects nothing. It talks to the site you record, to the AI CLI you chose (Claude Code, Codex, or Antigravity) under your own account, and to GitHub when you check for updates.
- **Your sign-in stays in the project.** A saved session lives in the project's `.auth/` folder. Do not share that folder.
- **AI usage is billed to your own account.** When the chosen CLI reports cost, each conversation shows what it has cost so far.

## Limits

- Sites that block automation (CAPTCHA, bot detection) may not record.
- Actions that open a new window are not captured. Cut that part or show only the button.

## Documentation

- [Project and scene guide](docs/guide.md): project folder, scene actions, commands, theme
- [Development](docs/development.md): running from source, building the installer

## License

[AGPL-3.0](LICENSE). Copyright © 2026 taeu.

You may use, change and share taeu-recorder. If you distribute a changed version, or offer one as a network service, you must publish its source under the same license. The videos you make and your own projects (scripts and scenes) are yours and are not covered by it.

## Acknowledgments

Built with [Tauri](https://tauri.app), [Playwright](https://playwright.dev), [FFmpeg](https://ffmpeg.org) and [Node.js](https://nodejs.org). Their licenses are listed in the app under **Settings → About** and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
