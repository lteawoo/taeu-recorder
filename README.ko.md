<div align="center">
  <img src="studio/src-tauri/icons/128x128.png" width="96" alt="">
  <h1>taeu-recorder</h1>
  <p><b>AI와 함께 제품 데모 영상을 만드세요.</b></p>
  <p>원하는 장면을 설명하면 AI가 브라우저를 조작해 촬영합니다. 화면이 바뀌면 해당 장면만 다시 찍고, 자막과 디자인은 재촬영 없이 수정하세요.</p>
  <p>
    <a href="https://github.com/lteawoo/taeu-recorder/releases/latest"><img src="https://img.shields.io/github/v/release/lteawoo/taeu-recorder" alt="Latest release"></a>
    <a href="https://github.com/lteawoo/taeu-recorder/actions/workflows/ci.yml"><img src="https://github.com/lteawoo/taeu-recorder/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="https://github.com/lteawoo/taeu-recorder/releases"><img src="https://img.shields.io/github/downloads/lteawoo/taeu-recorder/total" alt="Downloads"></a>
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue" alt="Platform: Windows | macOS">
    <a href="LICENSE"><img src="https://img.shields.io/github/license/lteawoo/taeu-recorder" alt="License"></a>
  </p>
  <p>
    <a href="https://recorder.taeu.dev/ko/">공식 홈페이지</a> ·
    <a href="https://recorder.taeu.dev/ko/download/">다운로드</a> ·
    <a href="https://recorder.taeu.dev/ko/guide/">사용자 가이드</a> ·
    <a href="https://recorder.taeu.dev/ko/faq/">FAQ</a>
  </p>
  <p>
    <a href="#설치">설치</a> ·
    <a href="#빠른-시작">빠른 시작</a> ·
    <a href="docs/guide.ko.md">Studio 상세 안내</a> ·
    <a href="docs/development.ko.md">개발</a> ·
    <a href="README.md">English</a>
  </p>
</div>

![예제 영상: 검색창을 확대해 입력하고, 상품을 담고, 주문하는 장면에 자막과 표기가 얹혀 있다](docs/images/demo.ko.gif)

장면마다 클릭, 입력, 확대 같은 동작을 대본으로 저장합니다. 사이트가 바뀌면 해당 장면의 대본을 고쳐 다시 찍을 수 있습니다.

## 왜 taeu-recorder인가요?

- **재촬영 지옥 탈출**: 일반 화면 녹화 툴은 UI가 바뀌면 처음부터 다시 찍어야 합니다. `taeu-recorder`는 장면이 대본(코드)이므로 바뀐 장면만 고쳐서 다시 촬영하면 됩니다.
- **2-Pass 편집**: 자막·표지·섹션 표기·테마는 촬영본 위에 별도로 합성합니다. 문구나 디자인을 고칠 때는 재촬영 없이 바로 다시 내보낼 수 있습니다.
- **AI 연동 · 로컬 · 오픈소스**: Claude Code, Codex, Antigravity CLI가 사이트를 살펴보고 장면 대본을 작성·시험 촬영해 줍니다. Windows와 macOS에서 무료로 로컬 실행됩니다.

## 기능

- **영상 편집**에서 장면을 나누고 구간을 삭제하거나 자막을 더블클릭해 수정합니다. AI가 저장한 변경도 반영됩니다.
- **AI 검토**로 시나리오를 짜고 재생 위치를 지정해 수정을 요청합니다. 변경 내역에서 파일별로 비교하고 복원할 수 있습니다.
- **후편집**으로 촬영본을 확대하거나 가리고 주석과 브랜드 표지를 추가합니다. 언어별 자막과 세로 영상도 만들 수 있습니다.
- **프로젝트 관리**에서 패키지와 템플릿을 만들고 전체 또는 구간별 내보내기를 대기열에 넣습니다.

- **촬영** 중에는 포인터 이동, 클릭 물결, 입력칸 확대와 강조 테두리가 보입니다. AI에게 사이트 탐색과 대본 작성을 맡길 수도 있습니다.
- **구성 목록**에서 표지와 장면을 배치하고, 장면별로 쓸 구간과 배속을 정합니다.
- **타임라인**에서 자막의 시작과 끝을 확인하고 장면 촬영본 위에서 시간을 조절합니다.
- **디자인**에서 프레임과 자막, 표지 스타일을 미리 봅니다. AI가 제안한 문구나 디자인 중 원하는 것만 적용할 수 있습니다.
- **합성**하면 MP4 영상과 SRT 자막이 만들어집니다. GIF도 내보낼 수 있습니다.

