# Third-party notices

taeu-recorder itself is licensed under AGPL-3.0 (see [LICENSE](LICENSE)). The installer also carries the programs and libraries below. Each keeps its own license.

| Component | Used for | License | Where its license text is in the installed app |
|---|---|---|---|
| Node.js | Runs the engine and scenes (`node.exe`) | MIT, with bundled components under their own licenses | `licenses/node-LICENSE.txt` |
| FFmpeg | Encodes and joins video (`ffmpeg.exe`, a separate program run as a child process) | GPL-3.0 | `engine/node_modules/ffmpeg-static/ffmpeg.exe.LICENSE` |
| Playwright | Drives the browser | Apache-2.0 | `engine/node_modules/playwright-core/LICENSE` |
| Tauri | The application window | MIT or Apache-2.0 | <https://github.com/tauri-apps/tauri> |
| Other npm packages | Engine and UI libraries | See each package | `engine/node_modules/<package>/` |

## FFmpeg

The FFmpeg binary comes from the [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) package and is not modified. Its exact version, build configuration and the source commit it was built from are in `engine/node_modules/ffmpeg-static/ffmpeg.exe.README` in the installed app. FFmpeg source code is available at <https://ffmpeg.org> and <https://github.com/FFmpeg/FFmpeg>.
