/* 없는 주소로 들어왔을 때 */
import { empty } from '../ui.js';
export function render(el) {
  el.innerHTML = `<div class="view-head"><div><div class="eyebrow">404</div><h1>페이지를 찾을 수 없어요</h1></div></div>
  <section class="surface">${empty({ ico: 'alert', title: '주소를 다시 확인해 주세요', text: '왼쪽 메뉴에서 이동하거나 홈으로 돌아가세요.', extra: '<a class="btn btn-primary" href="#/home" style="margin-top:8px">홈으로</a>' })}</section>`;
}
