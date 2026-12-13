/* =========================================================
   기능 구현 현황 (화면 곳곳의 "이용 가능 / 개발 예정" 표시와 도움말 표가 이 목록을 씁니다)
   status: live(이용 가능) · symbolic(기호 기반으로 이용 가능) · synth(합성음으로 이용 가능) · soon(개발 예정)
   단계가 끝날 때마다 여기의 status를 갱신합니다.
   ========================================================= */
export const FEATURES = [
  { name: '작업 공간 화면 (사이드바 · 패널 · 플레이어)', status: 'live', step: 1 },
  { name: '코드 진행 분석 (로마숫자 · 화성 기능 · 조성 추정)', status: 'symbolic', step: 1, note: '코드 이름을 입력하면 분석. 음원 분석 아님' },
  { name: '코드별 연주 난이도 (피아노 · 기타)', status: 'symbolic', step: 1, note: '규칙 기반 추정 점수' },
  { name: '대리 코드 후보', status: 'symbolic', step: 1, note: '규칙표 기반' },
  { name: '코드 진행 미리듣기', status: 'synth', step: 1, note: '실제 악기 소리가 아닌 합성음' },
  { name: 'CHORD CHALLENGE 게임', status: 'live', step: 1 },
  { name: 'MP3 · WAV · MIDI 열기와 재생', status: 'soon', step: 2 },
  { name: '실제 파형 · 피아노롤', status: 'soon', step: 2 },
  { name: '작업 기록 저장 (이 기기)', status: 'soon', step: 2 },
  { name: 'BPM · 조성 · 코드 · 음표 · 리듬 분석 (음원 기반)', status: 'soon', step: 3 },
  { name: '구간별 연주 난이도 (음원 · MIDI 기반)', status: 'soon', step: 4 },
  { name: '실력 맞춤 부분 편곡', status: 'soon', step: 5 },
  { name: '자연어 표현 요청 · AI 연주 코칭', status: 'soon', step: 6 },
  { name: '원곡 · 편곡 비교, 구간 반복, 속도 조절', status: 'soon', step: 7 },
  { name: '연주 녹음과 피드백', status: 'soon', step: 8 },
  { name: '계정 · 이용권 · 결제', status: 'soon', step: 9 },
  { name: '편곡 결과 다운로드', status: 'soon', step: 5 }
];
