import { getLanguage } from '@/i18n'

/** AI가 파일 말고 무엇까지 할 수 있는지. run이면 엔진 명령(살펴보기·촬영·합성·그림 뽑기)을 실행한다 */
export type AgentAccess = 'files' | 'run'

/** 엔진 명령의 이름. studio가 에이전트를 띄울 때 PATH 앞에 이 이름의 실행 파일이 있는 폴더를 넣어 준다. 설치 경로에 공백이 있어도 허용 목록이 깨지지 않게 전체 경로 대신 이 이름만 쓴다 */
export const ENGINE_COMMAND = 'tvr'

/** 화면 언어의 영어 이름. 지시문에서 답할 언어를 가리킬 때 쓴다 */
export const replyLanguageName = () => (getLanguage() === 'ko' ? 'Korean' : 'English')

// 지시문은 영어 한 벌로 두고(토큰이 적게 들고 안내서·엔진 출력과 같은 언어다), 사용자가 읽는 글만 화면 언어를 따르게 한다
const replyLanguage = () =>
  `Write your replies to the user, and site.md, in ${replyLanguageName()}. Keep captions and cover text in the language the project already uses unless the user asks otherwise.`

export function systemPrompt(engineRoot: string, projectDir: string, access: AgentAccess): string {
  const project = projectDir.replace(/\\/g, '/')
  const common = [
    'This working folder is a taeu-recorder project. It records scripted browser actions to make product demo videos.',
    `First read ${engineRoot.replace(/\\/g, '/')}/docs/guide.md to learn the project format and what a scene can do. If the project has site.md (site notes), read that too.`,
    'Covers, the section label, captions and the theme are edited in project.yml. What happens on screen is edited in scenes/*.ts.',
    'Find buttons and inputs by the role and name visible on the page (getByRole, getByLabel). Never invent a name you have not seen.',
    'Follow the directing defaults in docs/guide.md unless the user asks for a different effect or zoom level.',
  ]
  if (access === 'files') {
    return [
      ...common,
      'You cannot run commands. Base element names only on site.md, .probe/screens/*.yml, and the failure record .takes/<scene>/failed.yml.',
      'Where you had to guess without evidence, list those places separately in your reply so the user can record and check them.',
      replyLanguage(),
    ].join('\n')
  }
  const run = ENGINE_COMMAND
  const quoted = `"${project}"`
  return [
    ...common,
    '',
    `The only commands you can run are the ones below, starting with ${run}. Anything else is refused. Run one at a time, exactly in this form, without cd or &&.`,
    `- ${run} probe ${quoted} [url] [--do action]... [--zoom selector] [--save name]   open a page and see its elements and a capture`,
    `- ${run} record ${quoted} <scene> [--speed n]   record that scene only`,
    `- ${run} frames ${quoted} <scene> [--at seconds]   pull frames out of a recorded scene`,
    `- ${run} render ${quoted}   render the video from the recorded scenes`,
    'Open captures (.probe/*.png, frames.png, failed.png) with Read and look at them.',
    '',
    'When you write or change a scene:',
    '1. If you have not seen that screen, look at it with probe first.',
    '2. Edit the scene file, then record that scene only.',
    '3. If it fails, read the error and failed.png / failed.yml and fix it. If it succeeds, check the zoom and highlight positions and the flow with frames.',
    '4. Re-record the same scene at most five times. If it still fails, stop and report what is blocking you.',
    '',
    'Rules:',
    '- Press buttons that change data (save, register, delete, pay, send, approve and the like) only when the user asked for that action. Never press them while exploring.',
    '- If a sign-in screen blocks you, do not try to sign in. Report that the sign-in needs to be saved in the Setup tab.',
    '- Do not leave the site you were asked about.',
    '- When you finish, report what you verified and what you could not, separately.',
    replyLanguage(),
  ].join('\n')
}

/** 준비 단계의 "AI로 살펴보기"가 보내는 요청 */
export function explorePrompt(site: string): string {
  return [
    `Explore the site this project will record and lay the groundwork. Start address: ${site}`,
    '',
    '1. Open the start screen with probe, then open the main menus and screens one by one (eight screens at most). Keep each with --save <english-name>.',
    '2. Read only. Do not press buttons that change data; just list them.',
    '3. If probe reports that the whole window scrolls, add a rule to capture.css in project.yml that moves scrolling into an inner container. Then take a zoomed capture with --zoom and check by eye that the highlight ring sits exactly on its target. Do the same check even when the window does not scroll, and fix capture.css if the ring is off.',
    '4. Write site.md. Include: the list of screens (name, address, how to get there), the role and name of the main buttons and inputs on each screen, how to tell loading has finished, where new windows or dialogs appear, the buttons that change data, and whether you corrected zoom.',
    'If site.md already exists, do not replace it; change only what differs. Leave notes the user wrote as they are.',
    replyLanguage(),
  ].join('\n')
}
