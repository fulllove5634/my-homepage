/* Home — 브랜드 소개와 서비스 이용을 연결하는 첫 화면 (한국어 · English · 中文 · 日本語) */
import { icon } from '../icons.js';
import { flowBar } from '../ui/flow.js';
import { openExample } from '../data/project.js';
import { bus } from '../store.js';
import { getLang, tr, UI } from '../i18n.js';

const L = (ko, en, zh, ja) => ({ ko, en, zh, ja });

const T = {
  kicker: L('MeloMR · AI 기반 개인 맞춤형 음악 분석 · 편곡 · 연습 플랫폼', 'MeloMR · AI-based personalized music analysis, arrangement and practice platform', 'MeloMR · 基于 AI 的个性化音乐分析 · 改编 · 练习平台', 'MeloMR ・ AIによるパーソナル音楽分析・編曲・練習プラットフォーム'),
  title: L('음악의 기준은,<br><span>당신.</span>', 'The standard of music<br>is <span>you.</span>', '音乐的标准，<br><span>是你。</span>', '音楽の基準は、<br><span>あなた。</span>'),
  lead: L('음악을 이해하고, 나에게 맞게 편곡하고, 내 수준에 맞게 연습하세요.', 'Understand the music, arrange it for yourself, and practice at your own level.', '理解音乐，按自己的需要改编，按自己的水平练习。', '音楽を理解し、自分に合わせて編曲し、自分のレベルで練習しましょう。'),
  sub: L('음악에 나를 맞추는 것이 아니라, 나에게 음악을 맞추다.', "Don't fit yourself to the music. Fit the music to you.", '不是让自己去迁就音乐，而是让音乐适合你。', '音楽に自分を合わせるのではなく、音楽を自分に合わせる。'),
  cta: L('음악 분석 시작하기', 'Start analyzing', '开始分析音乐', '音楽分析を始める'),
  try: L('예제로 체험하기', 'Try an example', '用示例体验', 'サンプルで体験する'),
  status: L('대학 디지털 창업실무 과제용 프로토타입이에요. 예제 MIDI로 분석 → 편곡 → 코칭 → 연습 → 녹음까지 회원가입 · 결제 없이 체험할 수 있어요. 결제는 모의(데모)이며 실제 청구가 없어요.',
    'A prototype for a university startup course. With the example MIDI you can try analysis → arrangement → coaching → practice → recording with no sign-up or payment. Checkout is a mock demo with no real charge.',
    '这是大学数字创业实务课题的原型。使用示例 MIDI，无需注册或付款即可体验分析 → 改编 → 指导 → 练习 → 录音。付款为模拟演示，不会真实扣费。',
    '大学のデジタル起業実務課題のプロトタイプです。サンプルMIDIで、分析 → 編曲 → コーチング → 練習 → 録音まで、会員登録・決済なしで体験できます。決済は模擬（デモ）で、実際の請求はありません。'),
  film: L('Brand film · 15초', 'Brand film · 15 sec', '品牌影片 · 15 秒', 'ブランドフィルム・15秒'),
  filmSize: L('재생하면 약 4.7MB를 내려받아요', 'About 4.7 MB downloads when played', '播放时约下载 4.7 MB', '再生すると約4.7MBをダウンロードします'),
  filmAria: L('MeloMR 홍보 영상 (15초 모션그래픽)', 'MeloMR promo video (15-second motion graphic)', 'MeloMR 宣传视频（15 秒动态图形）', 'MeloMR プロモーション動画（15秒モーショングラフィック）'),
  flow: L('서비스 흐름', 'How it works', '服务流程', 'サービスの流れ'),
  flowSub: L('하나의 프로젝트로 분석부터 연습 · 녹음까지 이어 가요', 'One project carries you from analysis to practice and recording', '一个项目贯穿从分析到练习 · 录音的全过程', 'ひとつのプロジェクトで分析から練習・録音までつながります'),
  diff: L('MeloMR의 차별점', 'What makes MeloMR different', 'MeloMR 的不同之处', 'MeloMRの特長'),
  cmp: L('MIDI와 MP3 · WAV, 무엇이 다를까요?', 'MIDI vs MP3 · WAV: what is different?', 'MIDI 与 MP3 · WAV 有什么不同？', 'MIDIとMP3・WAVは何が違う？'),
  cmpSub: L('실제로 구현된 범위를 정확히 안내해요', 'Exactly what is implemented today', '如实说明目前已实现的范围', '実際に実装されている範囲を正確にご案内します'),
  coachNote: L('AI Coach는 생성형 AI가 연결되어 있지 않은 <b>규칙 기반 개인 맞춤형 코칭</b>이에요. 녹음한 연주의 음정 · 리듬을 분석하지는 않고, 내가 직접 입력한 자기평가를 반영해요.',
    'AI Coach is <b>rule-based personalized coaching</b> with no generative AI connected. It does not analyze the pitch or rhythm of your recordings; it uses the self-assessment you enter.',
    'AI Coach 是<b>基于规则的个性化指导</b>，未连接生成式 AI。它不会分析录音的音准和节奏，而是参考你自己输入的自我评价。',
    'AI Coachは生成AIを接続していない<b>ルールベースのパーソナルコーチング</b>です。録音した演奏の音程・リズムは分析せず、自分で入力した自己評価を反映します。'),
  quick: L('바로 쓸 수 있는 기능', 'Ready to use', '即刻可用的功能', 'すぐに使える機能'),
  does: L('MeloMR이 하는 일', 'What MeloMR does', 'MeloMR 能做什么', 'MeloMRができること'),
  doesSub: L('음악을 대신 만들지 않고, 내가 연주할 음악을 이해하고 발전시키도록 도와요', 'It does not make music for you; it helps you understand and grow the music you play', '它不会替你创作音乐，而是帮助你理解并提升自己要演奏的音乐', '音楽を代わりに作るのではなく、自分が演奏する音楽を理解し、上達できるよう手助けします'),
  more: L('더 둘러보기', 'More to explore', '更多内容', 'もっと見る'),
  moreSub: L('기존 홈페이지에 있던 관광 페이지와 홍보 영상도 볼 수 있어요', 'The tourism page and promo video from the original homepage', '也可以查看原主页上的旅游页面和宣传视频', '元のホームページにあった観光ページとプロモーション動画も見られます')
};
const COL = { midi: 'MIDI', audio: 'MP3 · WAV' };
const CMP = [
  [L('분석', 'Analysis', '分析', '分析'), L('실제 음표로 계산 (코드 · 리듬 · 음역 · 동시 음 · 양손)', 'Computed from real notes (chords · rhythm · range · polyphony · hands)', '根据真实音符计算（和弦 · 节奏 · 音域 · 同时发声 · 双手）', '実際の音符から計算（コード・リズム・音域・同時発音・両手）'), L('소리에서 BPM · 조성 · 코드를 추정 (정확한 음표는 알 수 없음)', 'BPM, key and chords estimated from sound (exact notes unknown)', '从声音估算 BPM · 调性 · 和弦（无法得知准确音符）', '音からBPM・キー・コードを推定（正確な音符はわかりません）')],
  [L('맞춤형 편곡', 'Smart arrangement', '个性化改编', 'パーソナル編曲'), L('<b>실제 MIDI 음표를 바꿔 편곡</b> · 편곡본 재생 · .mid 다운로드', '<b>Rewrites the real MIDI notes</b> · play the arrangement · download .mid', '<b>修改真实 MIDI 音符进行改编</b> · 播放改编版 · 下载 .mid', '<b>実際のMIDI音符を書き換えて編曲</b>・編曲版の再生・.midダウンロード'), L('편곡 파일은 만들지 않고 <b>코드 간소화 제안</b>만 제공', 'No arrangement file; <b>chord simplification suggestions</b> only', '不生成改编文件，仅提供<b>和弦简化建议</b>', '編曲ファイルは作らず、<b>コード簡略化の提案</b>のみ')],
  [L('연습 속도', 'Practice speed', '练习速度', '練習速度'), L('음높이 유지, 합성음으로 재생', 'Pitch kept, played with a synth', '保持音高，用合成音播放', '音の高さはそのまま、合成音で再生'), L('음정 유지 시간 늘이기 (약한 울림 가능)', 'Time-stretch with pitch kept (slight echo possible)', '保持音高的时间拉伸（可能略有回响）', '音程を保ったまま速度変更（わずかな響きが出ることも）')]
];
const SERVICES = [
  { icon: 'analysis', en: 'Music Analysis', to: 'analysis', ko: L('음악 분석 · 개인별 난이도', 'Analysis · personal difficulty', '音乐分析 · 个人难度', '音楽分析・個人別難易度'),
    desc: L('BPM · 조성 · 코드와 마디별 난이도를 계산하고, 음악 자체의 난이도와 내가 느끼는 난이도를 나눠 보여 줘요.', 'Calculates BPM, key, chords and bar-by-bar difficulty, and separates how hard the music is from how hard it is for you.', '计算 BPM · 调性 · 和弦和逐小节难度，并区分音乐本身的难度与你感受到的难度。', 'BPM・キー・コードと小節ごとの難易度を計算し、曲そのものの難しさと自分にとっての難しさを分けて表示します。'),
    now: L('이용 가능 · MIDI는 음표 기반, MP3 · WAV는 추정', 'Available · MIDI from notes, MP3 · WAV estimated', '可用 · MIDI 基于音符，MP3 · WAV 为估算', '利用可・MIDIは音符ベース、MP3・WAVは推定') },
  { icon: 'arrange', en: 'Smart Arrange', to: 'arrange', ko: L('맞춤형 부분 편곡', 'Partial arrangement for you', '个性化局部改编', 'パーソナル部分編曲'),
    desc: L('주요 멜로디와 나머지 구간은 그대로 두고, 어려운 구간만 내 수준에 맞게 쉽게 바꿔요. 편곡 전후 난이도도 다시 계산해요.', 'Keeps the main melody and the rest as is, and simplifies only the hard parts to your level. Difficulty is recalculated before and after.', '保留主旋律和其他段落，只把难的部分改得适合你的水平，并重新计算改编前后的难度。', 'メインのメロディーとほかの部分はそのままに、難しい部分だけを自分のレベルに合わせてやさしくします。編曲前後の難易度も再計算します。'),
    now: L('이용 가능 · MIDI만 실제 편곡 / MP3 · WAV는 편곡 제안', 'Available · real arrangement for MIDI / suggestions for MP3 · WAV', '可用 · 仅 MIDI 可真实改编 / MP3 · WAV 为改编建议', '利用可・実際の編曲はMIDIのみ / MP3・WAVは提案') },
  { icon: 'coach', en: 'AI Music Coach', to: 'coach', ko: L('개인 맞춤형 코칭', 'Personal coaching', '个性化指导', 'パーソナルコーチング'),
    desc: L('내 분석 결과로 어디를 어떻게 연습할지 알려 줘요. 생성형 AI가 아니라 분석 데이터로 답하는 규칙 기반 코칭이에요.', 'Tells you where and how to practice from your analysis. Rule-based coaching from analysis data, not generative AI.', '根据你的分析结果告诉你练哪里、怎么练。这是基于分析数据的规则式指导，而非生成式 AI。', '分析結果から、どこをどう練習すればよいか教えます。生成AIではなく、分析データで答えるルールベースのコーチングです。'),
    now: L('이용 가능 · 규칙 기반 코칭', 'Available · rule-based', '可用 · 基于规则', '利用可・ルールベース') },
  { icon: 'practice', en: 'Practice & Record', to: 'practice', ko: L('연습 · 녹음', 'Practice · record', '练习 · 录音', '練習・録音'),
    desc: L('재생 속도 50~120% · 메트로놈 · 구간 반복으로 연습하고, 내 연주를 녹음해 원곡과 번갈아 들어요.', 'Practice with 50–120% speed, a metronome and loops, then record yourself and compare with the original.', '用 50~120% 播放速度 · 节拍器 · 区间循环练习，录下自己的演奏与原曲交替聆听。', '再生速度50〜120%・メトロノーム・区間リピートで練習し、自分の演奏を録音して原曲と聴き比べます。'),
    now: L('이용 가능 · 녹음은 이 기기에만 저장', 'Available · recordings stay on this device', '可用 · 录音仅保存在本设备', '利用可・録音はこの端末にのみ保存') }
];
const FLOW7 = [['upload', L('음악 업로드', 'Upload', '上传音乐', 'アップロード'), 'studio'], ['analysis', L('음악 분석', 'Analyze', '音乐分析', '音楽分析'), 'analysis'], ['target', L('개인별 난이도 진단', 'Personal difficulty', '个人难度诊断', '個人別難易度診断'), 'analysis'], ['arrange', L('맞춤형 부분 편곡', 'Smart arrangement', '个性化局部改编', 'パーソナル部分編曲'), 'arrange'], ['coach', L('AI Coach', 'AI Coach', 'AI Coach', 'AI Coach'), 'coach'], ['practice', L('개인 맞춤형 연습', 'Personal practice', '个性化练习', 'パーソナル練習'), 'practice'], ['mic', L('연주 녹음 · 기록', 'Record · log', '演奏录音 · 记录', '演奏録音・記録'), 'practice']];
const DIFFS = [
  [L('음악 난이도 ≠ 내 난이도', 'Music difficulty ≠ your difficulty', '音乐难度 ≠ 我的难度', '曲の難易度 ≠ 自分の難易度'), L('곡 자체의 난이도와, 내 수준에서 느끼는 난이도를 따로 계산해요.', 'The song’s own difficulty and how hard it is at your level are calculated separately.', '分别计算曲子本身的难度和你在自己水平上感受到的难度。', '曲そのものの難しさと、自分のレベルで感じる難しさを別々に計算します。')],
  [L('내 수준에 맞는 분석', 'Analysis at your level', '适合你水平的分析', '自分のレベルに合った分析'), L('연주 수준 · 경험 · 어려운 요소를 입력하면 같은 곡도 사람마다 다르게 진단해요.', 'Enter your level, experience and weak spots, and the same song is diagnosed differently for each person.', '输入演奏水平 · 经验 · 难点后，同一首歌也会因人而异地诊断。', '演奏レベル・経験・苦手な要素を入力すると、同じ曲でも人ごとに異なる診断をします。')],
  [L('어려운 곳만 편곡', 'Arrange only the hard parts', '只改编难的地方', '難しいところだけ編曲'), L('막히는 구간만 골라 쉽게 바꾸고, 멜로디와 나머지 구간은 그대로 둬요.', 'Only the passages you get stuck on are simplified; the melody and the rest stay.', '只挑出卡住的段落改得简单，旋律和其他段落保持不变。', 'つまずく区間だけを選んでやさしくし、メロディーとほかの区間はそのままにします。')],
  [L('실제 데이터로 비교', 'Compared with real data', '用真实数据对比', '実データで比較'), L('편곡 전후를 같은 분석 엔진으로 다시 계산해 난이도 변화를 보여 줘요.', 'Before and after are recalculated by the same engine to show the change in difficulty.', '用同一分析引擎重新计算改编前后，展示难度变化。', '編曲前後を同じ分析エンジンで再計算し、難易度の変化を示します。')],
  [L('분석에서 연습까지 하나로', 'From analysis to practice in one place', '从分析到练习一站完成', '分析から練習までひとつに'), L('분석 · 편곡 · 코칭 · 연습 · 녹음이 같은 프로젝트로 이어져요.', 'Analysis, arrangement, coaching, practice and recording share one project.', '分析 · 改编 · 指导 · 练习 · 录音都在同一个项目中衔接。', '分析・編曲・コーチング・練習・録音が同じプロジェクトでつながります。')],
  [L('솔직한 AI Coach', 'An honest AI Coach', '诚实的 AI Coach', '正直なAI Coach'), L('규칙 기반 코칭임을 밝히고, 측정하지 않은 값은 만들어 내지 않아요.', 'It says it is rule-based and never invents values it did not measure.', '明确说明是基于规则的指导，不会编造未测量的数值。', 'ルールベースであることを明示し、測定していない値は作り出しません。')]
];
const QUICK = [
  ['studio', 'wave', L('음악 불러오기 · 재생', 'Open · play music', '导入 · 播放音乐', '音楽の読み込み・再生'), L('MP3 · WAV 실제 파형, MIDI 피아노롤', 'Real MP3 · WAV waveform, MIDI piano roll', 'MP3 · WAV 真实波形，MIDI 钢琴卷帘', 'MP3・WAVの実波形、MIDIピアノロール')],
  ['studio', 'repeat', L('A-B 구간 반복', 'A-B loop', 'A-B 区间循环', 'A-B区間リピート'), L('끌어서 구간을 고르고 반복해서 들어요', 'Drag to pick a section and loop it', '拖动选择区间并循环聆听', 'ドラッグで区間を選んで繰り返し聴けます')],
  ['analysis', 'analysis', L('음악 분석 · 난이도 진단', 'Analysis · difficulty', '音乐分析 · 难度诊断', '音楽分析・難易度診断'), L('BPM · 조성 · 코드와 마디별 난이도', 'BPM, key, chords and bar difficulty', 'BPM · 调性 · 和弦与逐小节难度', 'BPM・キー・コードと小節別難易度')],
  ['challenge', 'challenge', 'CHORD CHALLENGE', L('30초 코드 구성음 게임', '30-second chord tone game', '30 秒和弦组成音游戏', '30秒コード構成音ゲーム')]
];

