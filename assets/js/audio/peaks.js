/* =========================================================
   파형 표시 데이터 (원본 음원 데이터와 분리해서 관리)
   - 실제 디코딩된 샘플에서 일정 개수(samplesPerPeak)마다 최솟값 · 최댓값을 구해 저장합니다.
   - 긴 음원에서도 화면이 멈추지 않게 약 8ms씩 나눠 계산하고 그 사이에 화면을 그릴 기회를 줍니다.
     (Web Worker로 보내면 채널 데이터를 통째로 복사해야 해서 메모리가 2배가 되므로 이 방식을 택함)
   - 확대 단계별로 8배씩 줄인 단계(level)를 미리 만들어 둡니다.
   ========================================================= */
export const BASE_SPP = 256;

export async function computePeaks(buffer, { signal, onProgress = () => {} } = {}) {
  const chs = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const n = buffer.length, spp = BASE_SPP, count = Math.ceil(n / spp);
  const data = new Float32Array(count * 2);
  let i = 0, start = performance.now();
  while (i < count) {
    const s = i * spp, e = Math.min(n, s + spp);
    let mn = 1, mx = -1;
    for (const c of chs) for (let k = s; k < e; k++) { const v = c[k]; if (v < mn) mn = v; if (v > mx) mx = v; }
    data[i * 2] = mn; data[i * 2 + 1] = mx; i++;
    if ((i & 255) === 0 && performance.now() - start > 8) {
      onProgress(i / count);
      await new Promise(r => setTimeout(r, 0));
      if (signal?.aborted) return null;
      start = performance.now();
    }
  }
  const levels = [{ spp, data }];
  while (levels[levels.length - 1].data.length / 2 > 2000) {
    const prev = levels[levels.length - 1].data, pc = prev.length / 2, c = Math.ceil(pc / 8), d = new Float32Array(c * 2);
    for (let j = 0; j < c; j++) {
      let mn = 1, mx = -1;
      for (let k = j * 8; k < Math.min(pc, j * 8 + 8); k++) { if (prev[k * 2] < mn) mn = prev[k * 2]; if (prev[k * 2 + 1] > mx) mx = prev[k * 2 + 1]; }
      d[j * 2] = mn; d[j * 2 + 1] = mx;
    }
    levels.push({ spp: levels[levels.length - 1].spp * 8, data: d });
  }
  let peak = 0; for (let j = 0; j < data.length; j++) peak = Math.max(peak, Math.abs(data[j]));
  onProgress(1);
  return { sampleRate: buffer.sampleRate, length: n, duration: buffer.duration, peak, levels };
}

/* 화면 한 칸(px)에 해당하는 시간 범위의 최솟값 · 최댓값 */
export function peaksForRange(wf, t0, t1, cols) {
  const sps = (t1 - t0) * wf.sampleRate / cols;              // 한 칸당 샘플 수
  let lv = wf.levels[0];
  for (const l of wf.levels) if (l.spp <= sps) lv = l;
  const out = new Float32Array(cols * 2), d = lv.data, cnt = d.length / 2;
  for (let x = 0; x < cols; x++) {
    const a = (t0 + (t1 - t0) * x / cols) * wf.sampleRate / lv.spp, b = (t0 + (t1 - t0) * (x + 1) / cols) * wf.sampleRate / lv.spp;
    let i0 = Math.floor(a), i1 = Math.max(i0 + 1, Math.ceil(b));
    if (i1 <= 0 || i0 >= cnt) { out[x * 2] = 0; out[x * 2 + 1] = 0; continue; }
    i0 = Math.max(0, i0); i1 = Math.min(cnt, i1);
    let mn = 1, mx = -1;
    for (let i = i0; i < i1; i++) { if (d[i * 2] < mn) mn = d[i * 2]; if (d[i * 2 + 1] > mx) mx = d[i * 2 + 1]; }
    out[x * 2] = mn; out[x * 2 + 1] = mx;
  }
  return out;
}
