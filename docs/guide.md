# Project and scene guide

[한국어](guide.ko.md)

[First video](../README.md#quick-start) · [Studio](#studio) · [Record and render commands](#two-passes) · [Project folder](#project-folder) · [Scene file](#scene-file) · [Theme](#theme)

## Studio

**LIVE** shows the browser in Setup or AI chat when the engine streams an inspection or recording. Fold the card or expand it in the center without interrupting the task. Manual recording opens in the center. In chat, success leaves a thumbnail, failure keeps the last frame, and stopping clears it. Preview frames are omitted from chat history. Input masking applies only to the preview. Check page text, game screens and recordings for sensitive details.

Choose **+ Scene** to insert a draft after the selected item. Describe the scene in the AI panel and select **Write and test**. Turn off **Test record after editing** to inspect the script first. Generated code interacts with the site. Use a test environment. Discarding a draft cannot undo actions on a website.

When the AI panel shows **Awaiting review**, watch the preview and choose **Add scene** or **Request changes** in the conversation. To edit actions directly, use **Edit actions** below the video. For an existing scene, compare the original and proposed takes before applying. Rows that share a script also share its recording. The arrow beside **+ Scene** lets you reuse an existing scene.

In **Video** or a completed **Proposed** take, select **Mark position** to pause playback. Click a point or drag a region, then type and send your request in the AI tab. You can also use the arrow keys to move, Shift with the arrows to select a region, Enter to confirm and Esc to cancel. Playing the video or changing takes clears the selection.

**Identify target** sends the selection and the full original frame to the AI. In the edited preview, **Mark position** is hidden on covers, during transitions and while a blur or mosaic is visible. Clear the selection if the image contains sensitive data. Check the proposed text or action in the AI tab. If the target is wrong, clarify the request in the same input. Choose **Confirm and test** to record. **On-screen text** requires a single matching text node at the selected position when the scene starts. Studio changes the text in the recording browser and preserves the site files and search terms.

Reopen an interrupted conversation in the AI panel. With a compatible session, choose **Continue draft**, check the request and send it. Version history restores files and excludes recordings. Project-wide requests edit the original files directly.

In **Scene**, select a cover to edit its properties or a scene to edit its actions. Click a wait time, zoom level or typing delay to adjust the number or use the slider. Use **Edit script** for expressions and complex scenes.

Drag the handle beside a step number or focus it and use the up and down arrows. You can move actions within consecutive lines. Blank lines, comments and variable declarations separate groups. Undo and redo in the scene header apply to the current script. Save before test recording.

**Record again** appears when the saved scene script differs from the script used for the take. A test recording keeps the existing take until you choose **Use take**. Restoring the recorded script also clears the indicator. Older takes without a script hash still play and do not show the indicator.

**Test recording** performs real browser actions in the background. Watch the live screen and current action in the scene editor. Switching to video editing keeps the recording running. If an action fails, check the last frame and highlighted action, then select **Edit actions**. Use a test account if actions change data. The play button on a row runs through that step. Only a full run offers **Use take**. It opens the result in **Video** without replaying the scene. **Edit actions** discards the temporary recording. **Record again** repeats the browser actions. **Record all** updates takes directly.

Record the demo store and open **Video**. Choose **Split** inside a scene or **Mark range**, move within the same scene and choose **Remove range**. Both operations preserve the take. Double-click a visible caption to edit it and save. Studio reflects saved AI changes. Capture stays in the background. Check transitions and masks in the final render.

Choose **Select multiple items**, check the rows you need and use **Copy** and **Paste** in the sequence.

New English examples include a Korean dictionary. Try **Render translation · ko** in the project menu. Studio leaves previously copied examples intact.

| Task | Where to work |
|---|---|
| Reorder scenes | Drag a row number in **Sequence** on the left. Right-click a scene to duplicate it. Both entries share the same take. |
| Find a scene | Open the arrow next to **Export** and choose **View last export**. Click a sequence item or a block on the **Video timeline** to jump to its start in the last render. |
| Check caption timing | Hover over a bar for the text and start and end times. Click it to seek to the start and see its duration. Linked captions open in **Properties**. |
| Adjust caption timing | Select a scene and choose **Edit scene timing** in **Properties**. Drag the middle of a caption bar to move it or either edge to resize it. |
| Change styles | Preview frames, captions and covers in **Design**. Render again to check final styling and transitions. |

### Edit before rendering

Open **Video** and press play to review the available takes and covers in sequence. The preview follows valid AI edits and new recordings in the background. A count shows how many items lack a playable range. The preview approximates transitions. Check **Final video** for the exact effect.

- Click the ruler inside a scene and choose **Split**. To remove a range, choose **Mark range**, move to a second point in the same scene and choose **Remove range**. Both operations preserve the take.
- The second part uses `cutBefore: true` to avoid an extra overlap. Clear the checkbox in **Properties** to use the project transition. Open projects with this field in v0.7.0 or later.
- Double-click a visible caption or click its bar, edit the text and choose **Apply**.
- Turn on **Select multiple items**, choose rows and click **Copy**. Turn selection mode off and select an insertion row. **Paste** adds the copies below it in sequence order. The clipboard stays within this project. Undo reverts the entire paste.

### Captions and timing

Click the seconds ruler or a mark to seek. A mark is a named point in the scene script. In **Edit scene timing**, caption edges move in 0.1-second increments and snap to nearby marks and scene boundaries. Hold Alt (Option on macOS) to bypass snapping. Moving a mark-based start changes its offset and keeps the mark reference.

Use **Insert at playhead** to add a caption at the current time. Duplicating a caption of at least 0.4 seconds splits its interval between two copies. Use **Project settings → Edit all captions** to change several captions in one undo step.

### Playback and layout

Use **− / +** to zoom and click the scale to fit the timeline. Drag panel dividers to resize or double-click to reset. In the preview, Space toggles playback. Left and Right seek by 0.1 seconds, or one second with Shift.

Select a scene or caption and press Loop to repeat it. Esc exits fullscreen. The keyboard icon in the toolbar lists the shortcuts.

In **Video**, hold **Compare original** to see the same frame before editing. This reveals areas hidden by blur or mosaic, so take care when sharing your screen. Release to return to the edit and resume playback if it was running. With the button focused, hold Space or Enter to compare.

Open **Properties → Edit scene timing** to review the full recording, including trimmed footage. When you close it, times outside the edited range move to the nearest available boundary.

### Editing and exporting scenes

Scene thumbnails show the midpoint of each source take. Set the start and end in source seconds and the playback rate from 0.25× to 4× in Properties. Rendering clips and retimes captions, mark references and SRT cues, then calculates transitions. This example uses four seconds of the take to produce a two-second scene.

```yaml
output: { width: 960, fps: 24, gifWidth: 480, gifFps: 10 }
timeline:
  - scene: search
    trimStart: 1
    trimEnd: 5
    playbackRate: 2
```

In **Export settings**, choose Original, Demo, Guide or Compact, or set MP4 width and frame rate, GIF maximum width and GIF frame rate. Render creates MP4 and SRT files. GIF also creates the animation. CLI flags `--gif-width` and `--gif-fps` override project settings.

| Preset | MP4 width / fps | GIF max width / fps |
|---|---|---|
| Original | Project settings | 960 / 15 |
| Demo | 1920 / 30 | 960 / 15 |
| Guide | 1280 / 30 | 800 / 12 |
| Compact | 960 / 24 | 480 / 10 |

In **Project settings**, use an even MP4 width of 120–7680 px and 1–120 fps. GIF supports a maximum width of 120–3840 px and 1–60 fps. Look in the project's `out/` folder for the results.

### Saving and troubleshooting

- **Undo an edit** within the current session. Studio keeps up to 100 steps, including design preset changes.
- **Missing take?** Open **Manage projects → Check files**. Restore any missing script in `scenes/*.ts`. If only the take is missing, select and record the scene.
- **Outdated final video or missing timeline?** Render again. Studio writes `out/<name>.timeline.json` alongside the MP4 so the timeline can show overlapping transitions.

Studio automatically keeps a local recovery draft of unsaved project settings in the app or browser. Reopen the project to restore or discard it. Save, Record and Render write changes to `project.yml`.

**Manage projects** lists recent projects and checks scene files and takes. Duplicate a saved project to create a sibling folder with the project configuration, scenes, site, assets, package files, take videos and timing metadata. Root-level `session.ts` and `site.md`, authentication state, hidden child files, symbolic links, installed dependencies, caches and rendered outputs are excluded.

## Two passes

Commands are written as `tvr`. An agent started by the app can use `tvr` as is. From source, read it as `node src/cli.ts`.

| Pass | What it holds | When it changes |
|---|---|---|
| Record (`record`) | Browser actions, pointer, click ripple, zoom, spotlight | Re-record that scene only |
| Render (`render`) | Covers, the section label, captions | Render again, no re-recording |

The pointer, zoom and spotlight are tied to positions on the page, so they are burned in while recording. Covers, labels and captions are composited later on top of the recorded scenes.

```bash
tvr make <project>             # record everything and render → <project>/out/<name>.mp4
tvr record <project> <scene>   # re-record one scene
tvr render <project>           # render again after editing captions or covers
tvr render <project> --gif     # also export a 2-pass palette GIF → <project>/out/<name>.gif
```

`record --headed` shows the browser window. `--speed 1.2` makes movement, zoom, waits and typing that much faster. `--lang ko` prints messages in Korean.

## Project folder

```
project.yml       timeline (order of covers and scenes), labels and captions per scene, theme
scenes/<name>.ts  scene actions: prepare (not recorded) → run (recorded) → cleanup (not recorded)
session.ts        (optional) runs once when a recording session opens, e.g. to sign in
site.md           (optional) site notes: screens and things to watch out for
.takes/           recorded scenes and their marks (not in git)
out/              the finished video (.mp4) and subtitles (.srt) (not in git)
.auth/            the session saved by `login` (not in git; never share it)
.probe/           captures and element lists left by `probe` (not in git)
```

The skeleton of `project.yml`:

```yaml
name: my-video                 # file name of the finished video
site: https://example.com      # where the site starts
systems:
  Store: '#7dd3fc'             # chip color of each system in the section label
timeline:
  - cover: { title: Title, sub: Subtitle, seconds: 2 }
  - scene: search              # scenes/search.ts
    section: [Store, Find a product]   # section label: [system, feature]
    captions:
      - { at: start, text: Search for what you need }
      - { at: results, text: Pick a product and add it }
```

A caption starts at a mark the scene left with `s.mark('name')`. `at: start`, `at: end` and a number of seconds also work. `until` sets where it ends, `offset` nudges it, and optional `position` (`bottom`, `bottom-left`, `bottom-right`, `top`, `top-left`, `top-right`) overrides that caption's placement.

## Scene file

```ts
import type { Scene } from '<engine folder>/src/index.ts'

export default {
  // Not recorded. Build the starting screen here so the scene can be re-recorded on its own
  async prepare({ page }) {
    await page.goto('https://example.com')
  },
  // Everything here is recorded
  async run(s) {
    const q = s.page.getByRole('textbox', { name: 'Search' })
    await s.click(q)
    await s.zoom(q, 1.7, { spot: q })
    await s.type(q, 'mouse', 140)
    await s.zoomOut()
    s.mark('results')
    await s.wait(900)
  },
} satisfies Scene
```

What `s` gives you in `run`:

| Call | What it does |
|---|---|
| `s.page` | The Playwright page. Find elements by visible role and name (`getByRole`, `getByLabel`) |
| `s.wait(ms)` | Wait while the screen stays in the video |
| `s.point(target)` | Move the pointer to an element |
| `s.click(target)` | Move the pointer and click, with a ripple |
| `s.press(target)` | Click where the pointer already is |
| `s.type(target, text, delay)` | Type one character at a time |
| `s.keys(text)` | Type text into whatever has focus. For a key such as Enter or Tab use `s.page.keyboard.press('Enter')` |
| `s.zoom(target, scale, { spot, also, pad, tag })` | Zoom into an element. `spot` puts a highlight ring on that element and dims the rest |
| `s.zoomOut()` | Zoom back out |
| `s.spot(target, { hold, tag, pad })` | Highlight without zooming. `tag` is a short label on the ring |
| `s.spotOff()` | Remove the highlight |
| `s.scrollTo(target)` | Scroll smoothly until the element is visible |
| `s.go(url)` | Go to another address |
| `s.mark('name')` | Name this moment. Captions use the name for where they start and end |
| `s.cut(async () => { … })` | Pause the recording while this runs. That time is not in the video (loading, new windows) |
| `s.store` | An object for passing values between scenes. Saved in `.takes/store.json` |

### Directing defaults

When writing a scene without specific effect instructions from the user, follow these defaults (always follow the user's explicit request if they ask for a different effect or zoom level):

- **Zoom in before typing**: Scroll the field into view first (`s.scrollTo`) if needed, then `s.zoom` → `s.click` → `s.type` → brief `s.wait` → `s.zoomOut` so viewers see text being typed up close.
- **Group adjacent fields**: Avoid zooming in and out for every input in the same section. Frame a group once with `s.zoom(first, scale, { also: last })` and move `s.spot` between fields if needed.
- **Do not zoom navigation or modal buttons**: Pointer movement and the click ripple (`s.click`) are enough. If a button needs extra emphasis, show `s.spot(target, { tag })` briefly and call `s.spotOff()` before opening a modal.
- **Highlight after an action only for results**: Use post-action `zoom` or `spot` only to call out something that just appeared (a newly added row, selected recipient, or saved entry in a list).
- **Keep zoom scale between 1.4 and 1.8**: Stay around `1.4`–`1.6` for forms and tables (or `1.3`–`1.5` for wider grouped sections) so surrounding labels and context remain visible.

## Exploring a site and checking results

In Studio, **Setup → Explore with AI** checks the start screen once. The selected AI can read the screenshot and control labels. Check the page for sensitive content before starting. Studio masks ordinary input fields during this check. Sign in again if the site rejects a saved session.

**Start screen checked** means the screen was readable at the indicated time. Actual controls are tested when a recording request needs them. Blocked requests or a custom `session.ts` can result in a partial check. Keep your own notes in `site.md`. Studio stores the initial capture in `.probe/initial` and local observations in `.probe/knowledge`. Repeat setup after importing a package on another computer.

```bash
tvr login <project> [url]      # opens a window. Sign in yourself and close it; the session goes to .auth/state.json
tvr probe <project> [url]      # prints the address, scrolling, and elements (role and name); saves .probe/shot.png
tvr probe <project> --do "click=role=button[name=\"Search\"]" --zoom "#q" --save search
tvr frames <project> <scene>   # samples a recorded scene into one sheet (.takes/<scene>/frames.png)
tvr frames <project> <scene> --at 3.5   # one full-size frame at that time
tvr doctor                     # checks that a browser and ffmpeg are available
```

- Without a URL, `probe` and `login` open `site` from `project.yml`.
- `probe` opens the page under the same conditions as recording (saved session, `capture.css`, `session.ts`). `--do` actions run in order (`goto=` `click=` `hover=` `fill=<selector>::<text>` `press=` `wait=`). If one fails, the screen at that moment is saved and the command exits with code 1.
- `--zoom` saves a zoomed capture (`.probe/zoom.png`). If the highlight ring is off its target, fix `capture.css`.
- `--save name` also keeps the capture and element list under `.probe/screens/`.
- When recording fails, the scene folder gets `failed.png` and an element list `failed.yml`.

Write what you learn about the site in `site.md` in the project folder: screens and their addresses, the names that find each button, how to tell loading has finished, where new windows open, and which buttons change data. Whoever writes scenes reads it first.

## Theme

The look of captions, the section label and covers lives in `theme` in `project.yml`. Anything left out uses the default (dark). The full list and defaults are in `src/theme.ts`. It is applied at render time, so after a change only `render` is needed.

```yaml
theme:
  text: '#f8fafc'              # text color. Colors are #rrggbb
  surface: '#0a0e16'           # background of captions and the label
  caption:
    layout: overlay            # overlay (on top of video) or bar (dedicated framed area)
    position: bottom           # bottom or top
    align: center              # center, left, or right
    text: '#f8fafc'            # optional caption-only text color (defaults to theme.text)
    background: '#0a0e16'      # optional caption-only background (defaults to theme.surface)
    margin: 56
    size: 28
    opacity: 0.92              # 0 draws plain text with a shadow (no box)
    radius: 18
    barHeight: 120             # height of the dedicated area when layout: bar
    barBackground: '#0a0e16'   # frame/bar color when layout: bar (defaults to cover.background)
  section: { corner: top-left, size: 24 }      # the section label; corner moves it
  cover: { align: center, glowA: '#38bdf8', glowB: '#34d399', titleSize: 76 }
  transition: { cover: 0.45, caption: 0.3, section: 0.25 }   # fade times in seconds
  effects: { pointerSize: 34, pointerFill: '#111111', pointerStroke: '#ffffff', rippleColor: '#2563eb', spotColor: '#60a5fa', dimOpacity: 0.5 }
```

`effects` controls the pointer, click ripple, and spotlight ring burned into the page during `record`, so changing it requires re-recording scenes.

Set `transition.scene` to the overlap in seconds, up to 3. It defaults to 0. Choose `fade`, `dissolve`, `fadeblack`, `slideleft`, `smoothleft`, or `wipeleft` for `sceneStyle`.

Set `frame.style` to `window` or `browser` to place existing takes inside a rounded window. In browser mode, `chromeTitle` can show a title or URL. Check the framing and caption placement in Studio’s Design tab, then run `tvr render <project>`.

```yaml
theme:
  transition:
    scene: 0.5
    sceneStyle: dissolve
  frame:
    style: browser
    padding: 64
    radius: 20
    background: '#0a0e16'
    glowA: '#38bdf8'
    glowB: '#a78bfa'
    chromeTitle: demo.example
```

## Good to know

- Zoom works by transforming `body`, so it is misaligned on sites where the window itself scrolls. Move scrolling into an inner container with `capture.css` in `project.yml`. Sites that center a narrow `body` can also be off; check with `probe --zoom`.
- Do not zoom while a popover or autocomplete list is open. Its position is computed wrong by the zoom factor.
- New windows (`window.open`) are not recorded. Cut that part out with `s.cut()`.
- The browser is found in this order: installed Edge → Chrome → Playwright Chromium. To choose, set `TVR_BROWSER` to a channel (`chrome`, `msedge`, `chromium`) or an executable path.
- The bundled ffmpeg is used. To use another one, set `TVR_FFMPEG` to its path.

## Review AI changes

Pause on a scene in **Video** or **Edit scene timing** and choose **Ask AI here**. The request includes the timeline item and time in the original recording. Choose the position again if the target changes. Studio saves a local snapshot before an AI file edit. Open **Version history** in the top bar to compare saved files, create a snapshot or restore checked files. Restoring removes selected files added since that snapshot. Studio backs up the current files first. Reopen history if a file changed during review.

Snapshots in `.studio/snapshots` contain project.yml, scene scripts, session.ts and site.md. Keep secrets out of those files. Recordings, authentication storage and conversations are excluded. Studio reports completion in the app. Enable desktop alerts in **Settings**, under **General**, for background work on supported systems.

## Scene effects and portrait video

Select a recorded scene and expand **Scene effects** in Properties. Start and end are seconds in the original take. Positions and sizes are percentages. Zoom moves from X and Y to End X and End Y over the interval, with 0 and 100 at opposite ends of the available travel. Blur and mosaic follow the source through a zoom. Spotlight, arrow, callout and number stay on the screen. Check every sensitive region in the exported video before sharing. The preview approximates masks. Blur and mosaic can leave details recognizable.

In Project settings, set brand text and color and add an intro or outro. Each card becomes an editable cover. Portrait export fits the entire composition inside a black 9∶16 frame (1080×1920 by default). Set output width to resize it. For a full-height recording, choose a vertical recording size before capture.

## Planning, recovery and translations

Clear the target in the AI tab and pick a task. Supply the audience and goal for a scenario and timed shot list. Failure diagnosis uses the scene script, failed.yml and failed.png. Final video review first samples the current render, then asks the agent to inspect the images, timestamps and SRT. Render again after editing. Check for sensitive information before using AI. Image support depends on the selected provider. Samples can miss brief issues. These tasks request file access and use the same snapshot and permission settings as other edits.

Recording normally stops on failure. For a scene you know is safe to replay, select it and choose **Record scene with one retry** in the project menu. The CLI accepts `tvr record demo search --retries 1` or 2 retries for a single scene. On a timeout or transient connection issue it repeats preparation and recording in the same browser session. Make preparation reset the page. Browser and server changes persist. Avoid retries for actions that write data. If preparation or recording fails, the previous take stays intact. Cleanup runs once after the new take is saved. A cleanup error leaves that new take in place.

Choose **Translate project** and supply a language code or add a dictionary to project.yml. Keys match original text exactly. Unlisted strings retain the original. Check the dictionary in Project history and choose **Render translation** from the project menu.

```yaml
translations:
  ko:
    Demo Store: 예제 상점
    Search for what you need: 필요한 상품을 검색하세요
```

`tvr render demo --translation ko` writes a separate .ko.mp4 and .ko.srt from the existing takes. Captured website text stays as recorded. Use `tvr review demo --translation ko` for a contact sheet and JSON timing report in out/.

## Packages, exports and storage

Save the project and open **Project files** under **Manage projects**. Save a package to a new folder under the chosen destination or save a reusable template without takes. To import either one, select the folder containing project.tvr and then a destination. Each import creates a new project. Import only trusted files. Scene and session scripts run when recording. A checksum detects damage and does not authenticate the author.

Packages contain project.yml, site.md, session.ts, scene scripts, supported web files in site/ and assets/ (HTML, styles, JS, fonts, images and video), and optionally take.mp4 and take.json. Login storage, dependencies, external resources, AI history, cache, failure captures and exports stay behind. Check scripts, URLs, notes, assets and recordings for secrets before sharing. Restore custom dependencies and sign in again as needed.

In **Export**, choose **Full video** or **Select range**. To export several files, choose **Add to list** for each one and export the list. Timeline numbers include covers and start at 1. For example, `tvr render demo --range 2-4 --cache` writes .part-2-4.mp4 and corresponding subtitles with a new time origin. Existing outputs with matching names are replaced. Stop pauses the remaining queue. Switching projects or quitting clears it.

Caching stores lossless intermediate video and can take considerable space. Unchanged segments are reused on subsequent cached runs. Open **Storage** in **Settings** under **General** to check disk usage. Clear cache removes generated segments, overlays and the filter graph. It keeps takes, snapshots, scripts and final videos.
