/* =========================================================
   연주 녹음 · 내 연주 기록 (STEP 08) — Practice 화면 안에서 쓰는 영역
   - 실제 마이크 녹음 파일만 저장 · 재생. 외부 서버로 전송하지 않고 이 브라우저(IndexedDB)에 저장해요.
   - 자기평가는 내가 직접 매긴 값이며 AI가 연주를 분석한 결과가 아니에요 (음정 · 리듬 비교 알고리즘은 아직 없어요).
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, toast, fmtBytes, dialog } from '../ui.js';
import { db, storageEstimate } from '../data/db.js';
import { createRecorder, supportInfo, errorText, formatName } from '../record/recorder.js';

export const EVAL_ITEMS = [['chord', '코드 전환'], ['rhythm', '리듬 안정성'], ['tempo', '연주 속도'], ['notes', '음표 정확성'], ['overall', '전체 만족도']];
export const NEED = [['chord', '코드 전환'], ['rhythm', '리듬'], ['tempo', '속도'], ['leap', '넓은 도약'], ['hands', '양손 맞추기'], ['dynamics', '강약 · 표현']];
const fmtD = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
const safeName = s => String(s || '녹음').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || '녹음';

export async function listRecordings(pid) { try { return await db.recList(pid); } catch { return []; } }

export function mountRecording(host, api) {
  let recs = [], mem = [], urls = new Map(), alive = true, level = 0, ticker = 0, sel = null, saveErr = '', est = null;
  const rc = createRecorder({ onState: (s, err) => { if (s === 'error') toast('녹음 중 오류가 발생했어요: ' + (err && err.message || '')); paintCtl(); }, onLevel: v => { level = v; const m = $('[data-lvl]', host); if (m) m.style.width = Math.round(v * 100) + '%'; } });
  const P = () => api.project();
  const url = r => { if (!urls.has(r.id)) urls.set(r.id, URL.createObjectURL(r.blob)); return urls.get(r.id); };
  const all = () => [...mem, ...recs];

  async function load() { const p = P(); recs = p ? await listRecordings(p.id) : []; est = await storageEstimate(); if (alive) drawList(); }
  const sup = supportInfo();

  host.innerHTML = `
  <div class="rc-note"><p class="small">${icon('info')}<span><b>마이크는 "녹음 시작"을 누를 때만 켜져요.</b> 녹음한 파일은 외부 서버로 보내지 않고 <b>이 기기의 브라우저 저장소</b>에만 저장돼요. 브라우저 데이터를 지우거나 저장 공간이 부족하면 사라질 수 있으니 중요한 녹음은 다운로드해 두세요.</span></p></div>
  ${sup.ok ? '' : `<p class="note-line" role="alert">${icon('info')}<span>${esc(sup.reason)} 이 환경에서는 녹음 기능을 쓸 수 없어요. 다른 브라우저(최신 Chrome · Edge · Firefox · Safari)에서 열어 주세요.</span></p>`}
  <div class="rc-ctl" data-ctl></div>
  <label class="pr-check rc-with"><input type="checkbox" data-with ${sup.ok ? '' : 'disabled'}> 녹음을 시작할 때 선택 구간도 함께 재생 (이어폰을 쓰지 않으면 원곡 소리도 같이 녹음돼요)</label>
  <p class="dim small" data-err role="alert"></p>
  <h3 class="df-h">비교해서 듣기</h3>
  <p class="small muted">원본 · 편곡본 · 내 연주를 각각 따로 재생해요. 녹음의 시작 지점은 연주 구간과 정확히 맞춰져 있지 않아서 <b>정밀하게 동기화된 비교가 아니에요</b> — 번갈아 들으며 직접 비교해 주세요.</p>
  <div class="df-actions" data-cmp></div>
  <h3 class="df-h">내 녹음 <span class="dim small" data-count></span></h3>
  <p class="dim small" data-storage></p>
  <div class="rc-list" data-list></div>`;

  function paintCtl() {
    const s = rc.state, c = $('[data-ctl]', host); if (!c) return;
    const rec = s === 'recording', pau = s === 'paused', req = s === 'requesting';
    c.innerHTML = `${s === 'idle' ? `<button class="btn btn-primary" type="button" data-rc="start" ${sup.ok ? '' : 'disabled'}>${icon('mic')}녹음 시작</button>` : `
      <span class="rc-state ${rec ? 'live' : ''}" role="status">${req ? '마이크 권한 확인 중…' : rec ? '● 녹음 중' : '❚❚ 일시정지'}</span>
      <b class="num rc-time" data-rtime>${fmtD(rc.elapsed())}</b>
      <span class="rc-meter" aria-label="마이크 입력 레벨"><i data-lvl style="width:${Math.round(level * 100)}%"></i></span>
      ${req ? '' : `<button class="btn btn-secondary btn-sm" type="button" data-rc="${rec ? 'pause' : 'resume'}">${rec ? '일시정지' : '이어서 녹음'}</button><button class="btn btn-primary btn-sm" type="button" data-rc="stop">${icon('check')}녹음 종료 · 저장</button>`}
      <button class="btn btn-ghost btn-sm" type="button" data-rc="cancel">녹음 취소</button>`}`;
    $$('[data-rc]', c).forEach(b => b.onclick = () => act(b.dataset.rc));
    clearInterval(ticker); if (rec) ticker = setInterval(() => { const t = $('[data-rtime]', host); if (t) t.textContent = fmtD(rc.elapsed()); }, 250);
  }
  async function act(k) {
    const err = $('[data-err]', host);
    if (k === 'start') {
      err.textContent = ''; const ctx = api.context();
      try { await rc.start(ctx); } catch (e) { err.textContent = errorText(e); paintCtl(); return; }
      if ($('[data-with]', host).checked) api.startPlayback();
      paintCtl();
    } else if (k === 'pause') rc.pause(); else if (k === 'resume') rc.resume();
    else if (k === 'cancel') { rc.cancel(); api.stopPlayback(); toast('녹음을 취소했어요. 저장된 파일은 없어요.'); }
    else if (k === 'stop') { api.stopPlayback(); await finish(); }
    paintCtl();
  }
  async function finish() {
    const r = await rc.stop(); paintCtl(); if (!r) { toast('저장할 녹음이 없어요.'); return; }
    const p = P(), m = r.meta || {}, d = new Date();
    const rec = { id: 'rec-' + d.getTime().toString(36) + Math.random().toString(36).slice(2, 5), projectId: p.id, title: `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 연주 · ${m.label || '곡 전체'}`, createdAt: d.getTime(), duration: r.seconds, mime: r.mime, ext: r.ext, size: r.blob.size, blob: r.blob, range: m.range || null, rangeLabel: m.label || '곡 전체', speed: m.speed || 100, ver: m.ver || 'orig', verName: m.verName || '원본', note: '', selfEval: null, step: m.step ?? null };
    try { await db.recPut(rec); recs.unshift(rec); saveErr = ''; toast(`녹음 ${fmtD(r.seconds)}을(를) 저장했어요.`); }
    catch (e) { mem.unshift({ ...rec, unsaved: true }); saveErr = e.message || '저장하지 못했어요.'; toast('저장 공간 문제로 저장하지 못했어요. 지금 다운로드해 두세요.'); }
    est = await storageEstimate(); drawList(); api.changed();
  }

  function cardHtml(r) {
    const ev = r.selfEval, sc = ev ? ev.scores : {};
    return `<article class="rc-card" data-id="${r.id}">
      <div class="rc-top"><input class="input rc-title" value="${esc(r.title)}" maxlength="80" data-title aria-label="녹음 제목"><span class="grow"></span>${r.unsaved ? '<span class="chip" data-tone="warn">저장 안 됨 (이 탭에서만)</span>' : ''}</div>
      <p class="small dim">${new Date(r.createdAt).toLocaleString('ko-KR')} · 길이 ${fmtD(r.duration)} · ${esc(r.rangeLabel)} · 속도 ${r.speed}% · ${esc(r.verName || (r.ver === 'orig' ? '원본' : '편곡본'))} 기준 · ${esc(formatName(r.ext, r.mime))} · ${fmtBytes(r.size)}</p>
      <div class="rc-play"><button class="btn btn-secondary btn-sm" type="button" data-rplay>${icon('play')}<span>재생</span></button><input class="range" type="range" min="0" max="${Math.max(0.1, r.duration)}" step="0.05" value="0" data-rseek aria-label="녹음 재생 위치"><span class="num small" data-rt>0:00 / ${fmtD(r.duration)}</span><audio preload="metadata" src="${url(r)}" data-audio hidden></audio></div>
      <textarea class="input rc-memo" rows="2" maxlength="400" placeholder="이 연습에 대한 메모 (선택)" data-memo aria-label="메모">${esc(r.note || '')}</textarea>
      <details class="rc-eval" ${ev ? 'open' : ''}><summary>내 연주 자기평가 ${ev ? '(저장됨)' : ''} <span class="dim small">· 내가 직접 매기는 점수예요 (AI 평가 아님)</span></summary>
        <div class="rc-evgrid">${EVAL_ITEMS.map(([k, ko]) => `<label class="small">${ko}<select class="input" data-ev="${k}"><option value="">선택 안 함</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${sc[k] === n ? 'selected' : ''}>${n} · ${['매우 아쉬움', '아쉬움', '보통', '좋음', '아주 좋음'][n - 1]}</option>`).join('')}</select></label>`).join('')}</div>
        <p class="small dim">추가 연습이 필요한 부분</p><div class="rc-need">${NEED.map(([k, ko]) => `<label class="pr-check"><input type="checkbox" data-need="${k}" ${ev && ev.need.includes(k) ? 'checked' : ''}> ${ko}</label>`).join('')}</div>
        <textarea class="input" rows="2" maxlength="400" placeholder="자유 메모" data-evmemo aria-label="자기평가 메모">${esc(ev ? ev.memo || '' : '')}</textarea>
        <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-evsave>${icon('check')}자기평가 저장</button><span class="dim small">저장하면 AI Coach의 다음 연습 추천에 반영돼요.</span></div></details>
      <div class="df-actions"><button class="btn btn-secondary btn-sm" type="button" data-dl>${icon('download')}다운로드 (.${r.ext})</button><button class="btn btn-ghost btn-sm" type="button" data-del>${icon('trash')}삭제</button></div></article>`;
  }
  function drawList() {
    if (!alive) return;
    const l = all(); $('[data-count]', host).textContent = l.length ? `(${l.length}개)` : '';
    const stg = $('[data-storage]', host); stg.textContent = (est && est.quota ? `브라우저 저장소 ${fmtBytes(est.usage)} 사용 / 약 ${fmtBytes(est.quota)} 가능 · ` : '') + '녹음은 프로젝트를 삭제하면 함께 삭제돼요.' + (saveErr ? ' ' + saveErr : '') + (P() && !P().savedAt ? ' 이 프로젝트는 아직 저장되지 않았어요 — Studio에서 저장해야 다시 열었을 때 연결돼요.' : '');
    const lst = $('[data-list]', host);
    lst.innerHTML = l.length ? l.map(cardHtml).join('') : '<p class="small muted">아직 녹음이 없어요. "녹음 시작"을 누르고 연주한 뒤 "녹음 종료 · 저장"을 눌러 보세요.</p>';
    $$('.rc-card', lst).forEach(bindCard);
    if (!sel || !l.find(x => x.id === sel)) sel = l[0] ? l[0].id : null;
    drawCmp();
  }
  function drawCmp() {
    const c = $('[data-cmp]', host), vs = api.versions(), l = all();
    c.innerHTML = `<button class="btn btn-secondary btn-sm" type="button" data-c="orig">${icon('play')}원본 구간 듣기</button>${vs.map(v => `<button class="btn btn-secondary btn-sm" type="button" data-c="${v.id}">${icon('play')}${esc(v.name)} 듣기</button>`).join('')}<button class="btn btn-secondary btn-sm" type="button" data-c="rec" ${l.length ? '' : 'disabled'}>${icon('mic')}내 연주 듣기${l.length ? ' (' + esc(l.find(x => x.id === sel).title.slice(0, 18)) + ')' : ''}</button><button class="btn btn-ghost btn-sm" type="button" data-c="stop">모두 멈추기</button>`;
    $$('[data-c]', c).forEach(b => b.onclick = () => {
      const k = b.dataset.c; if (k === 'stop') { stopAudios(); api.stopPlayback(); return; }
      if (k === 'rec') { const card = $(`.rc-card[data-id="${sel}"]`, host); if (card) { api.stopPlayback(); playCard(card); } } else { stopAudios(); api.playVersion(k); toast(k === 'orig' ? '원본을 재생해요.' : '편곡본을 재생해요.'); }
    });
  }
  function stopAudios() { $$('[data-audio]', host).forEach(a => { a.pause(); }); }
  function playCard(card) {
    const a = $('[data-audio]', card); stopAudios(); api.stopPlayback(); sel = card.dataset.id;
    if (a.paused) a.play().catch(() => toast('녹음을 재생하지 못했어요.')); else a.pause();
  }
  async function updateRec(r, patch) {
    Object.assign(r, patch); if (r.unsaved) return;
    try { await db.recPut(r); } catch (e) { toast(e.message || '저장하지 못했어요.'); }
  }
  function bindCard(card) {
    const r = all().find(x => x.id === card.dataset.id), a = $('[data-audio]', card), pb = $('[data-rplay]', card), sk = $('[data-rseek]', card), tt = $('[data-rt]', card);
    pb.onclick = () => playCard(card);
    // 브라우저가 만든 webm은 길이 정보가 없을 수 있어 저장한 실제 녹음 시간을 기준으로 표시
    const paint = () => { tt.textContent = `${fmtD(a.currentTime)} / ${fmtD(r.duration)}`; if (document.activeElement !== sk) sk.value = a.currentTime; pb.innerHTML = `${icon(a.paused ? 'play' : 'pause')}<span>${a.paused ? '재생' : '일시정지'}</span>`; };
    a.addEventListener('timeupdate', paint); a.addEventListener('play', () => { sel = r.id; paint(); }); a.addEventListener('pause', paint); a.addEventListener('ended', () => { a.currentTime = 0; paint(); });
    a.addEventListener('loadedmetadata', () => { if (a.duration === Infinity) { a.currentTime = 1e101; a.addEventListener('timeupdate', function f() { a.removeEventListener('timeupdate', f); a.currentTime = 0; }); } });
    sk.oninput = () => { try { a.currentTime = +sk.value; } catch { /* 무시 */ } };
    $('[data-title]', card).onchange = e => { const v = e.target.value.trim() || r.title; e.target.value = v; updateRec(r, { title: v }); drawCmp(); };
    $('[data-memo]', card).onchange = e => updateRec(r, { note: e.target.value });
    $('[data-evsave]', card).onclick = async () => {
      const scores = {}; $$('[data-ev]', card).forEach(s => { if (s.value) scores[s.dataset.ev] = +s.value; });
      const need = $$('[data-need]', card).filter(c => c.checked).map(c => c.dataset.need), memo = $('[data-evmemo]', card).value;
      if (!Object.keys(scores).length && !need.length && !memo.trim()) { toast('점수, 추가 연습 부분, 메모 중 하나는 입력해 주세요.'); return; }
      await updateRec(r, { selfEval: { scores, need, memo, at: Date.now() } }); toast('자기평가를 저장했어요. AI Coach에서 다음 연습 추천에 반영돼요.'); api.changed();
    };
    $('[data-dl]', card).onclick = () => { const l = document.createElement('a'); l.href = url(r); l.download = `${safeName(r.title)}.${r.ext}`; document.body.appendChild(l); l.click(); l.remove(); };
    $('[data-del]', card).onclick = async () => {
      const ok = await dialog({ title: '녹음을 삭제할까요?', body: `<p>'${esc(r.title)}' 녹음 파일과 자기평가가 이 기기에서 삭제돼요. 되돌릴 수 없어요.</p>`, actions: [{ label: '삭제', value: true, kind: 'danger' }] });
      if (!ok) return;
      try { if (!r.unsaved) await db.recRemove(r.id); } catch (e) { toast(e.message); return; }
      recs = recs.filter(x => x.id !== r.id); mem = mem.filter(x => x.id !== r.id); if (urls.has(r.id)) { URL.revokeObjectURL(urls.get(r.id)); urls.delete(r.id); }
      est = await storageEstimate(); drawList(); api.changed(); toast('녹음을 삭제했어요.');
    };
  }
  const onHide = () => { if (rc.active) rc.cancel(); };
  addEventListener('pagehide', onHide);
  paintCtl(); drawCmp(); load();
  return {
    /* 화면을 떠날 때: 녹음 중이면 지금까지의 녹음을 저장하고 마이크를 해제 */
    async dispose() { alive = false; clearInterval(ticker); removeEventListener('pagehide', onHide); if (rc.active) { if (rc.state === 'requesting') rc.cancel(); else { const r = await rc.stop(); if (r) { const p = P(); if (p) { try { await db.recPut({ id: 'rec-' + Date.now().toString(36), projectId: p.id, title: '페이지를 떠나며 저장된 녹음', createdAt: Date.now(), duration: r.seconds, mime: r.mime, ext: r.ext, size: r.blob.size, blob: r.blob, rangeLabel: (r.meta && r.meta.label) || '곡 전체', speed: (r.meta && r.meta.speed) || 100, ver: (r.meta && r.meta.ver) || 'orig', note: '', selfEval: null }); toast('녹음 중 페이지를 떠나 지금까지의 녹음을 저장하고 마이크를 껐어요.'); } catch { /* 저장 실패 */ } } } } } stopAudios(); urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); },
    get recorder() { return rc; }
  };
}
