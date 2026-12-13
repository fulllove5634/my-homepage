/* =========================================================
   Studio — 핵심 작업 공간
   STEP 01: 파일 선택과 형식 확인(이름 · 형식 · 크기)까지만 실제로 처리합니다.
   디코딩 · 파형 계산 · MIDI 해석은 STEP 02에서 audio/ 모듈로 연결합니다. 가짜 파형은 그리지 않습니다.
   ========================================================= */
import { icon } from '../icons.js';
import { $, esc, badge, soon, empty, fmtBytes, toast } from '../ui.js';
import { session, setProject } from '../store.js';
import { player } from '../player/player.js';

export const ACCEPT = { mp3: 'MP3', wav: 'WAV', mid: 'MIDI', midi: 'MIDI' };
export const MAX_BYTES = 100 * 1024 * 1024;

/* 파일 확인: 확장자와 크기만 검사 (내용은 읽지 않음) */
export function checkFile(f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (!ACCEPT[ext]) return { error: `${f.name}: 지원하지 않는 형식이에요. MP3, WAV, MIDI(.mid) 파일을 선택해 주세요.` };
  if (f.size === 0) return { error: `${f.name}: 빈 파일이에요.` };
  if (f.size > MAX_BYTES) return { error: `${f.name}: 파일이 너무 커요 (${fmtBytes(f.size)}). 100MB 이하 파일을 선택해 주세요.` };
  return { file: { name: f.name, ext, format: ACCEPT[ext], size: f.size, type: f.type || '알 수 없음', lastModified: f.lastModified } };
}

export function render(el) {
  const draw = () => { el.innerHTML = session.project ? workspace() : intro(); bind(); };

  function intro() {
    return `
    <div class="view-head">
      <div><div class="eyebrow">Studio</div><h1>음악 작업실</h1><p>음원이나 MIDI 파일을 열면 이곳에서 파형 · 타임라인 · 피아노롤을 보며 분석, 편곡, 연습을 이어 갑니다.</p></div>
    </div>
    <div class="studio-intro">
      <div class="drop" data-drop tabindex="-1">
        <div class="drop-ico">${icon('upload')}</div>
        <b>음악 파일을 여기로 끌어다 놓으세요</b>
        <p>또는</p>
        <label class="btn btn-primary"><input type="file" accept=".mp3,.wav,.mid,.midi,audio/mpeg,audio/wav,audio/midi" data-file class="sr-only">${icon('folder')}파일 선택</label>
        <div class="formats">
          <span class="fmt"><b>MP3</b></span><span class="fmt"><b>WAV</b></span><span class="fmt"><b>MIDI</b><small>.mid</small></span>
          <span class="dim">· 최대 100MB · 피아노 단독 음원 우선 지원</span>
        </div>
        <p class="drop-note">${icon('alert')}지금은 파일 이름 · 형식 · 크기만 확인합니다. 재생과 파형 표시는 STEP 02에서 지원 예정입니다.</p>
        <p class="drop-err" data-err role="alert"></p>
      </div>
      <div class="studio-side">
        <div class="surface">
          <div class="surface-head"><h2>파일을 열면 제공되는 기능</h2></div>
          <ul class="checklist">
            <li>${icon('wave')}<span>실제 음원 파형과 타임라인</span>${soon(2)}</li>
            <li>${icon('keys')}<span>MIDI 피아노롤</span>${soon(2)}</li>
            <li>${icon('analysis')}<span>BPM · 조성 · 코드 · 음표 분석</span>${soon(3)}</li>
            <li>${icon('gauge')}<span>구간별 연주 난이도</span>${soon(4)}</li>
            <li>${icon('arrange')}<span>실력 맞춤 부분 편곡</span>${soon(5)}</li>
            <li>${icon('coach')}<span>AI 연주 코칭</span>${soon(6)}</li>
          </ul>
        </div>
        <div class="surface privacy">
          <div class="surface-head">${icon('shield')}<h2>개인정보 · 음원 처리 안내</h2></div>
          <div class="surface-body stack">
            <p>선택한 파일은 <b>이 브라우저 안에서만</b> 처리되며 서버로 전송되지 않습니다. 페이지를 새로고침하면 작업 내용이 사라집니다.</p>
            <p>계정과 클라우드 저장은 별도 동의 절차와 함께 STEP 09 이후 제공할 예정입니다.</p>
            <p>저작권이 있는 음원은 개인 연습 목적으로만 이용해 주세요.</p>
          </div>
        </div>
      </div>
    </div>
    <p class="note-line" style="margin-top:18px">${icon('info')}<span>파일이 없어도 <a href="#/analysis">Analysis</a>에서 코드 진행을 입력해 분석하고 미리 들어 볼 수 있어요.</span></p>`;
  }

  function workspace() {
    const f = session.project.file;
    return `
    <div class="view-head">
      <div><div class="eyebrow">Studio</div><h1 class="ellipsis">${esc(session.project.name)}</h1>
        <p class="row" style="gap:8px">${badge('symbolic', f.format)}<span class="num">${fmtBytes(f.size)}</span><span class="dim">· 분석 전</span></p></div>
      <div class="actions">
        <label class="btn btn-secondary btn-sm"><input type="file" accept=".mp3,.wav,.mid,.midi" data-file class="sr-only">${icon('folder')}다른 파일</label>
        <button class="btn btn-ghost btn-sm" type="button" data-close>${icon('x')}닫기</button>
      </div>
    </div>
    <p class="drop-err" data-err role="alert"></p>
    <div class="daw surface" data-drop>
      <div class="daw-toolbar">
        <div class="seg" role="group" aria-label="보기 단위">
          <button type="button" aria-pressed="true" disabled>초</button><button type="button" aria-pressed="false" disabled>마디</button>
        </div>
        <button class="btn btn-ghost btn-sm" type="button" disabled>${icon('target')}구간 선택</button>
        <span class="grow"></span>
        ${soon(2)}
      </div>
      <div class="daw-ruler"><span class="lane-label">타임라인</span><div class="ruler-track"><span class="dim">길이 정보 없음 — 파일 디코딩은 STEP 02</span></div></div>
      <div class="daw-lane">
        <span class="lane-label">${icon('wave')}파형</span>
        <div class="lane-body">${empty({ ico: 'wave', title: '파형 분석 전', text: '실제 오디오 데이터를 읽어 파형을 그리는 기능은 STEP 02에서 연결됩니다. 예시 파형을 대신 그리지 않습니다.', compact: true })}</div>
      </div>
      <div class="daw-lane tall">
        <span class="lane-label">${icon('keys')}피아노롤</span>
        <div class="lane-body roll">
          <div class="roll-keys" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => `<i class="${[1, 3, 6, 8, 10].includes(i % 12) ? 'blk' : ''}"></i>`).join('')}</div>
          <div class="roll-grid">${empty({ ico: 'keys', title: '음표 데이터 없음', text: 'MIDI는 STEP 02, 음원 채보는 STEP 03에서 피아노롤로 표시됩니다.', compact: true })}</div>
        </div>
      </div>
    </div>`;
  }

  function accept(fileList) {
    const f = fileList && fileList[0]; if (!f) return;
    const res = checkFile(f), err = $('[data-err]', el);
    if (res.error) { if (err) err.textContent = res.error; return; }
    setProject({ name: res.file.name, file: res.file });
    player.setPending({ name: res.file.name, format: res.file.format, kind: '' });
    draw(); toast('파일을 열었어요. 재생과 분석은 다음 개발 단계에서 연결됩니다.');
  }

  function bind() {
    el.querySelectorAll('[data-file]').forEach(inp => inp.addEventListener('change', () => { accept(inp.files); inp.value = ''; }));
    const close = $('[data-close]', el);
    if (close) close.onclick = () => { setProject(null); player.clear(); draw(); };
    const drop = $('[data-drop]', el);
    if (drop) {
      ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); if (t === 'dragleave' && drop.contains(e.relatedTarget)) return; drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => accept(e.dataTransfer.files));
    }
  }
  // 작업 공간 밖에 파일을 떨어뜨려 브라우저가 파일을 열어 버리는 것을 막음
  const stop = e => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); };
  window.addEventListener('dragover', stop); window.addEventListener('drop', stop);
  draw();
  return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
}

