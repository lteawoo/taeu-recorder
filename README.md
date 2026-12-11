<div align="center">
  <img src="studio/src-tauri/icons/128x128.png" width="96" alt="">
  <h1>taeu-recorder</h1>
  <p><b>Scripted product demo videos, recorded by AI.</b></p>
  <p>
    <a href="#install">Install</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="docs/guide.md">Guide</a> ·
    <a href="docs/development.md">Development</a> ·
    <a href="README.ko.md">한국어</a>
  </p>
</div>

![Example video: the search box is zoomed while typing, a product is added and ordered, with captions and a section label on top](docs/images/demo.gif)

Give it a URL and describe the scenes you want to show. taeu-recorder explores the site, writes the script, records a real browser and renders the result into one video.

Instead of capturing your screen and editing the footage, what to click and what to show is kept as a script. When the UI changes, run it again and get the same video back.

## Features

- **Scripted recording**: the pointer moves, clicks ripple, inputs are zoomed and the important part gets a highlight ring. Waiting time such as loading is cut out.
- **Edit without re-recording**: covers, captions and the section label are composited on top of the recorded scenes. Change the wording or the look and only render again.
- **AI explores and records**: for a site it has never seen, the AI opens the pages, learns the screens and button names, writes the scenes, records them, looks at the frames and fixes what is off.
- **Suggestions for copy and design**: pick one caption or one group of design settings, say "shorter", and choose from the candidates.
- **Live design preview**: position, size and color of captions, labels and covers, previewed on top of your recorded scene.
- **Plain files**: a project is a YAML timeline and TypeScript scenes in a folder. No server, no account of its own.

![The app: timeline on the left, the rendered video in the middle, captions of the selected scene on the right](docs/images/studio.png)

## Install

### Requirements

- Windows 10 or 11 (x64) or macOS (Apple Silicon / Intel).
- Microsoft Edge or Google Chrome, used for recording.
- One of Claude Code, Codex, or Antigravity CLI, signed in. It writes and fixes scenes. Editing captions, covers and design, and rendering, work without it.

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

The installer carries its own Node runtime and FFmpeg, so the PC needs nothing else installed. Builds are not code-signed yet:
- On Windows, choose **More info → Run anyway** on the SmartScreen warning.
- On macOS, drag **taeu-recorder** to Applications and clear quarantine once (`xattr -cr /Applications/taeu-recorder.app`) or allow it in **System Settings → Privacy & Security**.

## Quick start

1. **Open the app.** The start screen checks the environment and offers a button for anything that is missing.
2. **Open the example.** It records a fake store with no server and no sign-in, so it is safe to run as often as you like. Press **Record all**, then **Render**.
3. **Create a project** with a name and the URL you want to record.
4. **Prepare the site** in the **Setup** tab: sign in through the browser window if the site needs it, then press **Explore with AI**. It only reads; it does not press buttons that change data.
5. **Ask for a scene** in the **AI** tab with the scope set to **Explore and record too**, then press **Render**.

   > Zoom into the to-do input, add "Buy groceries", then mark the first item as done. Add captions.

![The start screen: four environment checks with install buttons and sign-in commands, and three ways to start](docs/images/welcome.png)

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
