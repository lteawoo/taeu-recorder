# 프로젝트와 장면 안내서

[English](guide.md)

장면을 쓰는 사람과 AI 에이전트가 읽는 문서다. 프로젝트 폴더의 구조, 장면에서 쓸 수 있는 동작, 화면을 살펴보고 결과를 확인하는 명령, 모양 설정을 다룬다.

아래 명령은 `tvr`로 적는다. 앱이 띄운 에이전트는 `tvr`를 그대로 쓸 수 있고, 소스에서 직접 쓸 때는 `node src/cli.ts`로 바꿔 읽는다.

## 두 단계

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

## Studio 편집과 복구

구성 목록에서 번호를 드래그하면 순서가 바뀐다. 항목을 우클릭해 복제할 수 있다. 복제한 장면은 같은 촬영본을 참조한다. 자막 카드의 복제 버튼은 0.4초 이상인 자막 구간을 반으로 나눠 같은 문구를 넣는다. 장면 촬영본에서 **현재 시각에 추가**를 누르면 재생 위치에 자막을 삽입한다.

**편집 구간 미리보기**는 원본 영상에 자르기와 배속을 적용하고 현재 자막 문구를 표시한다. 최종 스타일과 장면 전환은 합성 후 확인한다. 디자인 탭의 프레임 프리셋과 그룹별 설정은 실행 취소할 수 있다. 상단 키보드 아이콘으로 단축키를 확인한다.

Studio가 미저장 프로젝트 설정을 이 기기의 앱 또는 브라우저 저장소에 자동으로 보관한다. 다시 열면 복구 여부를 고를 수 있다. 편집한 내용은 **저장**을 누르거나 촬영·합성을 시작할 때 `project.yml`에 기록된다.

상단 **프로젝트 관리**에서 최근 프로젝트를 열거나 장면 파일과 촬영본을 검사한다. 프로젝트를 저장한 뒤 복제하면 같은 상위 폴더에 새 폴더가 생긴다. 프로젝트 설정, 장면, site, assets, 패키지 설정, 촬영 영상과 시점 정보를 복사한다. 로그인 상태, 숨김 하위 파일, 심볼릭 링크, 설치한 의존성, 캐시, 완성 영상은 제외한다.

## 장면 편집과 내보내기

구성 목록의 썸네일은 촬영본 중간의 한 프레임이다. 장면 속성에서 시작·종료 시각을 원본 초 단위로 입력하고 재생 배속을 0.25~4배로 설정한다. 장면 촬영본 탭은 원본을 보여 준다. 합성하면 선택한 구간에 맞춰 자막, 마크 기준 시각, 장면 전환과 SRT가 함께 조정된다. 예를 들어 아래 장면은 1초부터 5초까지를 2배속으로 재생해 2초가 된다.

```yaml
output: { width: 960, fps: 24, gifWidth: 480, gifFps: 10 }
timeline:
  - scene: search
    trimStart: 1
    trimEnd: 5
    playbackRate: 2
```

미리보기에서 장면이나 자막을 선택한 뒤 반복 버튼을 누르면 해당 구간을 반복 재생한다. 전체 화면은 Esc로 종료한다. 프로젝트 설정의 **자막 일괄 편집**에서 여러 자막을 수정하고 한 번에 적용하거나 실행 취소할 수 있다.

**내보내기 설정**에서 원본·제품 소개·가이드·경량을 선택하거나 MP4 너비와 프레임률, GIF 최대 너비와 프레임률을 지정한다. 합성은 MP4와 SRT를 만들고 GIF 버튼은 GIF도 함께 만든다. CLI의 `--gif-width`와 `--gif-fps`는 프로젝트 설정에 우선한다.

## Studio 미리보기의 초 단위 타임라인

**− / +**로 시간축을 확대·축소하고 배율을 클릭해 전체 구간으로 돌아간다. 좌우 패널과 타임라인 경계는 드래그로 조절하고 더블 클릭으로 초기화한다. 미리보기에서 스페이스로 재생·일시 정지하고 좌우 방향키로 0.1초, Shift와 함께 누르면 1초씩 이동한다.

**장면 촬영본**에서 자막 막대 가운데를 드래그하면 길이를 유지하며 이동한다. 막대 양끝은 장면 시작·끝과 마크에 맞춰진다. Alt(Option)를 누른 채 드래그하면 마크와 경계에 자동으로 붙지 않는다.

촬영한 장면에서 **장면 촬영본** 탭을 열면 초 눈금이나 마크를 눌러 이동하고, 자막 막대의 양 끝을 드래그해 0.1초 단위로 조정할 수 있다. 시작 시각이 마크 기준인 자막은 마크를 유지한 채 오프셋이 바뀐다. 프로젝트를 저장하면 `project.yml`에 반영된다.

**완성 영상** 탭의 **영상 타임라인**에는 마지막 합성에서 전환이 겹치는 구간이 표시된다. 영상 아래의 블록이나 왼쪽 구성 목록의 항목을 누르면 합성된 시작 시각으로 이동한다. 자막 막대 위에 포인터를 올리면 전문과 시작·끝 시각이 표시된다. 막대를 선택하면 자막 시작점으로 이동하고 타임라인에 길이도 표시된다. 원본 자막을 찾으면 속성에서 해당 카드를 연다. 자막 시간은 장면 촬영본에서 막대를 선택하고 양 끝을 드래그해 조정한다. MP4와 함께 `out/<이름>.timeline.json`이 생성된다. 기존 영상의 타임라인을 보려면 다시 합성한다.

## 알아둘 점

- 확대는 body에 transform을 거는 방식이라 창 자체가 스크롤되는 사이트에서는 어긋난다. `project.yml`의 `capture.css`로 스크롤을 안쪽 영역으로 옮긴다. body가 화면 가운데 좁게 놓인 사이트도 어긋날 수 있으니 `probe --zoom`으로 확인한다.
- 팝오버·자동완성 목록이 열려 있을 때는 확대하지 않는다. 위치 계산이 확대 배율만큼 어긋난다.
- 새 창(window.open)은 찍히지 않는다. 그 안의 조작은 `s.cut()`으로 잘라낸다.
- 브라우저는 설치된 Edge → Chrome → Playwright Chromium 순으로 찾는다. 직접 고르려면 `TVR_BROWSER`에 채널명(`chrome`, `msedge`, `chromium`)이나 실행 경로를 준다.
- ffmpeg는 같이 들어 있는 것을 쓴다. 다른 것을 쓰려면 `TVR_FFMPEG`에 경로를 준다.