![왼쪽 구성 목록, 중앙 완성 영상과 하단 영상 타임라인, 오른쪽 자막 속성](docs/images/studio.ko.png)

## 설치

### 요구 사항

- Windows 10 또는 11(x64)이나 macOS(Apple Silicon · Intel).
- Microsoft Edge나 Google Chrome. 촬영에 씁니다.
- AI로 장면을 작성하거나 수정하려면 Claude Code, Codex, Antigravity CLI 중 하나에 로그인하세요. 예제 촬영과 편집, 합성은 AI 로그인 없이 가능합니다.

### 내려받기

macOS에서는 Homebrew로 바로 설치할 수 있습니다(Apple Silicon · Intel 자동 선택, 미서명 앱이 바로 열리도록 설치 중 `com.apple.quarantine` 속성을 제거합니다).

```bash
brew install --cask lteawoo/tap/taeu-recorder
```

또는 [Releases](https://github.com/lteawoo/taeu-recorder/releases/latest)에서 설치 파일을 내려받습니다. 직접 만들려면 다음과 같이 합니다(Node 24와 Rust 필요).

```bash
git clone https://github.com/lteawoo/taeu-recorder.git
cd taeu-recorder/studio
npm install
npm run dist      # Windows → bundle/nsis/*_x64-setup.exe, macOS → bundle/dmg/*_<arch>.dmg
```

설치본은 Node와 FFmpeg를 포함합니다. 배포자 인증서로 서명하지 않은 설치본은 운영체제에서 경고할 수 있습니다. 공식 릴리스의 SHA-256과 다운로드 파일의 체크섬을 비교하세요.

### 이전 버전에서 업데이트

v1.5.0부터 Windows 설치 파일이나 macOS DMG로 직접 설치한 앱은 시작할 때 GitHub에서 새 버전을 확인합니다. macOS에서는 앱을 응용 프로그램 폴더로 옮겨 주세요. 편집 내용을 저장하고 촬영이나 내보내기가 끝나면 우측 하단의 **업데이트 후 재시작**을 누르세요. 앱이 서명을 확인하고 설치한 뒤 마지막 프로젝트를 다시 엽니다. **나중에**를 누르면 다음 실행 때 다시 확인합니다. v1.4.2 이하에서는 첫 업데이트를 직접 설치하세요.

프로젝트 폴더를 백업하고 앱을 종료합니다. Windows에서는 새 설치 파일을 실행하고, macOS에서는 응용 프로그램의 앱을 교체합니다. Homebrew로 설치했다면 `brew upgrade --cask lteawoo/tap/taeu-recorder`를 사용합니다. 기존 촬영본을 다시 사용할 수 있습니다. 새 편집 기능을 사용한 프로젝트는 이전 버전에서 열리지 않을 수 있으므로 원본을 보관하세요.

## 빠른 시작

### 예제 상점으로 첫 영상 만들기

1. 시작 화면에서 **예제 열어 보기**를 누릅니다. 다른 프로젝트가 열려 있으면 오른쪽 위 **프로젝트 관리 → 예제 열어 보기**를 선택합니다. 이전에 열었던 예제는 편집한 상태로 다시 열립니다.
2. **전체 촬영**을 누릅니다. **촬영 완료**가 뜨면 왼쪽 구성 목록에서 `search`를 고르고 **영상 편집**을 열어 검색 과정을 확인합니다.
3. **내보내기**를 엽니다. **전체 영상**을 선택하고 **내보내기**를 누릅니다. 완료되면 창을 닫고 상단 **내보내기** 옆 화살표에서 **마지막 완성본 보기**를 엽니다. 검색과 주문 장면 사이에 표지가 들어가고 영상 아래에 자막 트랙이 보입니다.
4. 자막 막대를 누르면 해당 시각으로 이동합니다. 오른쪽 **속성**에서 문구를 바꾸고 MP4와 자막을 다시 내보냅니다.
5. 완성 영상을 우클릭하고 **파일 위치 열기**를 선택합니다. 한국어 예제의 영상과 자막은 `out/hello-ko.mp4`와 `out/hello-ko.srt`입니다.

![시작 화면에서 예제 열어 보기, 새 프로젝트, 프로젝트 열기 중 하나를 선택합니다](docs/images/welcome.ko.png)

[Studio 편집 안내](docs/guide.ko.md#studio)에서 자막 시간 조정, 장면 자르기, 내보내기와 복구 방법을 확인하세요.

### 내 사이트를 AI와 촬영하기

1. **새 프로젝트**에서 프로젝트 이름과 사이트 주소를 입력합니다. 실제 데이터를 바꾸는 동작에는 테스트 계정을 사용하세요.
2. **준비** 탭에서 필요한 경우 브라우저로 직접 로그인한 뒤 **AI로 살펴보기**를 누릅니다.
3. **AI** 탭에서 **살펴보기·촬영까지 맡기기**를 선택하고 장면을 요청합니다. 촬영본을 확인한 뒤 **내보내기**로 MP4와 자막을 만듭니다.

   > 할 일 입력칸을 확대해서 "장보기"를 추가하고, 첫 번째 할 일을 완료로 표시해 줘. 자막도 달아 줘.

## 동작 방식

| 단계 | 담는 것 | 바꾸면 |
|---|---|---|
| 촬영 | 화면 조작, 포인터, 클릭 물결, 확대, 강조 | 그 장면만 다시 찍습니다 |
| 합성 | 표지, 화면 표기, 자막과 그 모양 | 다시 찍지 않고 합성만 합니다 |

프로젝트 폴더에는 `project.yml`(타임라인, 자막, 모양)과 `scenes/*.ts`(화면에서 일어나는 일)가 있습니다. AI는 몇 개의 엔진 명령으로 일합니다. 화면을 살펴보고, 장면을 찍고, 찍은 영상에서 프레임을 뽑아 자기 작업을 확인합니다. 프로젝트 형식과 장면에서 쓸 수 있는 동작, 명령은 [안내서](docs/guide.ko.md)에 있습니다.

![디자인 탭: 찍어 둔 장면 위에 자막과 표기를 미리 보고 오른쪽에서 값을 고친다](docs/images/design.ko.png)

## 보안과 개인 정보

- **실제로 눌립니다.** 촬영은 진짜 브라우저를 조작합니다. 주문, 제출, 삭제 버튼은 그대로 실행되므로 테스트 계정이나 개발 환경에서 찍습니다.
- **AI가 쓴 코드가 내 PC에서 실행됩니다.** 장면은 코드이고, 촬영은 그것을 로그인된 브라우저로 실행합니다. Claude Code와 Antigravity는 살펴보기·촬영 모드에서 엔진 명령(`tvr`)만 허용하고 파일만 고치기 모드에서는 셸 명령을 차단합니다. Codex는 `workspace-write` 샌드박스로 실행되며 셸 명령을 `tvr`만으로 제한하지 못합니다. 제한일 뿐 완전한 격리는 아닙니다.
- **수집하지 않습니다.** taeu-recorder는 아무것도 모으지 않습니다. 통신하는 곳은 찍는 사이트, 고른 AI CLI(Claude Code·Codex·Antigravity)의 본인 계정, 업데이트를 확인할 때의 GitHub뿐입니다.
- **로그인 상태는 프로젝트 안에 있습니다.** 저장한 로그인 상태는 프로젝트의 `.auth/` 폴더에 있습니다. 이 폴더는 남에게 주지 않습니다.
- **AI 비용은 본인 계정에 청구됩니다.** 선택한 CLI가 비용을 알려 주면 대화마다 지금까지 든 비용이 보입니다.

## 한계

- 자동 조작을 막는 사이트(캡차, 봇 차단)는 찍히지 않을 수 있습니다.
- 새 창으로 넘어가는 동작은 찍히지 않습니다. 그 구간은 잘라내거나 버튼만 보여 줍니다.

## 문서

- [프로젝트와 장면 안내서](docs/guide.ko.md): 프로젝트 폴더, 장면 동작, 명령, 모양
- [개발](docs/development.ko.md): 소스에서 실행하기, 설치 파일 만들기

## 라이선스

[AGPL-3.0](LICENSE). Copyright © 2026 taeu.

taeu-recorder는 누구나 쓰고, 고치고, 나눌 수 있습니다. 고친 버전을 배포하거나 네트워크 서비스로 제공하면 그 소스를 같은 라이선스로 공개해야 합니다. 만든 영상과 사용자의 프로젝트(대본과 장면)는 사용자의 것이며 이 라이선스의 대상이 아닙니다.

## 감사의 말

[Tauri](https://tauri.app), [Playwright](https://playwright.dev), [FFmpeg](https://ffmpeg.org), [Node.js](https://nodejs.org)로 만들었습니다. 각 라이선스는 앱의 **설정 → 정보**와 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에서 볼 수 있습니다.
