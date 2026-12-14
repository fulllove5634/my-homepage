/* 내 자기평가(녹음 후 직접 매긴 점수) + 분석 · 난이도 데이터 → 다음 연습 방향 (규칙 기반).
   AI가 연주를 분석한 것이 아니라, 사용자가 입력한 평가를 그대로 해석해요. */
const ADV = {
  chord: ['코드 전환', '코드 전환을 가장 아쉽게 평가했어요. 코드 바뀌는 두 마디만 떼어 메트로놈에 맞춰 천천히 왕복하며 손 모양을 외워 보세요.'],
  rhythm: ['리듬 안정성', '리듬이 흔들린다고 평가했어요. 메트로놈을 켜고 속도를 한 단계 낮춰, 첫 박만 정확히 맞추는 연습부터 해 보세요.'],
  tempo: ['연주 속도', '속도가 부담스럽다고 평가했어요. 추천 속도보다 10% 낮춰서 정해진 횟수를 편하게 채운 뒤 올려 보세요.'],
  notes: ['음표 정확성', '음표를 자주 틀렸다고 평가했어요. 어려운 마디를 한 손씩 느리게 치고 두 손을 합쳐 보세요.'],
  overall: ['전체 만족도', '전체 만족도가 낮아요. 구간을 더 짧게 쪼개서 작은 성공을 쌓아 보세요.']
};
const NEEDKO = { chord: '코드 전환', rhythm: '리듬', tempo: '속도', leap: '넓은 도약', hands: '양손 맞추기', dynamics: '강약 · 표현' };
export function nextPractice(recs, tops) {
  const ev = (recs || []).filter(r => r.selfEval).sort((a, b) => b.selfEval.at - a.selfEval.at).slice(0, 3);
  if (!ev.length) return { has: false };
  const avg = {}, cnt = {}; ev.forEach(r => Object.entries(r.selfEval.scores).forEach(([k, v]) => { avg[k] = (avg[k] || 0) + v; cnt[k] = (cnt[k] || 0) + 1; }));
  Object.keys(avg).forEach(k => { avg[k] = avg[k] / cnt[k]; });
  const keys = Object.keys(avg).filter(k => k !== 'overall' || Object.keys(avg).length === 1).sort((a, b) => avg[a] - avg[b]);
  const low = keys.filter(k => avg[k] <= 3).slice(0, 2), needs = {}; ev.forEach(r => r.selfEval.need.forEach(k => { needs[k] = (needs[k] || 0) + 1; }));
  const need = Object.entries(needs).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const last = ev[0], paras = [], items = [];
  low.forEach(k => items.push(`${ADV[k][0]} (평균 ${avg[k].toFixed(1)}/5): ${ADV[k][1]}`));
  need.slice(0, 3).forEach(k => { if (!low.includes(k)) items.push(`직접 체크한 추가 연습 부분: ${NEEDKO[k] || k}`); });
  let speed = last.speed || 100, dir = 'keep';
  if ((avg.tempo != null && avg.tempo <= 2.5) || (avg.notes != null && avg.notes <= 2.5)) { speed = Math.max(50, speed - 10); dir = 'down'; }
  else if (Object.keys(avg).length >= 3 && Object.values(avg).every(v => v >= 4)) { speed = Math.min(100, speed + 10); dir = 'up'; }
  paras.push(`최근 자기평가 ${ev.length}개(내가 직접 입력한 점수)를 기준으로 했어요. 실제 음정 · 리듬을 분석한 결과가 아니에요.`);
  if (dir === 'down') paras.push(`다음 연습은 ${last.rangeLabel}을(를) ${speed}%로 낮춰서 다시 해 보세요 (직전 ${last.speed}%).`);
  else if (dir === 'up') paras.push(`모든 항목을 좋게 평가했어요. 다음엔 ${last.rangeLabel}을(를) ${speed}%로 올리거나, 편곡본이었다면 원곡에 도전해 보세요.`);
  else paras.push(`다음 연습은 ${last.rangeLabel}을(를) ${speed}% 속도에서 이어가 보세요.`);
  if (!items.length) items.push('낮게 평가한 항목이 없어요. 현재 연습 계획을 그대로 이어가도 좋아요.');
  const t = tops && tops[0];
  if (t && low.some(k => ['chord', 'rhythm', 'notes'].includes(k))) items.push(`분석 데이터상 가장 부담이 큰 구간은 ${t.label}이에요 (체감 ${t.personal.toFixed(1)}).`);
  return { has: true, based: ev.length, avg, low, need, speed, dir, from: last, paras, items };
}
