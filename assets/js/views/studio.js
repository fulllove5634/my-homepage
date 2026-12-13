/* =========================================================
   Studio — 음악 파일을 불러와 재생하고, 실제 파형 · 피아노롤에서 구간을 고르는 작업 공간
   - MP3 · WAV: 브라우저가 실제로 디코딩한 오디오 → 파형(최솟값 · 최댓값) 표시, 실제 음원 재생
   - MIDI: 자체 해석기로 읽은 실제 음표 → 피아노롤 표시, 합성음 재생
   - MP3 · WAV의 음표(채보)는 음원 분석 단계 전까지 만들지 않습니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, fmtBytes, toast, dialog, parseTime, fmtPrecise, fmtDate } from '../ui.js';
import { session, bus, settings, setSetting } from '../store.js';
import { player } from '../player/player.js';
import { ACCEPT_ATTR, precheck, MAX_BYTES } from '../audio/load.js';
import { noteName, programName, barLines } from '../audio/midi.js';
import { createTimeline, TRACK_COLORS } from '../ui/timeline.js';
import { flowBar } from '../ui/flow.js';
import { openFile, openExample, closeProject, cancelLoading, setSelection, setName, saveProject, attachSource, isProjectPlaying, validateSelection, openSaved, EXAMPLES } from '../data/project.js';
import { db, storageEstimate } from '../data/db.js';

const MB = n => (n / 1048576).toFixed(1) + 'MB';

export function render(el) {
  let tl = null, offs = [], mode = '';

  function draw() {
    if (tl) { tl.destroy(); tl = null; }
    const prev = mode;
    mode = session.project ? 'work' : 'intro';
    if (prev && prev !== mode) { const m = document.getElementById('main') || el.closest('main'); if (m) m.scrollTop = 0; window.scrollTo(0, 0); }
    el.innerHTML = (mode === 'work' ? workspace() : intro());
    bind();
  }

  /* ---------------- 파일을 열기 전 ---------------- */
  function intro() {
    return `
    <div class="view-head">
      <div><div class="eyebrow">Studio</div><h1>음악 작업실</h1>
        <p>음악 파일을 불러오면 실제 파형이나 피아노롤을 보며 재생하고, 연습하거나 바꾸고 싶은 구간을 고를 수 있어요.</p></div>
    </div>
    ${flowBar('studio')}
    ${statusBox()}
    <div class="studio-intro">
      <div class="drop" data-drop>
        <div class="drop-ico">${icon('upload')}</div>
        <b>음악 파일을 여기로 끌어다 놓으세요</b>
        <p>또는</p>
        <label class="btn btn-primary btn-lg"><input type="file" accept="${ACCEPT_ATTR}" data-file class="sr-only">${icon('folder')}파일 선택</label>
        <div class="formats">
          <span class="fmt"><b>MP3</b></span><span class="fmt"><b>WAV</b></span><span class="fmt"><b>MIDI</b><small>.mid .midi</small></span>
          <span class="dim">최대 100MB</span>
        </div>
        <p class="drop-note">${icon('info')}MP3 · WAV는 실제 파형과 재생을, MIDI는 실제 음표 피아노롤과 합성음 재생을 지원해요. 아주 긴 음원은 기기 메모리에 따라 열 수 없을 수 있어요.</p>
      </div>
      <div class="studio-side">
        <section class="surface">
          <div class="surface-head"><h2>예제로 바로 체험하기</h2>${badge('example')}</div>
          <div class="surface-body stack">
            <p class="muted">MeloMR이 직접 작곡하고 합성한 20초 피아노 소품이에요. 같은 곡을 음원과 MIDI로 준비했어요.</p>
            <div class="ex-btns">
              <button class="btn btn-secondary" type="button" data-example="audio">${icon('wave')}MP3 음원 예제 열기</button>
              <button class="btn btn-secondary" type="button" data-example="midi">${icon('keys')}MIDI 예제 열기</button>
            </div>
          </div>
        </section>
        <section class="surface" data-recent hidden>
          <div class="surface-head"><h2>최근 저장한 프로젝트</h2><span class="grow"></span><a class="small" href="#/library">전체 보기</a></div>
          <ul class="recent" data-recent-list></ul>
        </section>
        <section class="surface privacy">
          <div class="surface-head">${icon('shield')}<h2>파일 처리 · 저장 안내</h2></div>
          <div class="surface-body stack">
            <p>선택한 파일은 <b>이 브라우저 안에서만</b> 처리되며 서버로 전송되지 않아요.</p>
            <p>저장 버튼을 누를 때만 이 기기의 브라우저 저장소에 보관돼요. 다른 기기와 동기화되지 않아요.</p>
            <p>저작권이 있는 음원은 개인 연습 목적으로만 이용해 주세요.</p>
          </div>
        </section>
      </div>
    </div>`;
  }

  function statusBox() {
    const L = session.loading, E = session.error;
    if (L) {
      const pct = L.progress ? Math.round(L.progress * 100) : null;
      return `<div class="load-box" role="status" data-loadbox>
        <span class="spinner" aria-hidden="true"></span>
        <div class="grow"><b>${esc(L.name)}</b><span data-stage>${esc(L.stage)}${pct !== null ? ` · ${pct}%` : ''}</span>
          <div class="progress"><span data-prog style="width:${pct || 4}%"></span></div></div>
        <button class="btn btn-ghost btn-sm" type="button" data-cancel>${icon('x')}취소</button>
      </div>`;
    }
    if (E && E.code !== 'cancelled') return `<div class="alert" role="alert">${icon('alert')}<div><b>파일을 열지 못했어요</b><p>${esc(E.message)}</p></div><button class="icon-btn" type="button" data-dismiss aria-label="알림 닫기">${icon('x')}</button></div>`;
    if (E) return `<div class="alert info" role="status">${icon('info')}<div><p>${esc(E.message)}</p></div><button class="icon-btn" type="button" data-dismiss aria-label="알림 닫기">${icon('x')}</button></div>`;
    return '';
  }

  /* ---------------- 작업 공간 ---------------- */
  function workspace() {
    const p = session.project, audio = p.kind === 'audio';
    return `
    <div class="view-head studio-head">
      <div class="min0">
        <div class="eyebrow">Studio · ${audio ? '오디오' : 'MIDI'}</div>
        <div class="title-row"><h1 class="ellipsis" data-title>${esc(p.name)}</h1><button class="icon-btn" type="button" data-rename aria-label="프로젝트 이름 바꾸기" title="이름 바꾸기">${icon('edit')}</button></div>
        <p class="row meta-row">${badge(audio ? 'live' : 'live', p.file.format)}${p.origin === 'example' ? badge('example') : '<span class="chip" data-tone="idle">내 파일</span>'}<span class="num">${fmtPrecise(p.info.duration)}</span><span class="dim">·</span><span class="num">${fmtBytes(p.file.size)}</span><span class="save-state" data-save-state></span></p>
      </div>
      <div class="actions">
        <button class="btn btn-primary" type="button" data-save>${icon('save')}<span>저장</span></button>
        <label class="btn btn-secondary"><input type="file" accept="${ACCEPT_ATTR}" data-file class="sr-only">${icon('folder')}다른 파일</label>
        <button class="btn btn-ghost" type="button" data-close>${icon('x')}닫기</button>
      </div>
    </div>
    ${statusBox()}
    <section class="surface studio-work" data-drop>
      <div class="transport">
        <div class="tp-main">
          <button class="tp-play" type="button" data-tp-play aria-label="재생">${icon('play')}</button>
          <button class="icon-btn" type="button" data-tp-back aria-label="처음으로" title="처음으로">${icon('back')}</button>
          <div class="tp-time"><b class="num" data-tp-cur>0:00.0</b><span class="num dim">/ ${fmtPrecise(p.info.duration)}</span></div>
          <span class="badge ${audio ? 'badge-live' : 'badge-synth'}">${audio ? '실제 음원' : 'MIDI 합성음'}</span>
        </div>
        <div class="tp-ab" role="group" aria-label="A-B 구간">
          <button class="btn btn-ghost btn-sm" type="button" data-set-a title="현재 위치를 A로">${icon('target')}A 지정</button>
          <button class="btn btn-ghost btn-sm" type="button" data-set-b title="현재 위치를 B로">B 지정</button>
          <form class="ab-form" data-ab-form novalidate>
            <label><span>A</span><input class="input num" data-a inputmode="decimal" autocomplete="off" placeholder="0:00.0" aria-label="구간 시작 A (분:초)"></label>
            <label><span>B</span><input class="input num" data-b inputmode="decimal" autocomplete="off" placeholder="0:00.0" aria-label="구간 끝 B (분:초)"></label>
            <button class="btn btn-secondary btn-sm" type="submit">적용</button>
          </form>
          <span class="ab-len num" data-len></span>
          <button class="btn btn-secondary btn-sm" type="button" data-range-only aria-pressed="false">${icon('play')}구간만 재생</button>
          <button class="btn btn-secondary btn-sm" type="button" data-loop aria-pressed="false">${icon('repeat')}<span data-loop-label>반복</span></button>
          <button class="btn btn-ghost btn-sm" type="button" data-clear-sel>구간 해제</button>
        </div>
        <p class="form-err" data-ab-err role="alert"></p>
      </div>
      <div class="tl-host ${audio ? 'wave' : 'roll'}" data-tl></div>
      ${audio ? `<p class="note-line tl-note">${icon('info')}<span>파형은 디코딩된 실제 샘플의 최솟값 · 최댓값으로 그렸어요. 박자 · 마디는 음원 분석 전이라 시간(초)으로만 표시해요. 이 음원의 음표(피아노롤)는 음원 분석 기능이 준비되면 제공돼요.</span></p>`
        : `<div class="tracks" data-tracks>${trackLegend()}</div>
           <p class="note-line tl-note">${icon('info')}<span>${p.midi.timeSignatures.length ? '마디 눈금은 MIDI 파일에 기록된 박자 · 템포로 계산했어요.' : '이 MIDI 파일에는 박자 정보가 없어 시간(초)으로만 표시해요.'} 재생은 모든 악기를 같은 피아노 비슷한 합성음으로 들려줘요 (실제 악기 소리 아님).</span></p>`}
    </section>`;
  }
  function trackLegend() {
    const m = session.project.midi, muted = session.media.source.muted;
    return m.tracks.filter(t => t.noteCount).map(t => `<label class="trk"><input type="checkbox" data-track="${t.index}" ${muted.has(t.index) ? '' : 'checked'}><i style="background:${TRACK_COLORS[t.index % TRACK_COLORS.length]}"></i><span>${esc(t.name || `트랙 ${t.index + 1}`)}</span><small class="num">${t.noteCount}음${t.drum ? ' · 드럼' : ''}</small></label>`).join('');
  }

  /* ---------------- 동작 연결 ---------------- */
  function handleFiles(list) {
    const f = list && list[0]; if (!f) return;
    const err = precheck(f);
    if (err) { session.error = { code: err.code, message: err.message }; refreshStatus(); return; }
    openFile(f).then(p => { if (p) toast(`${p.file.format} 파일을 열었어요.`); });
  }

  function bind() {
    $$('[data-file]', el).forEach(inp => inp.addEventListener('change', () => { handleFiles(inp.files); inp.value = ''; }));
    $$('[data-example]', el).forEach(b => b.onclick = () => openExample(b.dataset.example).then(p => { if (p) toast('예제 프로젝트를 열었어요.'); }));
    bindStatus();
    const drop = $('[data-drop]', el);
    if (drop) {
      ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); if (t === 'dragleave' && drop.contains(e.relatedTarget)) return; drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => handleFiles(e.dataTransfer.files));
    }
    if (mode === 'intro') { loadRecent(); return; }

    const p = session.project, m = session.media;
    $('[data-close]', el).onclick = async () => {
      if (!p.savedAt) {
        const ok = await dialog({ title: '프로젝트를 닫을까요?', body: '<p>저장하지 않은 프로젝트예요. 닫으면 선택한 구간과 작업 내용이 사라져요.</p>', actions: [{ label: '닫기', value: true, kind: 'danger' }] });
        if (!ok) return;
      }
      closeProject();
    };
    $('[data-rename]', el).onclick = async () => {
      const r = await dialog({ title: '프로젝트 이름 바꾸기', input: { label: '이름', value: p.name, maxlength: 80, validate: v => v.trim() ? null : '이름을 입력해 주세요.' }, actions: [{ label: '바꾸기', value: true, kind: 'primary' }] });
      if (r) { setName(r.input); toast('이름을 바꿨어요.'); }
    };
    $('[data-save]', el).onclick = save;

    // 타임라인
    const midi = p.kind === 'midi' ? p.midi : null;
    tl = createTimeline($('[data-tl]', el), {
      kind: p.kind === 'audio' ? 'wave' : 'roll', duration: m.source.duration, waveform: m.waveform, midi,
      bars: midi ? barLines(midi) : null, muted: m.source.muted, follow: settings.follow,
      getSelection: () => session.project && session.project.selection,
      getTime: () => isProjectPlaying() ? player.time() : (session.project ? session.project.position : 0),
      onSeek: t => seekTo(t),
      onSelect: sel => { const err = setSelection(sel); showAbErr(err); },
      onNote: n => { session.selectedNote = n; bus.emit('panel'); openPanelOnSmall(); },
      onFollow: v => setSetting('follow', v)
    });
    if (session.selectedNote) tl.selectNote(session.selectedNote);

    $('[data-tp-play]', el).onclick = () => { attachSource(); player.toggle(); };
    $('[data-tp-back]', el).onclick = () => seekTo(player.rangeOnly && p.selection ? p.selection.a : 0);
    const now = () => isProjectPlaying() ? player.time() : p.position;
    $('[data-set-a]', el).onclick = () => setEdge('a', now());
    $('[data-set-b]', el).onclick = () => setEdge('b', now());
    $('[data-ab-form]', el).onsubmit = e => {
      e.preventDefault();
      const a = parseTime($('[data-a]', el).value), b = parseTime($('[data-b]', el).value);
      const err = validateSelection(a, b, m.source.duration) || setSelection({ a, b });
      showAbErr(err); if (!err) toast('구간을 적용했어요.');
    };
    $('[data-clear-sel]', el).onclick = () => { setSelection(null); showAbErr(null); };
    $('[data-range-only]', el).onclick = () => {
      if (!p.selection) return;
      attachSource();
      const on = !player.rangeOnly; player.setRangeOnly(on);
      if (on && player.state !== 'playing') { player.seek(p.selection.a); player.play(); }
    };
    $('[data-loop]', el).onclick = () => { attachSource(); player.setLoop(!player.loop); };
    $$('[data-track]', el).forEach(cb => cb.onchange = () => {
      const i = +cb.dataset.track, mu = m.source.muted;
      cb.checked ? mu.delete(i) : mu.add(i);
      tl.redraw();
      if (isProjectPlaying() && player.state === 'playing') player.seek(player.time());
    });
    refreshProject(); refreshSelection(); onPlayer(player);
  }

  function seekTo(t) {
    attachSource(); player.seek(t);
    if (session.project) session.project.position = player.time();
    tl && tl.tick(player.time(), false);
  }
  function setEdge(which, t) {
    const p = session.project, dur = session.media.source.duration;
    const cur = p.selection || { a: 0, b: dur };
    let a = which === 'a' ? t : cur.a, b = which === 'b' ? t : cur.b;
    if (!p.selection) { if (which === 'a') b = dur; else a = 0; }
    if (b <= a) { showAbErr(which === 'a' ? 'A 지점은 B 지점보다 앞이어야 해요. 재생 위치를 앞으로 옮긴 뒤 다시 눌러 주세요.' : 'B 지점은 A 지점보다 뒤여야 해요. 재생 위치를 뒤로 옮긴 뒤 다시 눌러 주세요.'); return; }
    showAbErr(setSelection({ a, b }));
  }
  function showAbErr(msg) { const e = $('[data-ab-err]', el); if (e) e.textContent = msg || ''; }

  async function save() {
    const p = session.project; if (!p) return;
    if (!p.savedAt) {
      const est = await storageEstimate();
      const size = p.origin === 'example' ? 0 : p.file.size;
      const body = `<p>이 프로젝트를 <b>이 기기의 브라우저 저장소(IndexedDB)</b>에 저장해요. 서버로 전송되지 않고, 다른 기기 · 브라우저와 동기화되지 않아요.</p>
        <ul class="dlg-list">
          <li>저장 내용: 프로젝트 이름, 파일 정보, 선택 구간, 재생 위치${p.kind === 'midi' ? ', MIDI 해석 결과' : ''}${size ? `, 원본 파일(${fmtBytes(size)})` : ' (예제 파일은 사이트에서 다시 불러와요)'}</li>
          ${est && est.quota ? `<li>이 브라우저 저장 공간: ${MB(est.usage)} 사용 중 / 약 ${MB(est.quota)} 사용 가능</li>` : ''}
          <li>브라우저의 사이트 데이터를 지우거나 시크릿 모드 창을 닫으면 저장한 내용도 지워져요.</li>
        </ul>`;
      const ok = await dialog({ title: '이 기기에 저장할까요?', body, actions: [{ label: '저장', value: true, kind: 'primary' }] });
      if (!ok) return;
    }
    const btn = $('[data-save]', el); if (btn) btn.disabled = true;
    try { await saveProject(); toast('이 기기에 저장했어요. 새로고침해도 이어서 작업할 수 있어요.'); }
    catch (e) { await dialog({ title: '저장하지 못했어요', body: `<p>${esc(e.message)}</p>`, actions: [{ label: '확인', value: true, kind: 'primary' }] }); }
    finally { if (btn) btn.disabled = false; refreshProject(); }
  }

  async function loadRecent() {
    const box = $('[data-recent]', el); if (!box) return;
    let list = [];
    try { list = await db.list(); } catch { return; }
    if (!list.length || !el.contains(box)) return;
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    box.hidden = false;
    $('[data-recent-list]', el).innerHTML = list.slice(0, 3).map(r => `<li><button type="button" data-open="${esc(r.id)}">${icon(r.kind === 'midi' ? 'keys' : 'wave')}<span><b>${esc(r.name)}</b><small>${esc(r.file.format)} · ${fmtDate(r.updatedAt)}</small></span></button></li>`).join('');
    $$('[data-open]', el).forEach(b => b.onclick = () => openSaved(b.dataset.open));
  }

  /* ---------------- 부분 갱신 ---------------- */
  function bindStatus() {
    const c = $('[data-cancel]', el); if (c) c.onclick = () => cancelLoading();
    const d = $('[data-dismiss]', el); if (d) d.onclick = () => { session.error = null; refreshStatus(); };
  }
  function refreshStatus() {
    const html = statusBox();
    const cur = $('[data-loadbox], .alert', el);
    if (cur) { if (html) cur.outerHTML = html; else cur.remove(); }
    else if (html) { const anchor = $('.studio-intro, .studio-work', el); anchor && anchor.insertAdjacentHTML('beforebegin', html); }
    bindStatus();
  }
  function refreshProject() {
    const p = session.project; if (!p || mode !== 'work') return;
    const t = $('[data-title]', el); if (t) t.textContent = p.name;
    const ss = $('[data-save-state]', el);
    if (ss) ss.innerHTML = p.savedAt ? `<span class="chip" data-tone="ok">${icon('check')}저장됨 · ${fmtDate(p.savedAt)}</span>` : '<span class="chip" data-tone="warn">저장 안 됨</span>';
    const sb = $('[data-save]', el);
    if (sb) { sb.className = 'btn ' + (p.savedAt ? 'btn-secondary' : 'btn-primary'); sb.querySelector('span').textContent = p.savedAt ? '다시 저장' : '저장'; }
  }
  function refreshSelection() {
    const p = session.project; if (!p || mode !== 'work') return;
    const s = p.selection, a = $('[data-a]', el), b = $('[data-b]', el);
    if (document.activeElement !== a) a.value = s ? fmtPrecise(s.a, 2) : '';
    if (document.activeElement !== b) b.value = s ? fmtPrecise(s.b, 2) : '';
    $('[data-len]', el).textContent = s ? `길이 ${(s.b - s.a).toFixed(2)}초` : '구간 없음';
    $('[data-range-only]', el).disabled = !s; $('[data-clear-sel]', el).disabled = !s;
    tl && tl.redraw();
  }
  let lastState = '';
  function onPlayer(pl) {
    if (mode !== 'work' || !session.project) return;
    const ours = isProjectPlaying(), t = ours ? pl.time() : session.project.position;
    const cur = $('[data-tp-cur]', el); if (cur) cur.textContent = fmtPrecise(t);
    const playing = ours && pl.state === 'playing';
    const key = playing + '|' + pl.loop + '|' + pl.rangeOnly + '|' + ours;
    if (key !== lastState) {
      lastState = key;
      const b = $('[data-tp-play]', el);
      if (b) { b.innerHTML = icon(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? '일시정지' : '재생'); }
      const ro = $('[data-range-only]', el); if (ro) ro.setAttribute('aria-pressed', String(ours && pl.rangeOnly));
      const lp = $('[data-loop]', el); if (lp) { lp.setAttribute('aria-pressed', String(ours && pl.loop)); $('[data-loop-label]', el).textContent = ours && pl.loop ? (pl.rangeOnly ? '구간 반복 중' : '전체 반복 중') : '반복'; }
    }
    tl && tl.tick(t, playing);
  }

  offs.push(bus.on('session', () => { draw(); }));
  offs.push(bus.on('loading', () => {
    const box = $('[data-loadbox]', el);
    if (session.loading && box) { const L = session.loading, pct = L.progress ? Math.round(L.progress * 100) : null; $('[data-stage]', box).textContent = L.stage + (pct !== null ? ` · ${pct}%` : ''); $('[data-prog]', box).style.width = (pct || 4) + '%'; $('b', box).textContent = L.name; }
    else refreshStatus();
  }));
  offs.push(bus.on('project', refreshProject));
  offs.push(bus.on('selection', refreshSelection));
  offs.push(player.on(onPlayer));
  const stop = e => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); };
  window.addEventListener('dragover', stop); window.addEventListener('drop', stop);
  draw();
  return () => { offs.forEach(f => f()); offs = []; if (tl) tl.destroy(); tl = null; window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
}

