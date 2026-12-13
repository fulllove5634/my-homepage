# MeloMR

**Your Music. Your Expression.** — AI Music Analysis & Coaching Studio

음악을 분석하고, 내 실력에 맞게 편곡하고, 연주 표현까지 안내하는 음악 코칭 플랫폼입니다. 현재 **MeloMR 2.0**을 단계별로 개발하고 있습니다. 진행 상황과 기술 결정은 [DEVELOPMENT.md](DEVELOPMENT.md)에 기록합니다.

## 주소

| 페이지 | 주소 |
|---|---|
| MeloMR (2.0) | https://fulllove5634.github.io/my-homepage/ |
| 이전 홈페이지 (1.0) | https://fulllove5634.github.io/my-homepage/classic.html |
| CHORD CHALLENGE 게임 | https://fulllove5634.github.io/my-homepage/chord-challenge/ |

2.0 화면 이동은 `#/studio`, `#/analysis` 같은 주소를 씁니다. 예: `.../my-homepage/#/analysis`

## 지금 할 수 있는 것 (개발 중)

- MP3 · WAV · MIDI 파일 열기 (최대 100MB) — 파일은 **브라우저 안에서만** 처리되고 서버로 보내지 않습니다.
- 실제 파형 / MIDI 피아노롤 보기, 재생 · 위치 이동 · 확대, A-B 구간 선택과 구간 반복
- 프로젝트를 이 기기의 브라우저 저장소(IndexedDB)에 저장하고 Library에서 다시 열기 (다른 기기와 동기화되지 않음)
- 코드 이름으로 코드 진행 분석 · 대리 코드 · 미리듣기
- 음악 분석: MP3 · WAV는 빠르기 · 박 · 박자 · 조성 · 코드와 바뀌는 시점 · 음량 · 음표 밀도 · 반복 구조를 **추정**하고, MIDI는 실제 음표로 마디별 코드 · 음역 · 동시음 · 음정 도약 · 리듬 · 세기 · 트랙 · 손 구분을 **계산**합니다. 값마다 출처(실제 측정 · MIDI 계산 · 알고리즘 추정 · 사용자 입력 · 분석 불가)와 근거를 보여 주며, 분석도 브라우저 안에서만 합니다.
- 편곡 · AI 코칭 · 연습 기록은 **준비 중**입니다.

## 예제 파일

`examples/melomr-example.mp3`와 `examples/melomr-example.mid`는 MeloMR용으로 직접 작곡하고 합성한 8마디 피아노 소품입니다(외부 음원 · 샘플 사용 없음). `tools/make-examples.py`로 다시 만들 수 있습니다(Python 3, numpy, ffmpeg 필요).

## 내 컴퓨터에서 실행하기

2.0 앱은 JavaScript 모듈을 쓰기 때문에 `index.html`을 더블클릭하면 열리지 않습니다. 간단한 웹 서버로 여세요.

```bash
python3 -m http.server 8000
```

그다음 브라우저에서 `http://localhost:8000` 을 엽니다. (VS Code의 Live Server 확장도 됩니다.)

## 배포

`main` 브랜치에 반영되면 `.github/workflows/pages.yml`이 GitHub Pages에 자동 배포합니다. 개발은 `melomr-v2` 브랜치에서 진행합니다.

## 저작권 · 라이선스

- 글꼴: Pretendard, Inter, Playfair Display (SIL Open Font License 1.1)
- 첫 화면 배경 이미지(`studio.jpg`)는 AI로 생성한 이미지입니다.
- 이 저장소의 결제 · 고객센터 정보는 모두 가상이며, 실제 결제는 이루어지지 않습니다.
