/* =========================================================
   MeloMR 2.0 — 앱 시작점과 해시 라우터
   주소 형식: index.html#/studio  (GitHub Pages에서 새로고침·직접 접속해도 404가 나지 않도록 해시 방식 사용)
   ========================================================= */
import { icon, hydrateIcons } from './icons.js';
import { $, $$, esc } from './ui.js';
import { bus, settings, setSetting, projectStatus, session } from './store.js';
import { mountPlayer } from './player/player.js';
import { restoreLast } from './data/project.js';
import { ROUTES, GROUPS } from './routes.js';
import { getAccount } from './data/account.js';
import { LANGS, getLang, setLang, applyHtmlLang, tr, UI, NAV, KO_ONLY } from './i18n.js';

const app = $('#app'), main = $('#main'), panel = $('#panel'), scrim = $('#scrim');
const mqTablet = matchMedia('(max-width:1199px)'), mqMobile = matchMedia('(max-width:767px)');
let current = null, cleanup = null;

/* ---------- 사이드바 · 하단 탭 ---------- */
function buildNav() {
  $('#sidebar').innerHTML = GROUPS.map(g => `
    <div class="nav-group">
      <h2>${g.label}</h2>
      <ul>${ROUTES.filter(r => r.group === g.id).map(r => `
        <li><a class="nav-link" href="#/${r.id}" data-route="${r.id}">${icon(r.icon)}<span>${r.title}</span><span class="ko">${esc(tr(NAV[r.id]) || r.ko)}</span></a></li>`).join('')}
      </ul>
    </div>`).join('') + `
    <div class="sidebar-foot">${tr(UI.foot)}<br><a href="classic.html">${tr(UI.classic)}</a> · <a href="tour.html">${tr(UI.tourBtn)}</a> · <a href="promo.html">${tr(UI.promoBtn)}</a></div>`;
  const tabs = ['home', 'studio', 'analysis', 'coach'];
  $('#tabbar').innerHTML = tabs.map(id => { const r = ROUTES.find(x => x.id === id); return `<a class="tab-link" href="#/${id}" data-route="${id}">${icon(r.icon)}<span>${r.title}</span></a>`; }).join('') +
    `<button class="tab-link" type="button" data-open-nav aria-controls="sidebar">${icon('menu')}<span>${tr(UI.menu)}</span></button>`;
  $('[data-open-nav]').onclick = () => setNav(true);
  if (current) $$('[data-route]').forEach(a => a.dataset.route === current.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}

/* ---------- 언어 선택 (한국어 · English · 中文 · 日本語) ---------- */
const TRANSLATED = new Set(['home', 'pricing']);   // 번역이 끝난 화면
function buildLang() {
  $('.top-actions').insertAdjacentHTML('afterbegin', `<label class="sr-only" for="langSel">${tr(UI.langLabel)}</label><select class="lang-sel" id="langSel">${LANGS.map(l => `<option value="${l.id}" lang="${l.html}">${l.label}</option>`).join('')}</select>`);
  const sel = $('#langSel'); sel.value = getLang();
  sel.onchange = () => setLang(sel.value);
}
function koOnlyNote(view) {
  if (getLang() === 'ko' || !current || TRANSLATED.has(current.id)) return;
  view.insertAdjacentHTML('afterbegin', `<p class="note-line ko-only" role="note">${icon('info')}<span>${esc(KO_ONLY[getLang()])}</span></p>`);
}
bus.on('lang', () => {
  $('#langSel').value = getLang(); $('label[for="langSel"]').textContent = tr(UI.langLabel);
  buildNav();
  rerender();
});

/* ---------- 드로어 열고 닫기 ---------- */
function setNav(open) {
  app.dataset.nav = open ? 'open' : 'closed';
  $('#menuBtn').setAttribute('aria-expanded', String(open));
  syncScrim();
  if (open) setTimeout(() => $('#sidebar .nav-link[aria-current="page"], #sidebar .nav-link')?.focus(), 60);
}
function panelMode() { return app.dataset.panel; }
function setPanel(open, { persist = false } = {}) {
  if (panelMode() === 'none') return;
  app.dataset.panel = open ? 'open' : 'closed';
  const btn = $('#panelBtn');
  btn.setAttribute('aria-expanded', String(open));
  btn.setAttribute('aria-label', open ? '작업 패널 접기' : '작업 패널 펼치기');
  btn.classList.toggle('on', open);
  if (persist && !mqTablet.matches) setSetting('panelOpen', open);
  syncScrim();
}
function overlayOpen() {
  return (mqMobile.matches && app.dataset.nav === 'open') || (mqTablet.matches && app.dataset.panel === 'open');
}
function syncScrim() {
  const on = overlayOpen();
  scrim.hidden = !on; requestAnimationFrame(() => scrim.classList.toggle('show', on));
}
scrim.onclick = () => { setNav(false); if (mqTablet.matches) setPanel(false); };
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (app.dataset.nav === 'open') { setNav(false); $('#menuBtn').focus(); }
  else if (mqTablet.matches && app.dataset.panel === 'open') { setPanel(false); $('#panelBtn').focus(); }
});
$('#menuBtn').onclick = () => setNav(app.dataset.nav !== 'open');
$('#panelBtn').onclick = () => setPanel(app.dataset.panel !== 'open', { persist: true });
[mqTablet, mqMobile].forEach(mq => mq.addEventListener('change', () => {
  setNav(false);
  if (panelMode() !== 'none') setPanel(!mqTablet.matches && settings.panelOpen);
}));

