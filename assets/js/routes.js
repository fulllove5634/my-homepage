/* 메뉴와 화면 목록. 새 화면은 views/ 에 만들고 여기에 한 줄 추가합니다. */
import * as home from './views/home.js';
import * as studio from './views/studio.js';
import * as analysis from './views/analysis.js';
import * as arrange from './views/arrange.js';
import * as coach from './views/coach.js';
import * as practice from './views/practice.js';
import * as library from './views/library.js';
import * as challenge from './views/challenge.js';
import * as pricing from './views/pricing.js';
import * as about from './views/about.js';
import * as settings from './views/settings.js';
import * as help from './views/help.js';
import * as notfound from './views/notfound.js';

export const GROUPS = [
  { id: 'workspace', label: 'WORKSPACE' },
  { id: 'explore', label: 'EXPLORE' },
  { id: 'system', label: 'SYSTEM' }
];

/* panel: 오른쪽 작업 패널을 쓰는 화면이면 패널 렌더 함수 */
export const ROUTES = [
  { id: 'home', group: 'workspace', title: 'Home', ko: '홈', icon: 'home', render: home.render },
  { id: 'studio', group: 'workspace', title: 'Studio', ko: '작업실', icon: 'studio', render: studio.render, selfManaged: true, panel: studio.panel, panelTitle: '음원 정보' },
  { id: 'analysis', group: 'workspace', title: 'Analysis', ko: '분석', icon: 'analysis', render: analysis.render, selfManaged: true, panel: analysis.panel, panelTitle: '분석 상세' },
  { id: 'arrange', group: 'workspace', title: 'Arrange', ko: '편곡', icon: 'arrange', render: arrange.render, selfManaged: true, panel: arrange.panel, panelTitle: '편곡 설정' },
  { id: 'coach', group: 'workspace', title: 'AI Coach', ko: '코칭', icon: 'coach', render: coach.render, selfManaged: true, panel: coach.panel, panelTitle: 'AI 연주 가이드' },
  { id: 'practice', group: 'workspace', title: 'Practice', ko: '연습', icon: 'practice', render: practice.render, selfManaged: true },
  { id: 'library', group: 'workspace', title: 'Library', ko: '라이브러리', icon: 'library', render: library.render, selfManaged: true },
  { id: 'challenge', group: 'explore', title: 'Challenge', ko: '게임', icon: 'challenge', render: challenge.render },
  { id: 'pricing', group: 'explore', title: 'Pricing', ko: '이용권', icon: 'pricing', render: pricing.render },
  { id: 'about', group: 'explore', title: 'About', ko: '소개', icon: 'about', render: about.render },
  { id: 'settings', group: 'system', title: 'Settings', ko: '설정', icon: 'settings', render: settings.render },
  { id: 'help', group: 'system', title: 'Help', ko: '도움말', icon: 'help', render: help.render },
  { id: 'notfound', group: null, title: '페이지 없음', ko: '', icon: 'alert', render: notfound.render }
];
