/* =========================================================
   신호 처리 기본 도구 (외부 라이브러리 없음)
   - FFT: 반복형 radix-2 (크기별 회전 인자 · 비트 반전 표 캐시)
   - 창 함수, 통계 도우미
   DOM을 쓰지 않으므로 Web Worker · 메인 스레드 · Node(테스트) 어디서나 동작
   ========================================================= */

const fftCache = new Map();
export function fft(n) {
  if (fftCache.has(n)) return fftCache.get(n);
  if (n & (n - 1)) throw new Error('FFT 크기는 2의 거듭제곱이어야 해요');
  const rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  /* re · im 배열을 제자리에서 변환. inverse=true면 역변환(1/n 배율 포함) */
  function run(re, im, inverse = false) {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    const sg = inverse ? -1 : 1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const wr = cos[t], wi = sg * sin[t];
          const a = s + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  const api = { n, run };
  fftCache.set(n, api);
  return api;
}

export function hann(n) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
  return w;
}

/* 신호 x의 [start, start+n) 구간에 창을 곱해 파워 스펙트럼(0..n/2)을 out에 씀. 범위 밖은 0 */
export function powerSpectrum(x, start, win, re, im, out) {
  const n = win.length, F = fft(n);
  for (let i = 0; i < n; i++) { const j = start + i; re[i] = j >= 0 && j < x.length ? x[j] * win[i] : 0; im[i] = 0; }
  F.run(re, im);
  for (let k = 0; k <= n / 2; k++) out[k] = re[k] * re[k] + im[k] * im[k];
  return out;
}

export const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; };
export function std(a) { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2; return a.length ? Math.sqrt(s / a.length) : 0; }
export function percentile(a, p) {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort(); const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
export const median = a => percentile(a, 0.5);
export function cosine(a, b) {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}
export function pearson(a, b) {
  const ma = mean(a), mb = mean(b); let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}
/* 포물선 보간으로 피크 위치 미세 조정: 세 점(y[i-1], y[i], y[i+1]) */
export function parabolic(y, i) {
  if (i <= 0 || i >= y.length - 1) return i;
  const a = y[i - 1], b = y[i], c = y[i + 1], d = a - 2 * b + c;
  return d === 0 ? i : i + 0.5 * (a - c) / d;
}
export const db = (p, floor = -120) => p > 0 ? Math.max(floor, 10 * Math.log10(p)) : floor;
export const round = (v, d = 2) => Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
