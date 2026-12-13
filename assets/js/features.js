/* =========================================================
   기능 구현 현황 — Help의 '기능별 개발 현황' 표가 이 목록을 씁니다.
   일반 화면에는 단계 번호 대신 '이용 가능 / 준비 중'만 보여 주고, 단계 번호(step)는 이 표와 DEVELOPMENT.md에서만 안내합니다.
   status: live(이용 가능) · symbolic(기호 기반으로 이용 가능) · synth(합성음으로 이용 가능) · soon(준비 중)
   ========================================================= */
export const FEATURES = [
  { name: '작업 공간 화면 (사이드바 · 패널 · 플레이어)', status: 'live', step: 1 },
  { name: 'MP3 · WAV 불러오기 · 실제 디코딩 · 재생', status: 'live', step: 2 },
  { name: 'MP3 · WAV 실제 파형 (확대 · 이동 · 클릭 이동)', status: 'live', step: 2 },
  { name: 'MIDI 해석 · 피아노롤 · 음표 정보', status: 'live', step: 2 },
  { name: 'MIDI 재생', status: 'synth', step: 2, note: '모든 악기를 같은 피아노 비슷한 합성음으로 재생' },
  { name: 'A-B 구간 선택 · 구간 재생 · 구간 반복', status: 'live', step: 2 },
  { name: '프로젝트 저장 · 다시 열기 · 새로고침 후 복원 (이 기기)', status: 'live', step: 2, note: '다른 기기와 동기화 안 됨' },
  { name: '예제 프로젝트 (자체 제작 음원 · MIDI)', status: 'live', step: 2 },
  { name: '코드 진행 분석 (로마숫자 · 화성 기능 · 조성 추정)', status: 'symbolic', step: 1, note: '코드 이름을 입력하면 분석. 음원 분석 아님' },
  { name: '코드별 연주 난이도 (피아노 · 기타)', status: 'symbolic', step: 1, note: '규칙 기반 추정 점수' },
  { name: '대리 코드 후보 · 되돌리기', status: 'symbolic', step: 1, note: '규칙표 기반' },
  { name: '코드 진행 미리듣기', status: 'synth', step: 1, note: '실제 악기 소리가 아닌 합성음' },
  { name: 'CHORD CHALLENGE 게임', status: 'live', step: 1 },
  { name: 'BPM · 조성 · 코드 · 음표 · 리듬 분석 (음원 기반)', status: 'soon', step: 3 },
  { name: '구간별 연주 난이도 (음원 · MIDI 기반)', status: 'soon', step: 4 },
  { name: '실력 맞춤 부분 편곡 · 편곡 결과 다운로드', status: 'soon', step: 5 },
  { name: '자연어 표현 요청 · AI 연주 코칭', status: 'soon', step: 6 },
  { name: '재생 속도 · 메트로놈 · 원곡/편곡 비교 · 연습 기록', status: 'soon', step: 7 },
  { name: '연주 녹음과 피드백', status: 'soon', step: 8 },
  { name: '계정 · 이용권 · 결제', status: 'soon', step: 9 }
];