function openPanelOnSmall() {
  const app = document.getElementById('app');
  if (matchMedia('(max-width:1199px)').matches && app.dataset.panel === 'closed') document.getElementById('panelBtn')?.click();
}

/* ---------------- 오른쪽 패널 ---------------- */
export function panel(el) {
  const p = session.project;
  if (!p) {
    el.innerHTML = `<section class="psec">${empty({ ico: 'file', title: '열린 파일 없음', text: '파일을 열면 실제 파일 정보와 선택 구간이 이곳에 표시돼요.', compact: true })}</section>
      <section class="psec"><h3>지원 형식</h3><dl class="kv"><dt>오디오</dt><dd>MP3, WAV</dd><dt>MIDI</dt><dd>.mid, .midi (format 0 · 1)</dd><dt>최대 크기</dt><dd>${MAX_BYTES / 1048576}MB</dd></dl></section>`;
    return;
  }
  const i = p.info, s = p.selection, n = session.selectedNote, audio = p.kind === 'audio';
  const midi = p.midi;
  const tempoTxt = midi ? (midi.tempos.length > 1 ? `${midi.tempos.map(t => Math.round(t.bpm * 10) / 10).join(' → ')} BPM (${midi.tempos.length}번 변화)` : `${Math.round(midi.tempos[0].bpm * 10) / 10} BPM${midi.tempos[0].implied ? ' (파일에 없음 · MIDI 기본값)' : ''}`) : '';
  el.innerHTML = `
  <section class="psec">
    <h3>파일 정보<span class="grow"></span>${badge('file')}</h3>
    <dl class="kv">
      <dt>파일 이름</dt><dd class="break">${esc(p.file.name)}</dd>
      <dt>형식</dt><dd>${esc(p.file.format)}${audio && i.codec ? ` · ${esc(i.codec)}` : ''}</dd>
      <dt>크기</dt><dd class="num">${fmtBytes(p.file.size)}</dd>
      <dt>재생 시간</dt><dd class="num">${fmtPrecise(i.duration, 2)}</dd>
      ${audio ? `
      <dt>샘플레이트</dt><dd class="num">${i.sampleRate ? (i.sampleRate / 1000).toFixed(1) + ' kHz (파일)' : '—'}${i.decodedRate && i.decodedRate !== i.sampleRate ? `<br><small class="dim">재생용 ${(i.decodedRate / 1000).toFixed(1)} kHz로 변환</small>` : ''}</dd>
      <dt>채널</dt><dd>${i.channels === 1 ? '1 (모노)' : i.channels === 2 ? '2 (스테레오)' : i.channels}</dd>
      ${i.bitrate ? `<dt>비트레이트</dt><dd class="num">${Math.round(i.bitrate / 1000)} kbps${i.vbr ? ' (가변)' : ''}</dd>` : ''}
      ${i.bitsPerSample ? `<dt>비트 깊이</dt><dd class="num">${i.bitsPerSample}bit</dd>` : ''}` : `
      <dt>MIDI 형식</dt><dd>SMF ${midi.format} · ${midi.ppq} PPQ</dd>
      <dt>트랙</dt><dd class="num">${midi.trackCount}개 (음표 있는 트랙 ${midi.tracks.filter(t => t.noteCount).length}개)</dd>
      <dt>음표</dt><dd class="num">${midi.noteCount.toLocaleString()}개</dd>
      <dt>템포</dt><dd class="num">${tempoTxt}</dd>
      <dt>박자</dt><dd class="num">${midi.timeSignatures.length ? midi.timeSignatures.map(t => `${t.num}/${t.den}`).join(' → ') : '파일에 없음'}</dd>
      <dt>조표</dt><dd>${midi.keySignatures.length ? esc(midi.keySignatures.map(k => k.name).join(' → ')) : '파일에 없음'}</dd>
      <dt>음역</dt><dd class="num">${midi.range ? `${noteName(midi.range.low)} – ${noteName(midi.range.high)}` : '—'}</dd>
      <dt>악기</dt><dd>${midi.programs.length ? esc(midi.programs.map(programName).join(', ')) : '지정 없음'}${midi.hasDrums ? ', 드럼(10번 채널)' : ''}</dd>`}
    </dl>
  </section>
  ${n ? `<section class="psec">
    <h3>선택한 음표<span class="grow"></span>${badge('file')}</h3>
    <div class="sel-chord"><b>${esc(n.name)}</b><span class="num">MIDI ${n.pitch}</span></div>
    <dl class="kv">
      <dt>시작</dt><dd class="num">${fmtPrecise(n.time, 3)} (tick ${n.startTick})</dd>
      <dt>길이</dt><dd class="num">${n.duration.toFixed(3)}초${n.soundEnd > n.end + 0.001 ? ` · 페달로 ${(n.soundEnd - n.time).toFixed(2)}초 울림` : ''}</dd>
      <dt>벨로시티</dt><dd class="num">${n.velocity} / 127</dd>
      <dt>채널</dt><dd class="num">${n.ch + 1}${n.drum ? ' (드럼)' : ''}</dd>
      <dt>트랙</dt><dd>${esc(midi.tracks[n.track]?.name || `트랙 ${n.track + 1}`)}</dd>
      <dt>악기</dt><dd>${n.drum ? '드럼' : esc(programName(n.program))}</dd>
    </dl>
  </section>` : ''}
  <section class="psec">
    <h3>선택 구간</h3>
    ${s ? `<dl class="kv"><dt>A (시작)</dt><dd class="num">${fmtPrecise(s.a, 2)}</dd><dt>B (끝)</dt><dd class="num">${fmtPrecise(s.b, 2)}</dd><dt>길이</dt><dd class="num">${(s.b - s.a).toFixed(2)}초</dd></dl>
      <p class="dim small" style="margin-top:8px">${audio ? '박자 분석 전이라 시간 기준으로만 표시해요.' : ''} 이 구간은 Analysis · Arrange · AI Coach · Practice에서도 함께 쓰여요.</p>`
      : `<p>${p.kind === 'audio' ? '파형' : '피아노롤'}을 끌어서 구간을 고르거나, 재생 위치에서 A · B를 지정하세요.</p>`}
  </section>
  <section class="psec">
    <h3>처리 상태</h3>
    <ul class="status-list">
      <li><span>${audio ? '디코딩' : 'MIDI 해석'}</span><span class="ok-t">${icon('check')}완료</span></li>
      <li><span>${audio ? '파형 계산' : '피아노롤'}</span><span class="ok-t">${icon('check')}완료</span></li>
      <li><span>${audio ? '실제 음원 재생' : '합성음 재생'}</span><span class="ok-t">${icon('check')}가능</span></li>
      <li><span>음악 분석 (BPM · 조성 · 코드)</span>${badge('soon')}</li>
      <li><span>구간 난이도</span>${badge('soon')}</li>
    </ul>
  </section>
  <section class="psec">
    <h3>저장</h3>
    <p>${p.savedAt ? `이 기기에 저장됨 · ${fmtDate(p.savedAt)}. 구간 · 위치 · 이름을 바꾸면 자동으로 저장돼요.` : '아직 저장하지 않았어요. 새로고침하면 사라져요.'}</p>
  </section>`;
}