/* ---------- 헤더 ---------- */
function renderHeader() {
  $('#crumbView').textContent = current ? current.title : '';
  $('#crumbProject').textContent = session.project ? session.project.name : '새 프로젝트';
  const s = projectStatus(), chip = $('#projectStatus');
  chip.textContent = s.text; chip.dataset.tone = s.tone;
}
bus.on('session', () => { renderHeader(); if (current?.panel) renderPanel(); });
['project', 'selection', 'loading'].forEach(evt => bus.on(evt, () => { renderHeader(); if (evt !== 'loading' && current?.panel) renderPanelBody(); }));
/* 프로젝트 · 선택 구간이 바뀌면 스스로 갱신하지 않는 화면(Analysis · Arrange · Coach · Practice 등)을 다시 그림 */
['session', 'selection'].forEach(evt => bus.on(evt, () => { if (current && !current.selfManaged && current.id !== 'home') rerender(); }));
function rerender() {
  const view = main.querySelector('.view'); if (!view) return;
  const top = main.scrollTop, active = document.activeElement && document.activeElement.id;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  view.innerHTML = '';
  cleanup = current.render(view, { go: id => { location.hash = '#/' + id; } }) || null;
  koOnlyNote(view); hydrateIcons(view); main.scrollTop = top;
  if (active) document.getElementById(active)?.focus({ preventScroll: true });
}

/* ---------- 오른쪽 패널 ---------- */
function renderPanel() {
  if (!current?.panel) { panel.innerHTML = ''; return; }
  panel.innerHTML = `<div class="panel-head"><h2>${esc(current.panelTitle || '작업 패널')}</h2>
    <button class="icon-btn" type="button" data-close-panel aria-label="작업 패널 닫기">${icon('x')}</button></div><div data-panel-body></div>`;
  $('[data-close-panel]', panel).onclick = () => { setPanel(false, { persist: true }); $('#panelBtn').focus(); };
  current.panel($('[data-panel-body]', panel));
}
/* 패널 내용만 다시 그림 (스크롤 위치 유지) */
function renderPanelBody() {
  const body = $('[data-panel-body]', panel);
  if (!body || !current?.panel) return;
  const top = panel.scrollTop; current.panel(body); panel.scrollTop = top;
}

/* ---------- 라우팅 ---------- */
function routeFromHash() {
  const h = location.hash;
  if (!h || h === '#' || h === '#/') return 'home';
  if (!h.startsWith('#/')) return null;            // #main 같은 페이지 안 이동은 무시
  return decodeURIComponent(h.slice(2).split(/[?/]/)[0]);
}
function navigate() {
  let id = routeFromHash();
  if (id === null) { if (current) return; id = 'home'; }   // 첫 화면인데 해시가 경로가 아니면 홈
  const route = ROUTES.find(r => r.id === id) || ROUTES.find(r => r.id === 'notfound');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  current = route;
  document.title = route.id === 'home' ? 'MeloMR — AI Music Analysis & Coaching Studio' : `${route.title} · MeloMR`;
  $$('[data-route]').forEach(a => a.dataset.route === route.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));

  main.innerHTML = '';
  const view = document.createElement('div');
  view.className = 'view' + (route.wide ? ' wide' : '');
  main.appendChild(view);
  cleanup = route.render(view, { go: id => { location.hash = '#/' + id; } }) || null;
  koOnlyNote(view);
  hydrateIcons(view);
  main.scrollTop = 0;

  // 패널 표시 여부
  const btn = $('#panelBtn');
  if (route.panel) {
    btn.hidden = false;
    if (app.dataset.panel === 'none') app.dataset.panel = 'closed';
    setPanel(!mqTablet.matches && settings.panelOpen);
  } else { btn.hidden = true; app.dataset.panel = 'none'; syncScrim(); }
  renderPanel();
  renderHeader();
  setNav(false);
  // 키보드 사용자: 화면 전환 후 본문 제목으로 초점 이동
  if (navigate.started) { const h1 = view.querySelector('h1'); if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } }
  navigate.started = true;
}

/* 다른 화면에서 패널 내용을 갱신할 때 */
bus.on('panel', () => renderPanelBody());
function paintProfile() { const a = getAccount(), t = document.querySelector('.profile-text'); if (t) t.innerHTML = `<b>${esc(a.name || '게스트')}</b><small>로컬 프로필 · ${a.plan === 'pro' ? 'PRO(데모)' : 'FREE'}</small>`; }
bus.on('account', paintProfile); paintProfile();
bus.on('settings', ({ key }) => {
  if (key === 'reduceMotion' || key === '*') document.documentElement.dataset.motion = settings.reduceMotion ? 'reduce' : '';
});

/* ---------- 시작 ---------- */
document.documentElement.dataset.motion = settings.reduceMotion ? 'reduce' : '';
$('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });
applyHtmlLang();
hydrateIcons(document);
buildLang();
buildNav();
mountPlayer($('#player'));
window.addEventListener('hashchange', navigate);
navigate();
/* 새로고침 전에 열어 둔 저장 프로젝트 복원 (재생은 자동으로 시작하지 않음) */
restoreLast();