/* 오른쪽 패널: 선택한 음원 정보 · 선택 구간 · 분석 상태 */
export function panel(el) {
  const p = session.project;
  el.innerHTML = `
  <section class="psec">
    <h3>선택한 음원</h3>
    ${p ? `<dl class="kv">
      <dt>파일 이름</dt><dd>${esc(p.file.name)}</dd>
      <dt>형식</dt><dd>${esc(p.file.format)}</dd>
      <dt>크기</dt><dd class="num">${fmtBytes(p.file.size)}</dd>
      <dt>MIME 형식</dt><dd>${esc(p.file.type)}</dd>
      <dt>수정한 날짜</dt><dd class="num">${new Date(p.file.lastModified).toLocaleDateString('ko-KR')}</dd>
      <dt>길이</dt><dd class="muted">STEP 02에서 확인</dd>
      <dt>샘플레이트</dt><dd class="muted">STEP 02에서 확인</dd>
    </dl>` : empty({ ico: 'file', title: '선택한 음원 없음', text: '파일을 열면 이곳에 파일 정보가 표시됩니다.', compact: true })}
  </section>
  <section class="psec">
    <h3>선택 구간<span class="grow"></span>${soon(2)}</h3>
    <p>파형에서 구간을 드래그해 선택하는 기능이 연결되면 시작 · 끝 · 길이가 표시됩니다.</p>
  </section>
  <section class="psec">
    <h3>분석 상태</h3>
    <ul class="status-list">
      <li><span>디코딩 · 파형</span>${soon(2)}</li>
      <li><span>BPM · 조성 · 코드</span>${soon(3)}</li>
      <li><span>구간 난이도</span>${soon(4)}</li>
    </ul>
  </section>`;
}
