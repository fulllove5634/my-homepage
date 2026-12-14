/* =========================================================
   Library — 이 기기에 저장한 프로젝트 (IndexedDB)
   검색 · 최근순/이름순 정렬 · 다시 열기 · 이름 변경 · 삭제(확인 후)
   편곡 · 연습 기록 탭은 해당 기능이 생기면 같은 프로젝트 데이터에서 채워집니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, $$, esc, badge, empty, fmtBytes, fmtDate, fmtPrecise, toast, dialog } from '../ui.js';
import { session, bus } from '../store.js';
import { db, storageEstimate } from '../data/db.js';
import { openSaved, openExample, deleteProject, renameSaved } from '../data/project.js';
import { ACCEPT_ATTR } from '../audio/load.js';
import { openFile } from '../data/project.js';

const TABS = [
  { id: 'all', label: '모든 프로젝트' },
  { id: 'audio', label: '오디오' },
  { id: 'midi', label: 'MIDI' },
  { id: 'arr', label: '편곡' },
  { id: 'log', label: '연습 기록', soon: '연습 기록은 연습 기능이 준비되면 프로젝트별로 쌓여요.' }
];
const ui = { tab: 'all', query: '', sort: 'new' };

export function render(el) {
  let rows = null, failure = null, offs = [];
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Library</div><h1>작업 라이브러리</h1>
      <p>이 기기에 저장한 프로젝트를 찾아 이어서 작업해요. 저장한 구간과 재생 위치도 함께 돌아와요.</p></div>
    <div class="actions">
      <label class="btn btn-primary"><input type="file" accept="${ACCEPT_ATTR}" data-file class="sr-only">${icon('plus')}새 프로젝트</label>
    </div>
  </div>
  <section class="surface">
    <div class="lib-bar">
      <div class="seg lib-tabs" role="tablist" aria-label="라이브러리 분류">
        ${TABS.map(t => `<button type="button" role="tab" id="lt-${t.id}" aria-controls="libList" aria-selected="${t.id === ui.tab}" data-tab="${t.id}">${t.label}</button>`).join('')}
      </div>
      <span class="grow"></span>
      <label class="search">${icon('search')}<input class="input" type="search" placeholder="프로젝트 · 파일 이름 검색" aria-label="프로젝트 검색" value="${esc(ui.query)}" data-q></label>
      <select class="select sort" aria-label="정렬" data-sort>
        <option value="new">최근 수정순</option><option value="name">이름순</option>
      </select>
    </div>
    <div id="libList" role="tabpanel" data-list aria-live="polite"></div>
  </section>
  <p class="note-line" style="margin-top:14px" data-storage>${icon('shield')}<span>프로젝트는 이 기기의 브라우저 저장소에만 있어요. 다른 기기나 브라우저와 동기화되지 않고, 브라우저의 사이트 데이터를 지우면 함께 지워져요.</span></p>`;

  $('[data-sort]', el).value = ui.sort;
  const list = $('[data-list]', el);

  async function reload() {
    try { rows = await db.list(); failure = null; } catch (e) { rows = []; failure = e; }
    draw();
    const est = await storageEstimate();
    if (est && est.quota && el.isConnected) $('[data-storage] span', el).insertAdjacentHTML('beforeend', ` <span class="num">현재 사용량 ${fmtBytes(est.usage)} / 사용 가능 약 ${fmtBytes(est.quota)}</span>`);
  }

  function draw() {
    const t = TABS.find(x => x.id === ui.tab);
    list.setAttribute('aria-labelledby', 'lt-' + ui.tab);
    if (rows === null) { list.innerHTML = `<div class="empty"><span class="spinner"></span><p>불러오는 중…</p></div>`; return; }
    if (failure) { list.innerHTML = empty({ ico: 'alert', title: '저장소를 열 수 없어요', text: esc(failure.message) }); return; }
    if (t.soon) { list.innerHTML = empty({ ico: t.id === 'arr' ? 'arrange' : 'practice', title: '아직 기록이 없어요', text: t.soon, extra: badge('soon') }); return; }
    if (ui.tab === 'arr' && !rows.some(r => r.arrangements && r.arrangements.length)) { list.innerHTML = empty({ ico: 'arrange', title: '저장된 편곡이 없어요', text: 'Arrange에서 편곡을 적용한 뒤 Studio에서 프로젝트를 저장하면 편곡 버전이 이곳에 모여요.', extra: `<a class="btn btn-secondary" href="#/arrange">${icon('arrange')}Arrange 열기</a>` }); return; }
    if (!rows.length) {
      list.innerHTML = empty({ ico: 'library', title: '저장한 프로젝트가 없어요', text: 'Studio에서 음악 파일을 불러와 저장하면 이곳에 모여요.', extra: `<div class="row" style="justify-content:center;margin-top:8px"><a class="btn btn-primary" href="#/studio">${icon('upload')}음악 불러오기</a><button class="btn btn-secondary" type="button" data-ex>${icon('music')}예제 프로젝트 열기</button></div>` });
      const ex = $('[data-ex]', list); if (ex) ex.onclick = () => { location.hash = '#/studio'; openExample('audio'); };
      return;
    }
    const qy = ui.query.trim().toLowerCase();
    let view = rows.filter(r => (ui.tab === 'all' || (ui.tab === 'arr' ? r.arrangements && r.arrangements.length : r.kind === ui.tab)) && (!qy || r.name.toLowerCase().includes(qy) || r.file.name.toLowerCase().includes(qy)));
    view.sort((a, b) => ui.sort === 'name' ? a.name.localeCompare(b.name, 'ko') : b.updatedAt - a.updatedAt);
    if (!view.length) { list.innerHTML = empty({ ico: 'search', title: qy ? '검색 결과가 없어요' : '이 분류에 프로젝트가 없어요', text: qy ? `'${esc(ui.query)}'와 일치하는 프로젝트가 없어요.` : '' }); return; }
    const openId = session.project && session.project.savedAt ? session.project.id : null;
    list.innerHTML = `<ul class="lib-list">${view.map(r => `
      <li class="lib-row${r.id === openId ? ' open' : ''}">
        <button class="lib-main" type="button" data-open="${esc(r.id)}">
          <span class="lib-ico">${icon(r.kind === 'midi' ? 'keys' : 'wave')}</span>
          <span class="lib-txt"><b>${esc(r.name)}</b><small>${esc(r.file.name)}</small></span>
        </button>
        <span class="lib-meta">
          ${badge('live', r.file.format)}${r.origin === 'example' ? badge('example') : ''}
          <span class="num">${r.info && r.info.duration ? fmtPrecise(r.info.duration, 0) : '—'}</span>
          <span class="num dim">${r.origin === 'example' ? '사이트 예제' : fmtBytes(r.file.size)}</span>
          ${r.arrangements && r.arrangements.length ? `<span class="chip" data-tone="accent" title="${esc(r.arrangements.map(a => a.name).join(', '))}">편곡 ${r.arrangements.length}개${r.arrActive ? ' · 적용 중' : ''}</span>` : ''}
          ${r.analysis ? `<span class="chip" data-tone="ok" title="${esc(r.analysis.engine || '')}">분석 완료</span>` : '<span class="dim">분석 전</span>'}
          <span class="dim">${r.selection ? `구간 ${fmtPrecise(r.selection.a, 0)}–${fmtPrecise(r.selection.b, 0)}` : '구간 없음'}</span>
          <span class="dim">${fmtDate(r.updatedAt)}</span>
          ${r.id === openId ? '<span class="chip" data-tone="accent">열려 있음</span>' : ''}
        </span>
        <span class="lib-act">
          <button class="icon-btn" type="button" data-rename="${esc(r.id)}" aria-label="${esc(r.name)} 이름 바꾸기" title="이름 바꾸기">${icon('edit')}</button>
          <button class="icon-btn" type="button" data-del="${esc(r.id)}" aria-label="${esc(r.name)} 삭제" title="삭제">${icon('trash')}</button>
        </span>
      </li>`).join('')}</ul>
      <p class="lib-count dim small">${view.length}개 프로젝트${view.length !== rows.length ? ` (전체 ${rows.length}개)` : ''}</p>`;
    $$('[data-open]', list).forEach(b => b.onclick = async () => { location.hash = '#/studio'; const p = await openSaved(b.dataset.open); if (p) toast(`'${p.name}'을(를) 열었어요.`); });
    $$('[data-rename]', list).forEach(b => b.onclick = async () => {
      const r = rows.find(x => x.id === b.dataset.rename);
      const res = await dialog({ title: '프로젝트 이름 바꾸기', input: { label: '이름', value: r.name, maxlength: 80, validate: v => v.trim() ? null : '이름을 입력해 주세요.' }, actions: [{ label: '바꾸기', value: true, kind: 'primary' }] });
      if (!res) return;
      try { await renameSaved(r.id, res.input); toast('이름을 바꿨어요.'); reload(); } catch (e) { toast(e.message); }
    });
    $$('[data-del]', list).forEach(b => b.onclick = async () => {
      const r = rows.find(x => x.id === b.dataset.del);
      const ok = await dialog({ title: '프로젝트를 삭제할까요?', body: `<p><b>${esc(r.name)}</b>을(를) 이 기기에서 삭제해요. 저장한 구간 · 재생 위치${r.origin === 'example' ? '' : ' · 원본 파일 사본'}도 함께 지워지며 되돌릴 수 없어요.</p><p>내 컴퓨터에 있는 원래 파일은 지워지지 않아요.</p>`, actions: [{ label: '삭제', value: true, kind: 'danger' }] });
      if (!ok) return;
      try { await deleteProject(r.id); toast('삭제했어요.'); reload(); } catch (e) { toast(e.message); }
    });
  }

  $$('[data-tab]', el).forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; $$('[data-tab]', el).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
  $('[data-q]', el).addEventListener('input', e => { ui.query = e.target.value; draw(); });
  $('[data-sort]', el).onchange = e => { ui.sort = e.target.value; draw(); };
  $('[data-file]', el).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; location.hash = '#/studio'; openFile(f); });
  offs.push(bus.on('project', reload));
  offs.push(bus.on('session', reload));
  draw(); reload();
  return () => offs.forEach(f => f());
}
