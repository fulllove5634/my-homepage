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