export function render(el) {
  const ko = getLang() === 'ko';
  el.innerHTML = `
  <section class="hero">
    <div class="hero-copy">
      <div class="hero-kicker">${tr(T.kicker)}</div>
      <h1 class="hero-title">${tr(T.title)}</h1>
      <p class="hero-lead">${tr(T.lead)}</p>
      <p class="hero-sub">${tr(T.sub)}</p>
      <div class="hero-ctas">
        <a class="btn btn-primary btn-lg" href="#/studio">${icon('upload')}${tr(T.cta)}</a>
        <button class="btn btn-secondary btn-lg" type="button" data-try>${icon('music')}${tr(T.try)}</button>
      </div>
      <p class="hero-status">${icon('info')}<span>${tr(T.status)}</span></p>
    </div>
    <figure class="hero-film">
      <video src="MeloMR_promo_15s.mp4" poster="MeloMR_promo_poster.jpg" controls playsinline preload="none" aria-label="${tr(T.filmAria)}"></video>
      <figcaption><span>${tr(T.film)}</span><span class="dim">${tr(T.filmSize)}</span></figcaption>
    </figure>
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.flow)}<small>${tr(T.flowSub)}</small></div>
    <ol class="flow7">${FLOW7.map(([ic, k, to]) => `<li><a href="#/${to}" style="display:flex;gap:6px;align-items:center;color:inherit">${icon(ic)}<span>${tr(k)}</span></a></li>`).join('')}</ol>
    ${ko ? `<div style="margin-top:12px">${flowBar('')}</div>` : ''}
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.diff)}</div>
    <div class="diff-grid">${DIFFS.map(([t, d]) => `<div><h3>${tr(t)}</h3><p class="small muted">${tr(d)}</p></div>`).join('')}</div>
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.cmp)}<small>${tr(T.cmpSub)}</small></div>
    <section class="surface"><div class="table-wrap"><table class="table">
      <thead><tr><th></th><th>${COL.midi}</th><th>${COL.audio}</th></tr></thead>
      <tbody>${CMP.map(([h, a, b]) => `<tr><th scope="row">${tr(h)}</th><td>${tr(a)}</td><td>${tr(b)}</td></tr>`).join('')}</tbody>
    </table></div></section>
    <p class="note-line" style="margin-top:12px">${icon('info')}<span>${tr(T.coachNote)}</span></p>
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.quick)}</div>
    <div class="quick">${QUICK.map(([to, ic, b, s]) => `
      <a class="quick-item" href="#/${to}">
        <span class="quick-ico">${icon(ic)}</span>
        <span class="quick-text"><b>${tr(b)}</b><small>${tr(s)}</small></span>
      </a>`).join('')}
    </div>
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.does)}<small>${tr(T.doesSub)}</small></div>
    <div class="services">
      ${SERVICES.map(s => `
      <a class="service" href="#/${s.to}">
        <span class="service-ico">${icon(s.icon)}</span>
        <span class="service-body">
          <b><span lang="en">${s.en}</span> <span class="service-ko">${tr(s.ko)}</span></b>
          <span class="service-desc">${tr(s.desc)}</span>
          <span class="service-now live">${tr(s.now)}</span>
        </span>
      </a>`).join('')}
    </div>
  </section>

  <section class="home-block">
    <div class="section-title">${tr(T.more)}<small>${tr(T.moreSub)}</small></div>
    <div class="home-links">
      <a class="btn btn-secondary" href="tour.html">${icon('arrowRight')}${tr(UI.tourBtn)}</a>
      <a class="btn btn-secondary" href="promo.html">${icon('film')}${tr(UI.promoBtn)}</a>
      <a class="btn btn-ghost" href="chord-challenge/">${icon('challenge')}${tr(UI.gameBtn)}</a>
    </div>
  </section>`;
  el.querySelector('[data-try]').onclick = () => { location.hash = '#/studio'; openExample('audio'); };
  // 저장된 프로젝트가 복원되면 작업 흐름 표시만 갱신 (영상 재생은 끊지 않음)
  const refresh = () => { const f = el.querySelector('.flowbar'); if (f) f.outerHTML = flowBar(''); };
  const offs = ['session', 'selection', 'project'].map(e => bus.on(e, refresh));
  return () => offs.forEach(f => f());
}
