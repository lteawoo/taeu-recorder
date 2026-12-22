# 개발 안내

[English](development.md)

소스에서 실행하고, 고치고, 설치 파일을 만드는 방법이다.

[제품 방향과 결정 이력](direction/README.md)

## 구성

```
src/              엔진. 촬영(record)·합성(render)과 살펴보기 명령. Node 24가 TypeScript를 그대로 실행한다
examples/hello/   서버 없이 도는 예제(가짜 상점)
test/             엔진 테스트
studio/           화면. Tauri 2(Rust) + React
  src/            화면 코드
  src-tauri/      창을 띄우고 파일·프로세스를 다루는 Rust 코드
  dev-bridge.ts   Tauri 없이 브라우저로 화면을 띄울 때 Rust 대신 같은 일을 하는 개발용 서버
  scripts/        설치 파일에 넣을 것을 모으는 스크립트
docs/             안내 문서
```

## 엔진

```bash
npm install                            # Node 24 이상
node src/cli.ts make examples/hello    # 예제를 찍고 합성한다 → examples/hello/out/hello.mp4
npm run typecheck
npm test
```

명령과 프로젝트 형식은 [guide.md](guide.ko.md)에 있다.

## 화면

```bash
cd studio
npm install
npm test            # 프로바이더 프로토콜 단위 테스트
npx tauri dev       # Rust 필요
```

Rust 없이 화면만 볼 때는 개발용 서버와 Vite를 같이 띄우고 `http://localhost:1420`을 연다.

```bash
node studio/dev-bridge.ts     # 127.0.0.1:1421
cd studio && npm run dev
```

소스에서 띄울 때 촬영·합성은 PATH의 `node`를, AI 탭은 PATH의 `claude`, `codex`, `agy`를 쓴다. 에이전트가 쓰는 `tvr` 명령은 `studio/shims/`에 있고, 앱(또는 개발용 서버)이 에이전트를 띄울 때 PATH 앞에 넣어 준다.

태그를 만들기 전에 [recorder-release-notes](../.agents/skills/recorder-release-notes/SKILL.md)로 `.github/release-notes/vX.Y.Z.md`를 작성하면 같은 버전의 배포 초안 상단에 한영 요약이 포함된다. 파일이 없어도 설치 안내와 체크섬은 생성된다.

GitHub Actions 워크플로는 `.github/workflows/`에 있다. `ci.yml`은 엔진 타입 검사·테스트, studio 테스트·빌드, Windows·macOS Rust `cargo test`를 실행하고, `release.yml`은 `v*` 태그에서 Windows(x64 NSIS)와 macOS(Apple Silicon·Intel DMG) 설치 파일을 빌드해 SHA-256 체크섬과 함께 Draft Release를 만든다. `homebrew-tap.yml`은 릴리즈가 공개(`published`)될 때 `lteawoo/homebrew-tap`의 `Casks/taeu-recorder.rb`를 자동 갱신한다(`lteawoo/homebrew-tap`의 `Contents: Read & write` 권한이 있는 `HOMEBREW_TAP_TOKEN` 시크릿 필요).

## 설치 파일 만들기

```bash
cd studio
npm install
npm run dist      # Windows → bundle/nsis/, macOS → bundle/dmg/
```

설치 파일에는 화면, Node 실행 파일, 엔진과 그 라이브러리(ffmpeg 포함), 예제가 들어간다.

- 설치본은 PC에 깔린 Node가 아니라 같이 넣은 Node로 엔진을 돌린다. 빌드한 PC의 Node가 그대로 들어가므로 Node 24 이상으로 빌드한다.
- 예제와 새 프로젝트의 기본 자리는 `문서/taeu-recorder/`다. 설치 폴더는 업데이트 때 덮어써지므로 작업물을 두지 않는다.
- Windows는 NSIS 설치 파일(`x64`), macOS는 DMG(`aarch64`·`x64`)를 만든다. Apple 서명 시크릿을 넣지 않으면 미서명 상태로 빌드된다.
- 같이 들어가는 ffmpeg는 GPL 빌드다. 외부에 배포할 때는 라이선스 고지를 함께 둔다.

## 버전

버전은 저장소 루트 `package.json`의 `version` 한 곳에서 관리한다. 화면에 보이는 버전과 설치 파일의 버전이 이 값을 따른다.
