/* =========================================================
   다국어(한국어 · English · 中文 · 日本語)
   - 선택한 언어는 이 브라우저의 localStorage(melomr2.lang)에만 저장돼요.
   - 번역된 화면: 상단 메뉴 · Home · Pricing(요금제 · 이용권). 나머지 화면은 아직 한국어로만 제공돼요.
   ========================================================= */
import { bus } from './store.js';

export const LANGS = [
  { id: 'ko', label: '한국어', short: 'KO', html: 'ko' },
  { id: 'en', label: 'English', short: 'EN', html: 'en' },
  { id: 'zh', label: '中文', short: '中文', html: 'zh-CN' },
  { id: 'ja', label: '日本語', short: '日本語', html: 'ja' }
];
const KEY = 'melomr2.lang';
const valid = l => LANGS.some(x => x.id === l);
let lang = (() => { try { const s = localStorage.getItem(KEY); return valid(s) ? s : 'ko'; } catch { return 'ko'; } })();

export const getLang = () => lang;
export function setLang(l) {
  if (!valid(l) || l === lang) return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* 저장 불가 환경 */ }
  applyHtmlLang();
  bus.emit('lang', l);
}
export function applyHtmlLang() { document.documentElement.lang = LANGS.find(x => x.id === lang).html; }

/* tr({ko, en, zh, ja}) → 현재 언어 문구 (없으면 한국어) */
export const tr = d => (d == null ? '' : typeof d === 'string' ? d : (d[lang] ?? d.ko));
/* {p} 같은 자리 채우기 */
export const fill = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));

/* 원화 표기: 모든 언어에서 원(KRW) 그대로 */
export function won(n) {
  const v = Number(n).toLocaleString('en-US');
  return lang === 'ko' ? `${v}원` : `₩${v}`;
}

/* 아직 번역되지 않은 화면 위에 띄우는 한 줄 안내 */
export const KO_ONLY = {
  en: 'This screen is currently available in Korean only. Home and Pricing are translated.',
  zh: '此页面目前仅提供韩语版。首页和价格页已翻译。',
  ja: 'この画面は現在、韓国語のみの対応です。ホームと料金ページは翻訳済みです。'
};

/* 공통 UI 문구 */
export const UI = {
  langLabel: { ko: '언어', en: 'Language', zh: '语言', ja: '言語' },
  menu: { ko: '메뉴', en: 'Menu', zh: '菜单', ja: 'メニュー' },
  tourBtn: { ko: '관광 페이지 보기', en: 'View tourism page', zh: '查看旅游页面', ja: '観光ページを見る' },
  promoBtn: { ko: '홍보 영상 보기', en: 'Watch promo video', zh: '观看宣传视频', ja: 'プロモーション動画を見る' },
  gameBtn: { ko: '화음 게임 하기', en: 'Play the chord game', zh: '玩和弦游戏', ja: 'コードゲームをする' },
  classic: { ko: '이전 홈페이지 보기', en: 'Previous homepage', zh: '查看旧版主页', ja: '以前のホームページ' },
  foot: { ko: 'MeloMR 2.0 · 대학 창업과제 프로토타입', en: 'MeloMR 2.0 · University startup project prototype', zh: 'MeloMR 2.0 · 大学创业课题原型', ja: 'MeloMR 2.0 · 大学起業課題プロトタイプ' }
};

/* 메뉴 아래 작은 설명 (route id → 번역) */
export const NAV = {
  home: { ko: '홈', en: 'Start', zh: '首页', ja: 'ホーム' },
  studio: { ko: '작업실', en: 'Workspace', zh: '工作室', ja: '作業室' },
  analysis: { ko: '분석', en: 'Analyze', zh: '分析', ja: '分析' },
  arrange: { ko: '편곡', en: 'Arrange', zh: '改编', ja: '編曲' },
  coach: { ko: '코칭', en: 'Coaching', zh: '指导', ja: 'コーチング' },
  practice: { ko: '연습', en: 'Practice', zh: '练习', ja: '練習' },
  library: { ko: '라이브러리', en: 'Library', zh: '曲库', ja: 'ライブラリ' },
  challenge: { ko: '게임', en: 'Game', zh: '游戏', ja: 'ゲーム' },
  pricing: { ko: '이용권', en: 'Plans', zh: '套餐', ja: '料金' },
  about: { ko: '소개', en: 'About', zh: '介绍', ja: '紹介' },
  settings: { ko: '설정', en: 'Settings', zh: '设置', ja: '設定' },
  help: { ko: '도움말', en: 'Help', zh: '帮助', ja: 'ヘルプ' }
};
