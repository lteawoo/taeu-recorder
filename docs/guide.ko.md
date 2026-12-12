# 프로젝트와 장면 안내서

[English](guide.md)

[첫 영상 만들기](../README.ko.md#빠른-시작) · [Studio](#studio) · [촬영과 합성 명령](#두-단계) · [프로젝트 폴더](#프로젝트-폴더) · [장면 파일](#장면-파일) · [모양](#모양-theme)

## Studio

| 할 일 | 어디에서 어떻게 |
|---|---|
| 영상 순서 바꾸기 | 왼쪽 **구성 목록**에서 항목 번호를 드래그한다. 우클릭으로 장면을 복제하면 두 항목이 같은 촬영본을 사용한다. |
| 완성본에서 위치 찾기 | **완성 영상**에서 왼쪽 항목이나 아래 **영상 타임라인**의 블록을 누른다. 마지막으로 합성한 영상의 해당 위치로 이동한다. |
| 자막 시간 확인하기 | 자막 막대에 포인터를 올리면 문구와 시작·종료 시각이 보인다. 누르면 시작점으로 이동하고 길이가 표시된다. 원본과 연결된 자막은 **속성**에서 편집할 수 있다. |
| 자막 시간 바꾸기 | 구성 목록에서 장면을 고르고 **장면 촬영본**을 연다. 자막 막대의 가운데를 끌어 옮기거나 양 끝을 끌어 길이를 바꾼다. |
| 스타일 바꾸기 | **디자인**에서 프레임과 자막, 표지의 모양을 미리 본다. 최종 스타일과 장면 전환은 다시 합성해 확인한다. |

### 합성 전 편집

**편집 미리보기**를 열고 재생하면 촬영을 마친 장면과 표지를 이어서 볼 수 있다. AI가 파일을 고치거나 촬영본이 도착하면 같은 탭에서 갱신한다. 촬영하지 않았거나 재생할 구간이 없는 항목은 제외한 개수를 표시한다. 전환 효과는 미리보기에서 간략하게 표현하므로 정확한 모양은 **완성 영상**에서 확인한다.

- 눈금에서 장면 안쪽을 누르고 **분할**을 누른다. 일부를 빼려면 **구간 표시**를 누른 뒤 같은 장면의 다른 시각으로 이동해 **구간 삭제**를 누른다. 원본 촬영본은 유지한다.
- 분할한 뒤쪽 장면은 앞 장면과 겹치지 않도록 `cutBefore: true`로 저장한다. **속성**에서 해제하면 프로젝트의 장면 전환을 적용한다. 이 필드가 있는 프로젝트는 v0.7.0 이상에서 연다.
- 영상 위 자막을 더블 클릭하거나 자막 막대를 누른 뒤 문구를 고치고 **적용**을 누른다.
- 구성 목록에서 **여러 항목 선택**을 켜고 행을 선택한 뒤 **복사**를 누른다. 다중 선택을 끄고 삽입 기준 행을 선택하면 **붙여넣기**로 그 아래에 원래 순서대로 넣을 수 있다. 복사한 항목은 현재 프로젝트에서만 쓴다. 붙여넣기 전체를 한 번에 실행 취소할 수 있다.

### 자막과 재생 위치

초 눈금이나 마크를 누르면 그 위치로 이동한다. 마크는 대본에 이름을 붙여 둔 시점이다. **장면 촬영본**에서 자막 양 끝은 0.1초 단위로 움직이고, 장면 경계와 마크 근처에서 자동으로 붙는다. Alt(macOS에서는 Option)를 누른 채 끌면 자동 맞춤을 끈다. 시작점이 마크 기준이면 마크를 유지하고 시간 차이만 바뀐다.

**현재 시각에 추가**로 재생 위치에 자막을 넣는다. 0.4초 이상인 자막을 복제하면 구간을 반으로 나눠 같은 문구를 넣는다. 여러 문구는 **프로젝트 설정 → 자막 일괄 편집**에서 한 번에 적용하고 한 번에 실행 취소할 수 있다.

### 재생과 화면 조절

**− / +**로 시간축을 확대·축소하고 배율을 클릭해 전체 구간으로 돌아간다. 좌우 패널과 타임라인 경계는 드래그로 조절하고 더블 클릭으로 초기화한다. 미리보기에서 스페이스로 재생·일시 정지하고 좌우 방향키로 0.1초, Shift와 함께 누르면 1초씩 이동한다.

장면이나 자막을 고르고 반복 버튼을 누르면 그 구간이 반복된다. Esc로 전체 화면을 종료한다. 상단 키보드 아이콘을 누르면 단축키가 보인다.

**편집 구간 미리보기**로 자르기와 배속을 적용한 장면에 현재 자막을 띄워 본다.

### 장면 편집과 내보내기

구성 목록의 썸네일은 촬영본 중간의 한 프레임이다. 장면 속성에서 시작·종료 시각을 원본 초 단위로 입력하고 재생 배속을 0.25~4배로 설정한다. 장면 촬영본 탭은 원본을 보여 준다. 합성하면 선택한 구간에 맞춰 자막, 마크 기준 시각, 장면 전환과 SRT가 함께 조정된다. 예를 들어 아래 장면은 1초부터 5초까지를 2배속으로 재생해 2초가 된다.

```yaml
output: { width: 960, fps: 24, gifWidth: 480, gifFps: 10 }
timeline:
  - scene: search
    trimStart: 1
    trimEnd: 5
    playbackRate: 2
```

**내보내기 설정**에서 원본·제품 소개·가이드·경량을 선택하거나 MP4 너비와 프레임률, GIF 최대 너비와 프레임률을 지정한다. 합성은 MP4와 SRT를 만들고 GIF 버튼은 GIF도 함께 만든다. CLI의 `--gif-width`와 `--gif-fps`는 프로젝트 설정에 우선한다.

| 프리셋 | MP4 너비 / 초당 프레임 | GIF 최대 너비 / 초당 프레임 |
|---|---|---|
| 원본 | 프로젝트 설정 | 960 / 15 |
| 제품 소개 | 1920 / 30 | 960 / 15 |
| 가이드 | 1280 / 30 | 800 / 12 |
| 경량 | 960 / 24 | 480 / 10 |

**프로젝트 설정**에서 직접 입력할 때 MP4 너비는 120~7680px 사이의 짝수, 프레임률은 1~120fps다. GIF 최대 너비는 120~3840px, 프레임률은 1~60fps다. 결과 파일은 프로젝트의 `out/`에 생긴다.

### 저장과 문제 해결

- **변경을 되돌리려면** 같은 편집 세션에서 최대 100단계까지 실행 취소할 수 있다. 디자인 프리셋 변경도 포함한다.
- **촬영본이 없으면** 상단 **프로젝트 관리 → 파일 검사**에서 누락된 파일을 확인한다. 장면 파일(`scenes/*.ts`)이 빠졌으면 복구하고, 촬영본만 없으면 해당 장면을 선택해 촬영한다.
- **완성 영상에 변경이 안 보이면** 다시 합성한다. 이전 버전에서 만든 영상도 다시 합성하면 MP4 옆에 `out/<이름>.timeline.json`이 생기고 전환이 겹치는 구간까지 표시된다.

Studio가 미저장 프로젝트 설정을 이 기기의 앱 또는 브라우저 저장소에 자동으로 보관한다. 다시 열면 복구 여부를 고를 수 있다. 편집한 내용은 **저장**을 누르거나 촬영·합성을 시작할 때 `project.yml`에 기록된다.

상단 **프로젝트 관리**에서 최근 프로젝트를 열거나 장면 파일과 촬영본을 검사한다. 프로젝트를 저장한 뒤 복제하면 같은 상위 폴더에 새 폴더가 생긴다. 프로젝트 설정, 장면, site, assets, 패키지 설정, 촬영 영상과 시점 정보를 복사한다. 루트의 `session.ts`와 `site.md`, 로그인 상태, 숨김 하위 파일, 심볼릭 링크, 설치한 의존성, 캐시, 완성 영상은 제외한다.

## 두 단계

아래 명령은 `tvr`로 적는다. 앱이 띄운 에이전트는 `tvr`를 그대로 쓸 수 있고, 소스에서 직접 쓸 때는 `node src/cli.ts`로 바꿔 읽는다.

| 단계 | 담는 것 | 바꾸면 |
|---|---|---|
| 촬영 `record` | 화면 조작, 포인터, 클릭 물결, 확대, 강조 | 그 장면만 다시 찍는다 |
| 합성 `render` | 표지, 좌측 위 표기, 자막 | 다시 찍지 않고 다시 합성만 한다 |

포인터·확대·강조는 화면 위치에 묶여 있어 촬영 때 넣고, 표지·표기·자막은 찍어 둔 장면 위에 나중에 얹는다.

```bash
tvr make <project>             # 전부 찍고 한 편으로 만든다 → <project>/out/<이름>.mp4
tvr record <project> <장면>    # 그 장면만 다시 찍는다
tvr render <project>           # 자막·표지를 고친 뒤 다시 합성만 한다
tvr render <project> --gif     # 2-pass 팔레트 GIF도 함께 만든다 → <project>/out/<이름>.gif
```

`record`에 `--headed`를 주면 브라우저 창을 띄우고, `--speed 1.2`를 주면 이동·확대·대기·타이핑이 그만큼 빨라진다.

## 프로젝트 폴더

```
project.yml      타임라인(표지와 장면의 순서), 장면별 좌측 위 표기와 자막, 모양(theme)
scenes/<이름>.ts  장면 동작. prepare(녹화 밖 준비) → run(녹화) → cleanup(녹화 밖 정리)
session.ts       (선택) 촬영 세션을 열 때 한 번 도는 준비. 로그인 등
site.md          (선택) 사이트 노트. 화면 구조와 주의할 점
.takes/          찍어 둔 장면 영상과 시점 기록 (git 제외)
out/             완성 영상(.mp4)과 자막 파일(.srt) (git 제외)
.auth/           `login`이 남긴 로그인 상태 (git 제외. 남에게 주지 않는다)
.probe/          `probe`가 남긴 캡처와 요소 목록 (git 제외)
```

`project.yml`의 뼈대:

```yaml
name: my-video                 # 완성 영상 파일 이름
site: https://example.com      # 찍을 사이트의 시작 주소
systems:
  상점: '#7dd3fc'              # 좌측 위 표기의 시스템별 칩 색
timeline:
  - cover: { title: 제목, sub: 부제, seconds: 2 }
  - scene: search              # scenes/search.ts
    section: [상점, 상품 찾기]  # 좌측 위 표기: [시스템, 기능]
    captions:
      - { at: start, text: 필요한 물건을 검색합니다 }
      - { at: results, text: 맞는 상품을 골라 담습니다 }
```

자막은 장면이 `s.mark('이름')`으로 남긴 시점에 건다. `at: start`·`at: end`·초 단위 숫자도 되고, `until`로 끝 시점을, `offset`으로 앞뒤 보정을 주며, 개별 자막에 `position`(`bottom`, `bottom-left`, `bottom-right`, `top`, `top-left`, `top-right`)을 적으면 그 자막만 위치를 바꿀 수 있다.

## 장면 파일

```ts
import type { Scene } from '<엔진 폴더>/src/index.ts'

export default {
  // 녹화되지 않는다. 이 장면만 다시 찍어도 되도록 시작 화면을 스스로 만든다
  async prepare({ page }) {
    await page.goto('https://example.com')
  },
  // 여기 적힌 동작이 녹화된다
  async run(s) {
    const q = s.page.getByRole('textbox', { name: '검색' })
    await s.click(q)
    await s.zoom(q, 1.7, { spot: q })
    await s.type(q, '마우스', 140)
    await s.zoomOut()
    s.mark('results')
    await s.wait(900)
  },
} satisfies Scene
```

`run`이 받는 `s`로 할 수 있는 것:

| 동작 | 하는 일 |
|---|---|
| `s.page` | Playwright의 page. 요소는 `getByRole`·`getByLabel`처럼 화면에 보이는 역할과 이름으로 찾는다 |
| `s.wait(ms)` | 그대로 보여 주며 기다린다 |
| `s.point(target)` | 포인터를 요소로 옮긴다 |
| `s.click(target)` | 포인터를 옮기고 클릭 물결과 함께 누른다 |
| `s.press(target)` | 포인터를 옮기지 않고 그 자리에서 누른다 |
| `s.type(target, 글, 지연)` | 한 글자씩 입력한다 |
| `s.keys(글)` | 지금 포커스에 글자를 친다. Enter나 Tab 같은 키는 `s.page.keyboard.press('Enter')`로 누른다 |
| `s.zoom(target, 배율, { spot, also, pad, tag })` | 요소를 확대한다. `spot`을 주면 그 요소에 강조 테두리와 바깥 음영을 건다 |
| `s.zoomOut()` | 확대를 푼다 |
| `s.spot(target, { hold, tag, pad })` | 확대 없이 강조만 한다. `tag`는 테두리에 붙는 짧은 꼬리표 |
| `s.spotOff()` | 강조를 지운다 |
| `s.scrollTo(target)` | 요소가 보이게 부드럽게 스크롤한다 |
| `s.go(주소)` | 다른 주소로 간다 |
| `s.mark('이름')` | 지금 시점에 이름을 붙인다. 자막이 이 이름으로 시작·끝을 잡는다 |
| `s.cut(async () => { … })` | 녹화를 멈춘 채 기다릴 일을 한다. 그 시간은 영상에서 빠진다(로딩, 새 창 등) |
| `s.store` | 장면 사이에 넘길 값을 담는 객체. `.takes/store.json`에 남는다 |

## 사이트 살펴보기와 결과 확인

처음 찍는 사이트는 로그인 상태를 남기고 화면을 살펴본 뒤 장면을 쓴다.

```bash
tvr login <project> [주소]     # 창이 뜬다. 직접 로그인하고 창을 닫으면 .auth/state.json에 남는다
tvr probe <project> [주소]     # 주소·스크롤 구조·요소 목록(역할과 이름)을 출력하고 .probe/shot.png를 남긴다
tvr probe <project> --do "click=role=button[name=\"검색\"]" --zoom "#q" --save search
tvr frames <project> <장면>    # 찍어 둔 장면을 일정 간격으로 뽑아 한 장(.takes/<장면>/frames.png)에 모은다
tvr frames <project> <장면> --at 3.5   # 그 시각의 원본 크기 한 장
tvr doctor                     # 촬영용 브라우저와 ffmpeg가 갖춰졌는지 본다
```

- 주소를 생략하면 `project.yml`의 `site`를 연다.
- `probe`는 촬영과 같은 조건(로그인 상태, `capture.css`, `session.ts`)으로 화면을 연다. `--do`는 적은 순서대로 실행하고(`goto=` `click=` `hover=` `fill=<selector>::<글>` `press=` `wait=`), 실패하면 그 시점의 화면을 남긴 채 종료 코드 1로 끝난다.
- `--zoom`은 그 요소를 확대한 화면(`.probe/zoom.png`)을 남긴다. 강조 테두리가 대상에서 벗어나 있으면 `capture.css`를 고쳐야 한다.
- `--save 이름`은 캡처와 요소 목록을 `.probe/screens/`에 그 이름으로도 남긴다.
- 촬영이 실패하면 그 장면 폴더에 `failed.png`와 요소 목록 `failed.yml`이 남는다.

사이트에 대해 알아낸 것은 프로젝트 폴더의 `site.md`에 적어 둔다(화면과 주소, 버튼을 찾는 이름, 로딩이 끝났다는 신호, 새 창이 뜨는 곳, 누르면 데이터가 바뀌는 버튼). 장면을 쓰는 사람이나 에이전트는 이것부터 읽는다.

## 모양 (theme)

자막·좌측 위 표기·표지의 모양은 `project.yml`의 `theme`에 적는다. 적지 않은 값은 기본값(어두운 바탕)이고, 전체 목록과 기본값은 `src/theme.ts`에 있다. 합성 때 얹는 것이라 고친 뒤 `render`만 다시 하면 된다.

```yaml
theme:
  text: '#f8fafc'              # 글자 색. 색은 #rrggbb
  surface: '#0a0e16'           # 자막·표기 바탕 색
  caption:
    layout: overlay            # overlay(화면 위 겹침) 또는 bar(하단/상단 전용 영역 프레임)
    position: bottom           # bottom 또는 top
    align: center              # center, left, right
    text: '#f8fafc'            # 자막 전용 글자 색 (생략 시 공통 text 색)
    background: '#0a0e16'      # 자막 전용 바탕 색 (생략 시 공통 surface 색)
    margin: 56
    size: 28
    opacity: 0.92              # 0이면 배경 상자 없이 그림자 있는 글자만 표시
    radius: 18
    barHeight: 120             # layout: bar일 때 전용 영역 높이
    barBackground: '#0a0e16'   # layout: bar일 때 프레임·바 바탕 색 (생략 시 cover.background)
  section: { corner: top-left, size: 24 }      # 좌측 위 표기. corner로 다른 모서리에 둘 수 있다
  cover: { align: center, glowA: '#38bdf8', glowB: '#34d399', titleSize: 76 }
  transition: { cover: 0.45, caption: 0.3, section: 0.25 }   # 나타나고 사라지는 시간(초)
  effects: { pointerSize: 34, pointerFill: '#111111', pointerStroke: '#ffffff', rippleColor: '#2563eb', spotColor: '#60a5fa', dimOpacity: 0.5 }
```

`effects`는 촬영(`record`) 중 화면에 그려지는 포인터·클릭 물결·강조 테두리 모양이므로 바꾼 뒤 장면을 다시 찍어야 반영된다.

장면 사이에 전환을 넣으려면 `transition.scene`에 겹칠 시간(최대 3초)을 적습니다. 기본값은 0초입니다. `sceneStyle`은 `fade`, `dissolve`, `fadeblack`, `slideleft`, `smoothleft`, `wipeleft` 중 하나입니다.

`frame.style`을 `window` 또는 `browser`로 설정하면 기존 촬영본을 배경과 둥근 창 안에 합성합니다. `browser`에서는 `chromeTitle`에 제목이나 주소를 적을 수 있습니다. Studio의 디자인 탭에서 프레임과 자막 배치를 확인하고 `tvr render <프로젝트>`로 반영합니다.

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

## 알아둘 점

- 확대는 body에 transform을 거는 방식이라 창 자체가 스크롤되는 사이트에서는 어긋난다. `project.yml`의 `capture.css`로 스크롤을 안쪽 영역으로 옮긴다. body가 화면 가운데 좁게 놓인 사이트도 어긋날 수 있으니 `probe --zoom`으로 확인한다.
- 팝오버·자동완성 목록이 열려 있을 때는 확대하지 않는다. 위치 계산이 확대 배율만큼 어긋난다.
- 새 창(window.open)은 찍히지 않는다. 그 안의 조작은 `s.cut()`으로 잘라낸다.
- 브라우저는 설치된 Edge → Chrome → Playwright Chromium 순으로 찾는다. 직접 고르려면 `TVR_BROWSER`에 채널명(`chrome`, `msedge`, `chromium`)이나 실행 경로를 준다.
- ffmpeg는 같이 들어 있는 것을 쓴다. 다른 것을 쓰려면 `TVR_FFMPEG`에 경로를 준다.

## AI 수정 내용 검토

편집 미리보기나 촬영본에서 장면을 일시 정지하고 **이 위치에서 AI에 요청**을 누르세요. 타임라인 항목과 촬영 원본의 재생 시간이 요청에 들어갑니다. 대상이 바뀌면 위치를 다시 지정하세요. AI가 파일을 수정하기 전에 스튜디오가 스냅샷을 저장합니다. 상단 **프로젝트 변경 내역**에서 저장된 파일을 비교하거나 스냅샷을 만들고 선택한 파일을 복원할 수 있습니다. 스냅샷 이후 추가한 파일을 선택하면 복원 시 삭제됩니다. 복원 직전 상태는 자동으로 백업됩니다. 비교 도중 파일이 바뀌면 변경 내역을 다시 여세요.

`.studio/snapshots`에는 project.yml, 장면 스크립트, session.ts와 site.md의 사본이 남습니다. 이 파일에 비밀 정보를 적지 마세요. 촬영본, 인증 저장소와 대화 기록은 제외됩니다. 작업 결과는 앱에 표시됩니다. 지원 환경에서는 변경 내역에서 백그라운드 작업 알림을 켤 수 있습니다.
