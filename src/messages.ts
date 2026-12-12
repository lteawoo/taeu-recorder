/** 엔진이 사람에게 보이는 글의 언어. 에이전트가 직접 부를 때는 옵션이 없으므로 기본은 영어다 */
export type Lang = 'en' | 'ko'

let lang: Lang = 'en'

/** `--lang` 옵션이나 TVR_LANG 환경 변수의 값. 모르는 값이면 그대로 둔다 */
export function setLang(value: string | undefined) {
  if (value === 'en' || value === 'ko') {
    lang = value
  }
}

const MESSAGES = {
  usage: {
    en: `usage:
  tvr record <project> [scene...] [--retries 1|2] [--headed] [--speed n]   record scenes (only the named ones, if given)
  tvr render <project> [--range 1-N] [--cache] [--translation locale] [--gif] [--gif-width px] [--gif-fps n]
                                                           compose the recorded scenes with covers, labels and captions (optionally also export GIF)
  tvr make <project> [--gif]                               record everything, then render
  tvr login <project> [url]                                open a window to sign in yourself and keep that session in the project
  tvr probe <project> [url] [--do action]... [--zoom sel] [--save name]
                                                           open a page and report its address, scrolling, elements and a capture
                                                           action: goto=<url> click=<selector> hover=<selector>
                                                                   fill=<selector>::<text> press=<key> wait=<ms>
  tvr frames <project> <scene> [--at seconds]              pull frames out of a recorded scene
  tvr review <project> [--translation locale]             sample the last render for review
  tvr doctor [--json]                                      check that a browser and ffmpeg are available
  options: --lang <en|ko>                                  language of these messages (default en)`,
    ko: `usage:
  tvr record <project> [scene...] [--retries 1|2] [--headed] [--speed n]   장면을 찍는다(장면 이름을 주면 그 장면만)
  tvr render <project> [--range 1-N] [--cache] [--translation locale] [--gif] [--gif-width px] [--gif-fps n]
                                                           찍어 둔 장면에 표지·표기·자막을 얹어 한 편으로 만든다(--gif로 GIF 함께 생성)
  tvr make <project> [--gif]                               전부 찍고 바로 만든다
  tvr login <project> [url]                                창을 띄워 직접 로그인하고 그 상태를 프로젝트에 남긴다
  tvr probe <project> [url] [--do action]... [--zoom sel] [--save name]
                                                           화면을 열어 주소·스크롤 구조·요소 목록·캡처를 남긴다
                                                           action: goto=<주소> click=<selector> hover=<selector>
                                                                   fill=<selector>::<글> press=<키> wait=<ms>
  tvr frames <project> <scene> [--at 초]                    찍어 둔 장면에서 그림을 뽑는다
  tvr review <project> [--translation locale]             최근 합성본에서 검토용 이미지 추출
  tvr doctor [--json]                                      촬영용 브라우저와 ffmpeg가 갖춰졌는지 본다
  options: --lang <en|ko>                                  이 글들의 언어(기본 en)`,
  },
  loginPrompt: {
    en: 'Sign in in the browser window, then close it. The session is saved until the window closes',
    ko: '브라우저 창에서 로그인한 뒤 창을 닫으세요. 닫을 때까지의 로그인 상태를 저장합니다',
  },
  loginNotSaved: {
    en: 'Could not save the session. If the window was closed too quickly, run it again',
    ko: '로그인 상태를 저장하지 못했습니다. 창을 너무 빨리 닫았으면 다시 실행하세요',
  },
  browserMissing: {
    en: 'No usable browser found (Edge, Chrome, Playwright Chromium). Set TVR_BROWSER, or run "npx playwright install chromium".',
    ko: '사용 가능한 브라우저를 찾지 못했습니다(Edge, Chrome, Playwright Chromium). TVR_BROWSER로 지정하거나 "npx playwright install chromium"을 실행하세요.',
  },
  missing: { en: 'missing', ko: '없음' },
  framesOrder: {
    en: '  {columns} per row from the top left: {times}  (scene length {seconds}s)',
    ko: '  {columns}칸씩 왼쪽 위부터: {times}  (장면 길이 {seconds}s)',
  },
  probeNewWindow: {
    en: 'a new window opened (it will not be in the recording): {url}',
    ko: '새 창이 열림(촬영에는 담기지 않는다): {url}',
  },
  probeNoUrl: { en: '(no address)', ko: '(주소 없음)' },
  probeDialog: { en: 'dismissed a dialog ({type}): {text}', ko: '알림창({type})을 닫음: {text}' },
  probeWindowScrolls: {
    en: 'scroll: the whole window scrolls (document {height}px / window {viewport}px). Zoom will be misaligned; move scrolling into an inner container with capture.css',
    ko: 'scroll: 창 전체가 스크롤된다(문서 {height}px / 창 {viewport}px). 확대가 어긋나므로 capture.css로 스크롤을 안쪽 영역으로 옮겨야 한다',
  },
  probeWindowFixed: {
    en: 'scroll: the window itself does not scroll (zoom is safe)',
    ko: 'scroll: 창 자체는 스크롤되지 않는다(확대 가능)',
  },
  probeInnerScroll: {
    en: '  inner scrolling area: {selector} ({height}px / {viewport}px)',
    ko: '  안쪽 스크롤 영역: {selector} ({height}px / {viewport}px)',
  },
  probeZoom: {
    en: 'zoom: {file}  (the highlight ring should sit exactly on the target)',
    ko: 'zoom: {file}  (강조 테두리가 대상에 정확히 걸려 있어야 한다)',
  },
  probeSnapshot: { en: 'snapshot: {count} lines (full list in {file})', ko: 'snapshot: {count}줄 (전체 {file})' },
  probeSnapshotCut: {
    en: 'snapshot: showing {shown} of {count} lines (full list in {file})',
    ko: 'snapshot: {count}줄 중 {shown}줄만 보임 (전체 {file})',
  },
} as const

/** 지금 언어의 글. `{이름}` 자리는 vars의 값으로 바꾼다 */
export function msg(key: keyof typeof MESSAGES, vars: Record<string, string | number> = {}): string {
  return MESSAGES[key][lang].replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole))
}
