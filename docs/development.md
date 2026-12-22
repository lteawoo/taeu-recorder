# Development

[한국어](development.ko.md)

How to run from source, change things, and build the installer.

[Product direction and decisions (Korean)](direction/README.md)

## Layout

```
src/              the engine: record, render and the exploring commands. Node 24 runs the TypeScript directly
examples/hello/   an example that needs no server (a fake store)
test/             engine tests
studio/           the app. Tauri 2 (Rust) + React
  src/            UI code
  src-tauri/      Rust code that opens the window and handles files and processes
  dev-bridge.ts   a development server that stands in for the Rust side when the UI runs in a browser
  scripts/        collects what goes into the installer
docs/             documentation
```

## Engine

```bash
npm install                            # Node 24 or later
node src/cli.ts make examples/hello    # record and render the example → examples/hello/out/hello.mp4
npm run typecheck
npm test
```

Commands and the project format are in [guide.md](guide.md).

## App

```bash
cd studio
npm install
npm test            # provider protocol unit tests
npx tauri dev       # needs Rust
```

To look at the UI without Rust, start the development server and Vite, then open `http://localhost:1420`.

```bash
node studio/dev-bridge.ts     # 127.0.0.1:1421
cd studio && npm run dev
```

From source, recording and rendering use `node` from PATH and the AI tab uses `claude`, `codex`, or `agy` from PATH. The `tvr` command the agent uses is in `studio/shims/`; the app (or the development server) puts it first on PATH when it starts the agent.

Use [recorder-release-notes](../.agents/skills/recorder-release-notes/SKILL.md) before tagging to prepare `.github/release-notes/vX.Y.Z.md`. The matching draft includes the English and Korean summary above the installation instructions and checksums. The file is optional.

GitHub Actions workflows live in `.github/workflows/`: `ci.yml` runs engine typecheck/tests, studio tests/build, and Rust `cargo test` on Windows and macOS; `release.yml` builds Windows (x64 NSIS) and macOS (Apple Silicon and Intel DMG) installers on `v*` tags and creates a Draft Release with SHA-256 checksums; `homebrew-tap.yml` updates `Casks/taeu-recorder.rb` in `lteawoo/homebrew-tap` when a release is published (requires the `HOMEBREW_TAP_TOKEN` repository secret with `Contents: Read & write` on `lteawoo/homebrew-tap`).

## Building the installer

```bash
cd studio
npm install
npm run dist      # Windows → bundle/nsis/, macOS → bundle/dmg/
```

The installer contains the app, a Node executable, the engine with its libraries (including ffmpeg) and the example.

- The installed app runs the engine with its own Node, not the one on the PC. The Node of the build machine is what gets bundled, so build with Node 24 or later.
- The example and new projects default to `Documents/taeu-recorder/`. The install folder is overwritten on update, so no work is kept there.
- Windows builds produce an NSIS installer (`x64`, unsigned) and macOS builds produce a DMG (`aarch64` on Apple Silicon, `x64` on Intel; unsigned unless Apple signing secrets are configured).
- The bundled ffmpeg is a GPL build. Keep its license notice with anything you distribute.

## Version

The version lives in one place: `version` in the root `package.json`. The version shown in the app and the installer version both follow it.
