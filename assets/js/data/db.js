/* =========================================================
   이 기기 저장소 (IndexedDB 'melomr2')
   - projects : 프로젝트 정보(이름 · 파일 정보 · 선택 구간 · 재생 위치 · MIDI 해석 결과 · 이후 단계 결과 자리)
   - files    : 원본 파일(Blob). 목록을 빠르게 읽도록 프로젝트 정보와 분리
   - recordings : 내 연습 녹음(Blob + 제목 · 구간 · 속도 · 메모 · 자기평가). 외부로 전송하지 않음
   다른 기기 · 브라우저와 동기화하지 않습니다. 브라우저 데이터를 지우면 함께 지워집니다.
   ========================================================= */
const DB_NAME = 'melomr2', DB_VERSION = 2;
export class StoreError extends Error { constructor(code, message) { super(message); this.code = code; } }

let dbp = null;
export function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); }
    catch (e) { reject(new StoreError('unavailable', '이 브라우저 환경에서는 기기 저장소(IndexedDB)를 쓸 수 없어요. 사생활 보호(시크릿) 모드이거나 저장이 차단되어 있을 수 있어요.')); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) { const s = db.createObjectStore('projects', { keyPath: 'id' }); s.createIndex('updatedAt', 'updatedAt'); }
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('recordings')) { const r = db.createObjectStore('recordings', { keyPath: 'id' }); r.createIndex('projectId', 'projectId'); }
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbp = null; }; resolve(db); };
    req.onerror = () => reject(new StoreError('unavailable', '기기 저장소를 열지 못했어요. 사생활 보호(시크릿) 모드이거나 저장 공간이 차단되어 있을 수 있어요.'));
    req.onblocked = () => reject(new StoreError('blocked', '다른 탭에서 MeloMR이 저장소를 사용 중이에요. 다른 탭을 닫고 다시 시도해 주세요.'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}

function wrapErr(e) {
  if (e instanceof StoreError) return e;
  const name = e && e.name;
  if (name === 'QuotaExceededError') return new StoreError('quota', '기기 저장 공간이 부족해 저장하지 못했어요. 필요 없는 프로젝트를 지우거나, 원본 파일 없이 저장해 보세요.');
  if (name === 'DataCloneError') return new StoreError('clone', '저장할 수 없는 데이터가 있어 저장하지 못했어요.');
  if (name === 'InvalidStateError') return new StoreError('unavailable', '저장소 연결이 끊겼어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
  return new StoreError('failed', `저장소 작업에 실패했어요. (${name || e})`);
}

async function tx(stores, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let t, result;
    try { t = db.transaction(stores, mode); } catch (e) { reject(wrapErr(e)); return; }
    t.oncomplete = () => resolve(result);
    t.onabort = t.onerror = () => reject(wrapErr(t.error));
    try { const r = fn(...stores.map(s => t.objectStore(s))); if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; }; else result = r; }
    catch (e) { try { t.abort(); } catch { /* 무시 */ } reject(wrapErr(e)); }
  });
}

export const db = {
  async list() { return (await tx(['projects'], 'readonly', s => s.getAll())) || []; },
  async get(id) { return tx(['projects'], 'readonly', s => s.get(id)); },
  async getFile(id) { const r = await tx(['files'], 'readonly', s => s.get(id)); return r ? r.blob : null; },
  async put(project, blob) {
    return tx(['projects', 'files'], 'readwrite', (ps, fs) => {
      ps.put(project);
      if (blob) fs.put({ id: project.id, blob, name: project.file.name, size: blob.size });
    });
  },
  async update(id, patch) {
    return tx(['projects'], 'readwrite', s => {
      const r = s.get(id);
      r.onsuccess = () => { if (r.result) s.put({ ...r.result, ...patch }); };
    });
  },
  async remove(id) {
    const recs = await this.recList(id).catch(() => []);
    return tx(['projects', 'files', 'recordings'], 'readwrite', (ps, fs, rs) => { ps.delete(id); fs.delete(id); recs.forEach(r => rs.delete(r.id)); });
  },
  async clear() { return tx(['projects', 'files', 'recordings'], 'readwrite', (ps, fs, rs) => { ps.clear(); fs.clear(); rs.clear(); }); },
  /* 녹음 (STEP 08) */
  async recList(projectId) { const all = (await tx(['recordings'], 'readonly', s => s.index('projectId').getAll(projectId))) || []; return all.sort((a, b) => b.createdAt - a.createdAt); },
  async recPut(rec) { return tx(['recordings'], 'readwrite', s => s.put(rec)); },
  async recRemove(id) { return tx(['recordings'], 'readwrite', s => s.delete(id)); }
};

export async function storageEstimate() {
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0 }; } } catch { /* 무시 */ }
  return null;
}
