/* =========================================================
   기능 구현 현황 — Help의 '기능별 개발 현황' 표가 이 목록을 씁니다.
   일반 화면에는 단계 번호 대신 '이용 가능 / 준비 중'만 보여 주고, 단계 번호(step)는 이 표와 DEVELOPMENT.md에서만 안내합니다.
   status: live(이용 가능) · symbolic(기호 기반으로 이용 가능) · synth(합성음으로 이용 가능) · soon(준비 중)
   ========================================================= */
export const FEATURES = [
  { name: 'MP3 · WAV · MIDI 불러오기 · 파형 · 피아노롤 · 재생', status: 'live', step: 2 },
  { name: 'MIDI 재생', status: 'synth', step: 2, note: '모든 악기를 같은 피아노 비슷한 합성음으로 재생' },
  { name: 'A-B 구간 선택 · 구간 반복', status: 'live', step: 2 },
  { name: '프로젝트 저장 · 다시 열기 (이 기기)', status: 'live', step: 2, note: '다른 기기와 동기화 안 됨' },
  { name: '음악 분석 (BPM · 조성 · 코드 · 구조)', status: 'live', step: 3, note: 'MIDI는 음표 기반 계산, MP3 · WAV는 추정값' },
  { name: '개인 맞춤형 난이도 (음악 난이도 · 체감 난이도 · 마디별)', status: 'live', step: 4 },
  { name: '맞춤형 부분 편곡 · 편곡 전후 비교 · MIDI 다운로드', status: 'live', step: 5, note: 'MIDI만 실제 편곡. MP3 · WAV는 코드 간소화 제안만' },
  { name: 'AI Coach (규칙 기반 개인 맞춤형 코칭 · 연습 계획)', status: 'live', step: 6, note: '생성형 AI 아님 · 외부 서버 전송 없음' },
  { name: '연습 모드 (속도 50~120% · 메트로놈 · 구간 반복 · 기록)', status: 'live', step: 7 },
  { name: '연주 녹음 · 재생 · 다운로드 · 자기평가', status: 'live', step: 8, note: '실제 마이크 녹음 · 이 기기에만 저장 · AI 연주 평가 없음' },
  { name: '요금제 · 모의 결제 · 데모 이용권 등록', status: 'live', step: 9, note: '데모: 실제 결제 · 청구 없음' },
  { name: 'CHORD CHALLENGE 게임', status: 'live', step: 1 },
  { name: '녹음 연주의 음정 · 리듬 자동 분석', status: 'soon', step: 0, note: '출시 예정' },
  { name: '실제 회원 계정 · 서버 동기화 · 실제 결제', status: 'soon', step: 0, note: '출시 예정 (현재는 로컬 프로필 · 데모)' },
  { name: 'TEAM: 학생 관리 · 교육용 라이브러리', status: 'soon', step: 0, note: '출시 예정' }
];
