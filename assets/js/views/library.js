/* Library — 작업 라이브러리. 저장 기능(IndexedDB)은 STEP 02에서 연결합니다. */
import { icon } from '../icons.js';
import { $, $$, esc, soon, empty, fmtBytes } from '../ui.js';
import { session } from '../store.js';

const TABS = [
  { id: 'recent', label: '최근 작업', ico: 'clock', none: '최근 작업이 없어요', text: '파일을 열고 작업하면 이곳에 표시됩니다.' },
  { id: 'audio', label: '업로드한 음원', ico: 'fileAudio', none: '저장된 음원이 없어요', text: '이 기기에 음원을 보관하는 기능은 STEP 02에서 제공됩니다.' },
  { id: 'arr', label: '저장한 편곡', ico: 'arrange', none: '저장한 편곡이 없어요', text: '편곡 결과 저장과 다운로드는 STEP 05에서 제공됩니다.' },
  { id: 'log', label: '연습 기록', ico: 'practice', none: '연습 기록이 없어요', text: '연습 기록은 STEP 07에서 제공됩니다.' }
];
let tab = 'recent', query = '', sort = 'new';

export function render(el) {
  el.innerHTML = `
  <div class="view-head">
    <div><div class="eyebrow">Library</div><h1>작업 라이브러리</h1>
      <p>음원, 편곡, 연습 기록을 한곳에서 찾아 이어서 작업합니다.</p></div>
    <div class="actions">${soon(2)}</div>
  </div>
  <section class="surface">
    <div class="lib-bar">
      <div class="seg lib-tabs" role="tablist" aria-label="라이브러리 분류">
        ${TABS.map(t => `<button type="button" role="tab" id="lt-${t.id}" aria-controls="libList" aria-selected="${t.id === tab}" data-tab="${t.id}">${t.label}</button>`).join('')}
      </div>
      <span class="grow"></span>
      <label class="search">${icon('search')}<input class="input" type="search" placeholder="이름으로 검색" aria-label="프로젝트 검색" value="${esc(query)}" data-q></label>
      <select class="select sort" aria-label="정렬" data-sort>
        <option value="new">최근 순</option><option value="name">이름 순</option><option value="size">크기 순</option>
      </select>
    </div>
    <div id="libList" role="tabpanel" data-list></div>
  </section>
  <p class="note-line" style="margin-top:14px">${icon('shield')}<span>라이브러리는 이 기기의 브라우저에만 저장됩니다. 계정 동기화는 STEP 09 이후 제공 예정입니다.</span></p>`;

  $('[data-sort]', el).value = sort;
  const list = $('[data-list]', el);
  function items() {
    // 현재 세션에서 연 파일만 실제 항목으로 보여 줌 (아직 저장되지는 않음)
    if (tab !== 'recent' || !session.project) return [];
    return [{ name: session.project.name, format: session.project.file.format, size: session.project.file.size, time: Date.now() }];
  }
  function draw() {
    const t = TABS.find(x => x.id === tab);
    let rows = items().filter(r => r.name.toLowerCase().includes(query.trim().toLowerCase()));
    rows.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'ko') : sort === 'size' ? b.size - a.size : b.time - a.time);
    list.setAttribute('aria-labelledby', 'lt-' + tab);
    if (!rows.length) { list.innerHTML = empty({ ico: t.ico, title: query && items().length ? '검색 결과가 없어요' : t.none, text: t.text }); return; }
    list.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>이름</th><th>형식</th><th>크기</th><th>상태</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><a href="#/studio">${esc(r.name)}</a></td><td>${esc(r.format)}</td><td class="num">${fmtBytes(r.size)}</td><td class="dim">현재 세션 · 저장 안 됨</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  $$('[data-tab]', el).forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]', el).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
  $('[data-q]', el).addEventListener('input', e => { query = e.target.value; draw(); });
  $('[data-sort]', el).onchange = e => { sort = e.target.value; draw(); };
  draw();
}
