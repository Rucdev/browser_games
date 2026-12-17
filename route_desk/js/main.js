// ROUTE DESK — 経路受付デスク
//
// 設計の芯（詳しくは DESIGN.md）
//   1. 却下には理由がいる: 却下するときは違反したルールを選ぶ。二択の当てずっぽうでは勝てない。
//   2. 照合で見抜く: 受付票・ポリシー・ピア台帳・ROA 一覧を突き合わせて、違和感を見つける。
//   3. 流れを止めない: 正解のたびに解説で止めない。ミスはインシデント票で即座に、詳しい解説は日報で。
//   4. 判断には結果がつく: 翌朝のニュース、病院・賄賂・監査の物語、エンディングに跳ね返る。
//   5. 毎回ちがう: 経路はルールエンジンから生成し、正解は常にエンジンが計算する。
import { contains, formatPrefix } from './net.js';
import { PEOPLE, ROUTES, TYPE_NAME, US } from './world.js';
import { RULES, RULE_ORDER, origin } from './rules.js';
import { DAYS, EVENTS, FREE_DAY, dayContext, endingFor, epilogue } from './days.js';
import { makeGenerator, mulberry32, scriptedCase } from './generator.js';
import { alertSvg, faceSvg } from './faces.js';
import { setMuted, sfx } from './audio.js';

const app = document.getElementById('app');
const $ = (sel) => app.querySelector(sel);
const $$ = (sel) => [...app.querySelectorAll(sel)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 却下理由のキーは日をまたいで固定（覚えた指が裏切られないように）
const KEYS = { RPKI: '1', BOGON_ASN: '2', BOGON_PFX: '3', TOO_LONG: '4', SPOOF: '5', IRR: '6', DEFAULT: '7', BLOCK: '8' };
const CODE_BY_KEY = Object.fromEntries(Object.entries(KEYS).map(([c, k]) => [k, c]));
const SAVE_KEY = 'routeDesk.save.v1';
const SET_KEY = 'routeDesk.settings.v1';
const BEST_KEY = 'routeDesk.best.v1';
const START_PT = 50;
const SHIFT_MIN = 480; // 9:00〜17:00
const FREE_WARNINGS = 2;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// ?debug=1&speed=20 で時計を速める（自動テスト用）
const DEBUG = new URLSearchParams(location.search);
const SPEED = DEBUG.has('debug') ? Number(DEBUG.get('speed') || 1) : 1;

function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key, v) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* 保存できない環境でも遊べる */
  }
}

const settings = { slow: false, mute: false, ...load(SET_KEY, {}) };
setMuted(settings.mute);

let screen = 'title';
let S = null; // 1 週間ぶんの進行
let R = null; // 1 シフトぶんの進行

function newRun(mode) {
  return {
    mode,
    dayIdx: 0,
    pt: START_PT,
    flags: {},
    total: { processed: 0, correct: 0, wrongReason: 0, accBad: 0, rejGood: 0 },
    lastLog: [],
    history: [],
    seed: Math.floor(Math.random() * 1e9),
  };
}

// ---------------------------------------------------------------- 共通パーツ

function feedHoles() {
  return '<div class="feed feed-l" aria-hidden="true"></div><div class="feed feed-r" aria-hidden="true"></div>';
}

function stampAccept(mid) {
  return `<svg class="stamp stamp-accept" viewBox="0 0 120 120" aria-hidden="true">
<g filter="url(#ink)">
<circle cx="60" cy="60" r="53" fill="none" stroke="currentColor" stroke-width="5"/>
<path d="M11 45 H109 M11 77 H109" stroke="currentColor" stroke-width="3"/>
<text x="60" y="37" text-anchor="middle" font-size="16" font-weight="800" fill="currentColor">経路受付</text>
<text x="60" y="68" text-anchor="middle" font-size="17" font-weight="800" fill="currentColor" class="stamp-mono">${esc(mid)}</text>
<text x="60" y="104" text-anchor="middle" font-size="22" font-weight="900" fill="currentColor">受理</text>
</g></svg>`;
}

function stampReject(label) {
  return `<svg class="stamp stamp-reject" viewBox="0 0 170 96" aria-hidden="true">
<g filter="url(#ink)">
<rect x="4" y="4" width="162" height="88" rx="7" fill="none" stroke="currentColor" stroke-width="5"/>
<rect x="12" y="12" width="146" height="72" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>
<text x="85" y="52" text-anchor="middle" font-size="36" font-weight="900" fill="currentColor" letter-spacing="10">却下</text>
<text x="85" y="75" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor">${esc(label)}</text>
</g></svg>`;
}

function faceOf(who, mood, size) {
  if (who === 'alert') return alertSvg(size);
  return faceSvg(PEOPLE[who].face, mood, size);
}

function clockStr(min) {
  const t = 9 * 60 + Math.floor(min);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function dayTitle(d) {
  return d.n === 0 ? 'フリープレイ' : `DAY ${d.n}（${d.weekday}）${d.title}`;
}

function ownerOf(prefix) {
  const r = ROUTES.filter((x) => contains(x.prefix, prefix)).sort((a, b) => b.prefix.len - a.prefix.len)[0];
  return r ? r.owner : null;
}

// ---------------------------------------------------------------- タイトル

function titleScreen() {
  screen = 'title';
  stopLoop();
  S = null;
  R = null;
  const save = load(SAVE_KEY, null);
  const best = load(BEST_KEY, null);
  app.innerHTML = `
<main class="screen title-screen">
  <div class="slip title-slip">
    ${feedHoles()}
    <header class="slip-head"><span>BGP UPDATE 受付票</span><span class="slip-no">No.0001　09:00</span></header>
    <h1 class="title-name"><span class="tape">ROUTE DESK</span><span class="title-ja">経路受付デスク</span></h1>
    <p class="title-lead">隣のネットワークから届く経路を、<br>受け入れるか、却下するか。<br>あなたの判子ひとつで、通信の行き先が決まる。</p>
    <div class="stamp-zone title-stamp">${stampAccept('DAY 1')}</div>
  </div>
  <nav class="title-menu" aria-label="メニュー">
    <button class="btn btn-primary" data-act="new">はじめから</button>
    ${save ? `<button class="btn" data-act="continue">つづきから<small>DAY ${save.dayIdx + 1} の朝から</small></button>` : ''}
    <button class="btn" data-act="free">フリープレイ<small>全ルール・3 分${best ? `・最高 ${best.pt} pt` : ''}</small></button>
  </nav>
  <div class="title-opts">
    <div class="opt" role="group" aria-label="制限時間">
      <span class="opt-label">制限時間</span>
      <button class="seg" data-act="slow" data-v="0" aria-pressed="${!settings.slow}">ふつう</button>
      <button class="seg" data-act="slow" data-v="1" aria-pressed="${settings.slow}">ゆっくり（1.5 倍）</button>
    </div>
    <div class="opt" role="group" aria-label="効果音">
      <span class="opt-label">効果音</span>
      <button class="seg" data-act="sound" data-v="1" aria-pressed="${!settings.mute}">あり</button>
      <button class="seg" data-act="sound" data-v="0" aria-pressed="${settings.mute}">なし</button>
    </div>
  </div>
  <p class="fineprint">登場する組織・AS 番号・アドレスはすべて架空です。</p>
</main>`;
  requestAnimationFrame(() => $('.title-stamp .stamp')?.classList.add('on'));
}

// ---------------------------------------------------------------- 朝のブリーフィング

const NEWS_BY_CODE = {
  RPKI: (l) => `${l.victim || l.prefix} 宛ての通信の一部が AS${l.origin} に流れる — 偽の経路がミナトネット経由で拡散`,
  IRR: (l) => `${l.nName} 経由の経路リークで通信が大回り、一部で遅延が 3 倍に`,
  DEFAULT: (l) => `ミナトネットの通信が一時 ${l.nName} に吸い込まれる — デフォルトルートの誤受理`,
  SPOOF: (l) => `${l.nName} を名乗る偽の経路で、通信が見知らぬネットワークを経由`,
  BOGON_PFX: (l) => `存在しないはずの ${l.prefix} 宛ての経路が、ミナトネットから外部に拡散`,
  BOGON_ASN: () => 'プライベートAS が残ったままの経路が拡散、一部のルータで経路が不安定に',
  TOO_LONG: () => '細切れの経路が大量に流入、ルータのメモリが逼迫',
  BLOCK: (l) =>
    l.nId === 'hayate'
      ? '契約が終わったハヤテ物流の経路が残ったまま — 社内で確認中'
      : '遮断中の灰色ネットワークス経由で迷惑メールが流入',
};
const SEVERITY = ['RPKI', 'IRR', 'DEFAULT', 'SPOOF', 'BOGON_PFX', 'BLOCK', 'BOGON_ASN', 'TOO_LONG'];

function consequenceNews(log) {
  if (!log || !log.length) return [];
  const items = [];
  if (log.some((l) => l.story === 'bribeRoute1' && l.verdict === 'accept')) {
    items.push({ tag: '障害', text: '灰色ネットワークス経由の迷惑メールが急増、ミナトネットの利用者にも被害', bad: true });
  }
  if (log.some((l) => l.story === 'bribeRoute2' && l.verdict === 'accept')) {
    items.push({ tag: '事件', text: 'みなと中央病院の患者向けサイトが偽サイトに — 通信が AS6660 へ誘導される', bad: true });
  }
  const acc = log
    .filter((l) => l.result === 'accBad' && !l.story)
    .sort((a, b) => SEVERITY.indexOf(a.vcode) - SEVERITY.indexOf(b.vcode));
  const seen = new Set();
  for (const l of acc) {
    if (seen.has(l.vcode)) continue;
    seen.add(l.vcode);
    items.push({ tag: '障害', text: NEWS_BY_CODE[l.vcode](l), bad: true });
    if (seen.size >= 2) break;
  }
  const rej = log.filter((l) => l.result === 'rejGood');
  if (rej.length) {
    const names = [...new Set(rej.map((l) => l.nName))].slice(0, 2).join('・');
    items.push({ tag: '苦情', text: `「つながらない」— ${names} の利用者から問い合わせが相次ぐ`, bad: true });
  }
  if (!acc.length && !items.some((i) => i.tag === '障害' || i.tag === '事件')) {
    items.push({ tag: '社内', text: '経路受付デスク、きのうは不正な経路の受け入れゼロ' });
  }
  return items;
}

function bulletinItems(ctx, d) {
  const items = ctx.blocks.map((b) => `<span class="code-chip">${KEYS.BLOCK}</span>${esc(b.label)}`);
  if (ctx.unblocked) items.push(`<s>AS${ctx.unblocked} を含む経路は拒否</s> → 本日解除`);
  for (const n of d.notes || []) items.push(esc(n));
  return items;
}

function ruleCard(code, ctx, kind) {
  const r = RULES[code];
  return `<article class="rule-card">
  <p class="rule-card-head"><span class="code-chip">${KEYS[code]}</span>${r.label}<span class="badge ${kind === 'NEW' ? 'badge-new' : 'badge-upd'}">${kind}</span></p>
  <div class="rule-cond">${r.cond(ctx)}</div>
  <p class="rule-real"><span>現実では</span>${r.real}</p>
</article>`;
}

function briefingScreen() {
  screen = 'briefing';
  stopLoop();
  const d = DAYS[S.dayIdx];
  const ctx = dayContext(d);
  store(SAVE_KEY, { ...S });
  const news = [...consequenceNews(S.lastLog), ...d.news(S)];
  const added = ctx.neighbors.filter((n) => n.from === d.n && d.n > 1);
  const notes = bulletinItems(ctx, d);
  const cards = [
    ...d.newRules.map((c) => ruleCard(c, ctx, 'NEW')),
    ...(d.updated || []).map((c) => ruleCard(c, ctx, '更新')),
  ];
  app.innerHTML = `
<main class="screen briefing">
  <header class="screen-head">
    <span class="tape tape-sm">ROUTE DESK</span>
    <h1>${dayTitle(d)}</h1>
    <p class="screen-sub">08:50　朝のブリーフィング　／　評価 ${S.pt} pt</p>
  </header>
  <div class="brief-grid">
    <section class="brief-col">
      <div class="news paper">
        <h2>けさのニュース</h2>
        <ul>${news.map((n) => `<li class="${n.bad ? 'is-bad' : ''}"><span class="news-tag">${n.tag}</span>${esc(n.text)}</li>`).join('')}</ul>
      </div>
      <div class="boss">
        <div class="boss-face">${faceSvg(PEOPLE.minami.face, 'normal', 72)}<p>${PEOPLE.minami.name}<span>${PEOPLE.minami.role}</span></p></div>
        <div class="boss-talk">${d.boss.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>
    </section>
    <section class="brief-col">
      ${cards.length ? `<h2 class="brief-h">きょうのルール変更</h2>${cards.join('')}` : '<h2 class="brief-h">ルール変更なし</h2>'}
      ${added.length ? `<p class="brief-added">ピア台帳に追加：${added.map((n) => `${n.name}（${TYPE_NAME[n.type]}）`).join('、')}</p>` : ''}
      ${notes.length ? `<div class="sticky"><p class="sticky-head">本日の通達</p><ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>` : ''}
      <p class="brief-cost">きょうの運用コスト ${d.cost} pt　／　シフト 09:00〜17:00</p>
    </section>
  </div>
  <div class="screen-actions"><button class="btn btn-primary btn-big" data-act="start">シフト開始</button></div>
</main>`;
  $('[data-act="start"]').focus();
}

// ---------------------------------------------------------------- 受付デスク（シフト）

function policySheet(ctx, d) {
  const notes = bulletinItems(ctx, d);
  const isNew = (c) => (ctx.newRules.includes(c) ? '<span class="badge badge-new">NEW</span>' : ctx.updated.includes(c) ? '<span class="badge badge-upd">更新</span>' : '');
  return `<section class="sheet" id="sheet-policy" role="tabpanel">
  <h2 class="sheet-title">受付ポリシー<small>${d.n ? `DAY ${d.n} 版` : '全ルール'}</small></h2>
  ${notes.length ? `<div class="sticky"><p class="sticky-head">本日の通達</p><ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>` : ''}
  <p class="sheet-lead">次のどれかに当たる経路は<b>却下</b>。どれにも当たらなければ<b>受理</b>。</p>
  <ol class="rules">
    ${RULE_ORDER.filter((c) => ctx.rules.has(c))
      .map(
        (c) => `<li class="rule" data-code="${c}"><span class="code-chip">${KEYS[c]}</span><div><p class="rule-name">${RULES[c].label}${isNew(c)}</p><div class="rule-cond">${RULES[c].cond(ctx)}</div></div></li>`,
      )
      .join('')}
  </ol>
</section>`;
}

function scopeOf(n, ctx) {
  if (n.type === 'transit') return `制限なし（フルルート）${ctx.rules.has('DEFAULT') ? '・デフォルトルート可' : ''}`;
  if (n.type === 'peer') return `Origin AS が ${n.asSet.map((a) => `<span class="mono" data-asn="${a}">${a}</span>`).join('・')}`;
  return `プレフィックス ${n.prefixes.map((p) => `<span class="mono">${p}</span>`).join('・')} の中`;
}

function registrySheet(ctx, d) {
  const showScope = ctx.rules.has('IRR');
  const ended = new Set(ctx.blocks.filter((b) => b.kind === 'neighbor').map((b) => b.id));
  return `<section class="sheet" id="sheet-registry" role="tabpanel" hidden>
  <h2 class="sheet-title">ピア台帳${showScope && ctx.newRules.includes('IRR') ? '<span class="badge badge-new">受け入れ範囲 NEW</span>' : ''}</h2>
  <ul class="ledger">
    ${ctx.neighbors
      .map(
        (n) => `<li class="peer${ended.has(n.id) ? ' is-ended' : ''}" data-peer="${n.id}">
      <p class="peer-head"><b>${n.name}</b><span class="type type-${n.type}">${TYPE_NAME[n.type]}</span>${d.n > 1 && n.from === d.n ? '<span class="badge badge-new">NEW</span>' : ''}<span class="peer-now">受信中</span></p>
      <dl class="peer-data">
        <div><dt>AS</dt><dd class="mono" data-asn="${n.asn}">${n.asn}</dd></div>
        <div><dt>NEXT_HOP</dt><dd class="mono" data-nh="${n.nh}">${n.nh}</dd></div>
        ${showScope ? `<div class="peer-scope"><dt>受け入れ範囲</dt><dd>${scopeOf(n, ctx)}</dd></div>` : ''}
      </dl>
      ${ended.has(n.id) ? '<span class="ended-stamp">契約終了</span>' : ''}
    </li>`,
      )
      .join('')}
  </ul>
  <p class="ledger-us">自社　${US.name}　AS <span class="mono" data-asn="${US.asn}">${US.asn}</span>　<span class="mono">${US.aggregate}</span></p>
</section>`;
}

function roaSheet(ctx) {
  if (!ctx.validatorDown) return '';
  const rows = ctx.roas.slice().sort((a, b) => a.prefix.addr - b.prefix.addr || a.prefix.len - b.prefix.len || a.asn - b.asn);
  return `<section class="sheet" id="sheet-roa" role="tabpanel" hidden>
  <h2 class="sheet-title">ROA 一覧<small>RPKI キャッシュの最終スナップショット</small></h2>
  <ol class="roa-steps">
    <li>経路のプレフィックスを<b>覆う</b> ROA を探す（同じか、より大きいプレフィックス）。なければ <b>NotFound</b>。</li>
    <li>Origin AS が一致し、長さが最大長以内の ROA が 1 つでもあれば <b>Valid</b>。</li>
    <li>覆う ROA があるのに、どれも合わなければ <b>Invalid</b>。</li>
  </ol>
  <table class="roa-table">
    <thead><tr><th>プレフィックス</th><th>最大長</th><th>Origin AS</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td class="mono">${r.p}</td><td class="mono">/${r.max}</td><td class="mono" data-asn="${r.asn}">${r.asn}</td></tr>`).join('')}</tbody>
  </table>
</section>`;
}

function deskScreen() {
  const d = R.day;
  const ctx = R.ctx;
  const codes = RULE_ORDER.filter((c) => ctx.rules.has(c));
  app.innerHTML = `
<div class="screen desk-screen">
  <header class="hud">
    <span class="tape tape-sm">ROUTE DESK</span>
    <span class="hud-day">${d.n ? `DAY ${d.n}` : 'FREE'}</span>
    <div class="hud-clock" aria-label="時刻"><span id="clock">09:00</span><span class="hud-bar"><i id="clockbar"></i></span></div>
    <div class="hud-stat">評価 <b id="pt">0</b> pt <span id="today" class="hud-today"></span></div>
    <div class="hud-stat" title="1 日 ${FREE_WARNINGS} 回までは警告だけで済む">警告 <span id="warn" class="warn-dots"></span></div>
    <div class="hud-stat">連続 <b id="streak">0</b></div>
    <div class="hud-btns">
      <button class="icon-btn" data-act="pause" aria-label="休憩（Esc）" title="休憩（Esc）">休憩</button>
      <button class="icon-btn" data-act="mute" aria-pressed="${settings.mute}" title="効果音（M）">${settings.mute ? '音 off' : '音 on'}</button>
    </div>
  </header>
  <div class="desk">
    <section class="work" aria-label="受付">
      <div class="coach" id="coach" hidden></div>
      <div class="chat" id="chat"></div>
      <div class="slot" id="slot"></div>
      <div class="controls">
        <div class="actions" id="actions">
          <button class="act act-accept" data-act="accept"><span class="act-ja">受理</span><span class="act-en">ACCEPT</span><kbd>A</kbd></button>
          <button class="act act-reject" data-act="reject"><span class="act-ja">却下</span><span class="act-en">REJECT</span><kbd>R</kbd></button>
        </div>
        <div class="reasons" id="reasons" hidden>
          <p class="reasons-head">却下の理由は？ <small>数字キーでも選べる</small></p>
          <div class="reason-grid">${codes
            .map((c) => `<button class="reason" data-act="reason" data-code="${c}"><span class="code-chip">${KEYS[c]}</span>${RULES[c].label}</button>`)
            .join('')}</div>
          <button class="reason-cancel" data-act="cancel">戻る <kbd>Esc</kbd></button>
        </div>
      </div>
      <div class="tray" id="tray" aria-live="polite"></div>
    </section>
    <aside class="binder" id="binder" aria-label="書類">
      <div class="tabs" role="tablist">
        <button class="tab" role="tab" data-act="tab" data-tab="policy" aria-selected="true">ポリシー<kbd>Q</kbd></button>
        <button class="tab" role="tab" data-act="tab" data-tab="registry" aria-selected="false">ピア台帳<kbd>W</kbd></button>
        ${ctx.validatorDown ? '<button class="tab" role="tab" data-act="tab" data-tab="roa" aria-selected="false">ROA 一覧<kbd>E</kbd></button>' : ''}
        <button class="tab tab-close" data-act="binder-close" aria-label="書類を閉じる">閉じる</button>
      </div>
      <div class="sheets">${policySheet(ctx, d)}${registrySheet(ctx, d)}${roaSheet(ctx)}</div>
    </aside>
  </div>
  <div class="overlay" id="overlay" hidden></div>
</div>`;
}

function startShift(day) {
  screen = 'shift';
  const ctx = dayContext(day);
  const seed = (S.seed + day.n * 7919 + (S.attempt || 0) * 104729) >>> 0;
  const rng = mulberry32(seed);
  R = {
    day,
    ctx,
    gen: makeGenerator(ctx, rng),
    duration: day.shift * (settings.slow ? 1.5 : 1),
    elapsed: 0,
    extraMinutes: 0,
    pause: new Set(),
    index: 0,
    caseNo: 0,
    current: null,
    busy: false,
    ending: false,
    log: [],
    events: [],
    mistakes: 0,
    streak: 0,
    bestStreak: 0,
    earned: 0,
    bonus: 0,
    penalty: 0,
    eventPt: 0,
    tutorialLeft: day.script.filter((s) => s.tutorial).length,
    dyn: { leak: 0, nanpoDown: false },
    event: null,
    fired: new Set(),
    lastTickMin: -1,
  };
  deskScreen();
  hud();
  if (R.tutorialLeft) R.pause.add('tutorial');
  startLoop();
  nextItem();
}

// ---- 時計

let rafId = 0;
let lastTs = 0;

function startLoop() {
  stopLoop();
  lastTs = 0;
  rafId = requestAnimationFrame(loop);
}
function stopLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

function gameMinutes() {
  return Math.min(SHIFT_MIN, (R.elapsed / R.duration) * SHIFT_MIN + R.extraMinutes);
}
const timeUp = () => gameMinutes() >= SHIFT_MIN;

function loop(ts) {
  if (!R) return;
  const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (!R.pause.size && !R.ending) R.elapsed += dt * SPEED;
  drawClock();
  if (timeUp() && !R.ending && !R.busy && !R.event) beginEnd();
  rafId = requestAnimationFrame(loop);
}

function drawClock() {
  const m = gameMinutes();
  const el = document.getElementById('clock');
  if (!el) return;
  el.textContent = clockStr(m);
  const bar = document.getElementById('clockbar');
  bar.style.transform = `scaleX(${1 - m / SHIFT_MIN})`;
  const late = m >= SHIFT_MIN - 60;
  el.parentElement.classList.toggle('is-late', late);
  const whole = Math.floor(m / 5);
  if (late && !R.pause.size && whole !== R.lastTickMin && !R.ending) {
    R.lastTickMin = whole;
    sfx.tick();
  }
}

// ---- HUD

function todayPt() {
  return R.earned + R.bonus - R.penalty + R.eventPt;
}

function hud() {
  if (!R) return;
  const t = todayPt();
  const base = S.mode === 'story' ? S.pt : 0;
  document.getElementById('pt').textContent = base + t;
  const today = document.getElementById('today');
  if (S.mode === 'story') {
    today.textContent = `きょう ${t >= 0 ? '+' : '−'}${Math.abs(t)}／コスト ${R.day.cost}`;
    today.classList.toggle('is-covered', t >= R.day.cost);
  } else today.textContent = '';
  document.getElementById('streak').textContent = R.streak;
  const warn = document.getElementById('warn');
  warn.innerHTML =
    R.mistakes > FREE_WARNINGS
      ? '<span class="warn-over">減点中</span>'
      : Array.from({ length: FREE_WARNINGS }, (_, i) => `<i class="${i < R.mistakes ? 'used' : ''}"></i>`).join('');
}

function floatText(text, cls = '') {
  const slot = document.getElementById('slot');
  if (!slot) return;
  const el = document.createElement('span');
  el.className = `float ${cls}`;
  el.textContent = text;
  slot.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// ---- 受付票

function slipHtml(u) {
  const path = u.path.map((a) => `<span class="asn" data-asn="${a}">${a}</span>`).join(' ');
  const rpki = R.ctx.validatorDown
    ? '<span class="rpki rpki-down">検証不能（バリデータ停止中）→ ROA 一覧で照合</span>'
    : `<span class="rpki rpki-${u.rpki.toLowerCase()}">${u.rpki}</span>`;
  return `<article class="slip" aria-label="BGP UPDATE 受付票">
  ${feedHoles()}
  <header class="slip-head"><span>BGP UPDATE 受付票</span><span class="slip-no">No.${String(R.caseNo).padStart(4, '0')}　${clockStr(gameMinutes())}</span></header>
  <p class="slip-from">受信元<b>${u.n.name}</b><span class="type type-${u.n.type}">${TYPE_NAME[u.n.type]}</span></p>
  <dl class="fields">
    <div class="row" data-f="prefix"><dt>PREFIX</dt><dd>${formatPrefix(u.prefix)}</dd></div>
    <div class="row" data-f="path"><dt>AS_PATH</dt><dd>${path}</dd></div>
    <div class="row" data-f="nh"><dt>NEXT_HOP</dt><dd><span data-nh="${u.nh}">${u.nh}</span></dd></div>
    <div class="row" data-f="comm"><dt>COMMUNITY</dt><dd>${u.comms.length ? u.comms.map(esc).join('　') : '—'}</dd></div>
    <div class="row" data-f="rpki"><dt>RPKI</dt><dd>${rpki}</dd></div>
  </dl>
  <div class="stamp-zone"></div>
</article>`;
}

function renderChat(say) {
  const chat = document.getElementById('chat');
  if (!say) {
    chat.innerHTML = '<p class="chat-empty">メッセージなし</p>';
    return;
  }
  const p = PEOPLE[say.who];
  chat.innerHTML = `<div class="chat-face">${faceSvg(p.face, say.mood, 52)}</div>
<div class="chat-body"><p class="chat-who">${p.name}<span>${p.role}</span></p><p class="chat-text">${esc(say.text)}</p></div>`;
}

function setControls(on) {
  $$('.act, .reason').forEach((b) => (b.disabled = !on));
}

function nextItem() {
  if (!R || R.ending) return;
  if (timeUp()) {
    beginEnd();
    return;
  }
  const d = R.day;
  if (d.special === 'leak') {
    R.dyn.nanpoDown = !!S.flags.nanpoDown;
    R.dyn.leak = R.index >= 4 && !S.flags.nanpoDown && !S.flags.leakStopped ? 0.4 : 0;
  }
  // 処理が遅くても物語の電話は取りこぼさない：決まった時刻を過ぎたら先に鳴らす
  const late = d.script.find((s) => s.event && !R.fired.has(s.event) && s.at > R.index && gameMinutes() >= (s.min ?? 330));
  if (late) {
    R.fired.add(late.event);
    presentEvent(late.event);
    return;
  }
  let sc = d.script.find((s) => s.at === R.index);
  R.index++;
  if (sc && sc.event) {
    if (!R.fired.has(sc.event)) {
      R.fired.add(sc.event);
      presentEvent(sc.event);
      return;
    }
    sc = null;
  }
  let u;
  if (sc) {
    const say = typeof sc.say === 'function' ? sc.say(S) : sc.say;
    if (sc.n === 'nanpo' && R.dyn.nanpoDown) u = R.gen.next(R.dyn);
    else u = scriptedCase({ ...sc, say }, R.ctx);
  } else {
    u = R.gen.next(R.dyn);
  }
  presentCase(u);
}

function presentCase(u) {
  R.current = u;
  R.caseNo++;
  R.busy = false;
  $$('.peer.is-current').forEach((el) => el.classList.remove('is-current'));
  $(`.peer[data-peer="${u.n.id}"]`)?.classList.add('is-current');
  renderChat(u.say);
  const slot = document.getElementById('slot');
  slot.innerHTML = slipHtml(u);
  if (!reducedMotion()) slot.firstElementChild.classList.add('enter');
  sfx.print();
  setControls(true);
  if (u.tutorial) showCoach(u.tutorial, false);
  else hideCoach();
}

// ---- 研修（1 日目の最初の数件）

function showCoach(t, retry) {
  const coach = document.getElementById('coach');
  const total = R.day.script.filter((s) => s.tutorial).length;
  const step = total - R.tutorialLeft + 1;
  coach.hidden = false;
  coach.innerHTML = `<p class="coach-step">研修 ${step} / ${total}<span>時計は止まっています</span></p><p class="coach-text">${retry ? '<b>もう一度。</b>' : ''}${esc(t.text)}</p>`;
  $$('.row.is-coached').forEach((el) => el.classList.remove('is-coached'));
  for (const f of t.fields) $(`.slip .row[data-f="${f}"]`)?.classList.add('is-coached');
  if (retry && !reducedMotion()) {
    coach.classList.remove('shake');
    void coach.offsetWidth;
    coach.classList.add('shake');
  }
}

function hideCoach() {
  const coach = document.getElementById('coach');
  if (coach && !coach.classList.contains('is-final')) coach.hidden = true;
}

// ---- 判定

function judge(u, verdict, code) {
  const v = u.violations;
  if (verdict === 'accept') return v.length ? 'accBad' : 'ok';
  if (!v.length) return 'rejGood';
  return v.some((x) => x.code === code) ? 'ok' : 'wrongReason';
}

function explain(u, code, result) {
  const v = u.violations;
  if (result === 'accBad') {
    return { head: '受理したが、却下すべき経路だった', lines: v.map((x) => `${RULES[x.code].label}：${x.msg}`) };
  }
  if (result === 'rejGood') {
    return { head: `却下したが、問題のない経路だった（選んだ理由：${RULES[code].label}）`, lines: [RULES[code].pass(u, R.ctx)] };
  }
  if (result === 'wrongReason') {
    return {
      head: `却下は正しいが、理由が違う（選んだ理由：${RULES[code].label}）`,
      lines: [`${RULES[code].label} には当たらない：${RULES[code].pass(u, R.ctx)}`, ...v.map((x) => `正しくは ${RULES[x.code].label}：${x.msg}`)],
    };
  }
  return null;
}

async function decide(verdict, code) {
  if (!R || R.busy || !R.current || R.ending || R.event || R.pause.has('menu')) return;
  const u = R.current;
  closeReasons();

  if (u.tutorial) {
    const exp = u.tutorial.expect;
    const right = exp === 'accept' ? verdict === 'accept' : verdict === 'reject' && code === exp;
    if (!right) {
      sfx.warnSoft();
      showCoach(u.tutorial, true);
      return;
    }
  }

  R.busy = true;
  setControls(false);
  const result = judge(u, verdict, code);
  const ex = explain(u, code, result);
  R.log.push({
    no: R.caseNo,
    time: clockStr(gameMinutes()),
    verdict,
    code: code || null,
    result,
    story: u.story || null,
    nName: u.n.name,
    nId: u.n.id,
    prefix: formatPrefix(u.prefix),
    path: u.path.join(' '),
    origin: origin(u),
    vcode: u.violations[0]?.code || null,
    victim: ownerOf(u.prefix),
    ex,
  });
  if (u.story) S.flags[u.story] = verdict;

  const slip = document.querySelector('#slot .slip');
  const zone = slip.querySelector('.stamp-zone');
  zone.innerHTML = verdict === 'accept' ? stampAccept(clockStr(gameMinutes())) : stampReject(RULES[code].label);
  const stamp = zone.firstElementChild;
  stamp.style.setProperty('--rot', `${(Math.random() * 14 - 7).toFixed(1)}deg`);
  requestAnimationFrame(() => stamp.classList.add('on'));
  if (!reducedMotion()) slip.classList.add('thump');
  sfx.stamp();

  score(result, u, ex);
  hud();

  await wait(reducedMotion() ? 200 : 420);
  if (!R) return;
  if (!reducedMotion()) slip.classList.add(verdict === 'accept' ? 'out-accept' : 'out-reject');
  await wait(reducedMotion() ? 50 : 300);
  if (!R) return;

  if (u.tutorial) {
    R.tutorialLeft--;
    if (!R.tutorialLeft) finishTutorial();
  }
  R.current = null;
  R.busy = false;
  if (timeUp()) beginEnd();
  else nextItem();
}

function score(result, u, ex) {
  if (result === 'ok') {
    R.streak++;
    R.bestStreak = Math.max(R.bestStreak, R.streak);
    R.earned += 10;
    floatText('+10');
    if (R.streak % 5 === 0) {
      R.bonus += 5;
      const n = R.streak;
      setTimeout(() => {
        floatText(`${n} 連続 +5`, 'float-bonus');
        sfx.bonus();
      }, 180);
    }
    return;
  }
  R.streak = 0;
  if (result === 'wrongReason') {
    incident('reason', '根拠ちがい', u, ex, '±0');
    sfx.warnSoft();
    return;
  }
  R.mistakes++;
  const free = R.mistakes <= FREE_WARNINGS;
  if (!free) R.penalty += 10;
  incident(result, result === 'accBad' ? '誤受理' : '誤却下', u, ex, free ? `警告 ${R.mistakes}/${FREE_WARNINGS}` : '減点 −10');
  sfx.error();
  if (!reducedMotion()) {
    const work = $('.work');
    work.classList.remove('jolt');
    void work.offsetWidth;
    work.classList.add('jolt');
  }
}

function incident(kind, title, u, ex, tail) {
  const tray = document.getElementById('tray');
  const el = document.createElement('div');
  el.className = `incident incident-${kind}`;
  el.innerHTML = `<p class="incident-head"><b>${title}</b><span class="mono">${formatPrefix(u.prefix)}</span><span class="incident-tail">${tail}</span></p>
<p class="incident-body">${esc(ex.lines[ex.lines.length > 1 && kind === 'reason' ? 1 : 0])}</p>`;
  tray.prepend(el);
  while (tray.children.length > 3) tray.lastElementChild.remove();
}

function finishTutorial() {
  R.pause.delete('tutorial');
  const coach = document.getElementById('coach');
  coach.hidden = false;
  coach.classList.add('is-final');
  coach.innerHTML = '<p class="coach-step">研修おわり<span>時計が動き出した</span></p><p class="coach-text">17:00 まで、正確に、できるだけ多く。迷ったら書類（ポリシー・ピア台帳）を見ること。却下は数字キーで理由を直接選べる。</p>';
  $$('.row.is-coached').forEach((el) => el.classList.remove('is-coached'));
  setTimeout(() => {
    coach.classList.remove('is-final');
    if (!R?.current?.tutorial) coach.hidden = true;
  }, 6000);
}

// ---- 却下理由メニュー

function openReasons() {
  if (!R || R.busy || !R.current || R.ending || R.event) return;
  document.getElementById('actions').hidden = true;
  const box = document.getElementById('reasons');
  box.hidden = false;
  box.querySelector('.reason')?.focus();
}

function closeReasons() {
  const box = document.getElementById('reasons');
  if (!box || box.hidden) return;
  box.hidden = true;
  document.getElementById('actions').hidden = false;
}

// ---- 書類

function showTab(tab) {
  const binder = document.getElementById('binder');
  const btn = binder?.querySelector(`.tab[data-tab="${tab}"]`);
  if (!btn) return;
  const narrow = window.matchMedia('(max-width: 880px)').matches;
  if (narrow && binder.classList.contains('is-open') && btn.getAttribute('aria-selected') === 'true') {
    binder.classList.remove('is-open');
    return;
  }
  binder.querySelectorAll('.tab[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === btn)));
  binder.querySelectorAll('.sheet').forEach((s) => (s.hidden = s.id !== `sheet-${tab}`));
  binder.classList.add('is-open');
}

// ---- イベント（電話・チャット・アラート）

function presentEvent(id) {
  const ev = EVENTS[id];
  const choices = typeof ev.choices === 'function' ? ev.choices(S) : ev.choices;
  R.event = { id, ev, choices, done: false };
  R.current = null;
  R.pause.add('event');
  setControls(false);
  hideCoach();
  sfx.ring();
  const p = PEOPLE[ev.who];
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `<div class="event-card${ev.who === 'alert' ? ' is-alert' : ''}" role="dialog" aria-modal="true" aria-labelledby="ev-title">
  <header class="event-head">${faceOf(ev.who, ev.mood, 60)}
    <div><p class="event-kind" id="ev-title">${ev.title}</p>${p ? `<p class="event-who">${p.name}<span>${p.role}</span></p>` : ''}</div>
  </header>
  <p class="event-text">${esc(ev.text(S))}</p>
  <div class="event-choices">${choices.map((c, i) => `<button class="btn event-choice" data-act="choice" data-i="${i}"><kbd>${i + 1}</kbd>${esc(c.label)}</button>`).join('')}</div>
</div>`;
  overlay.hidden = false;
  overlay.querySelector('.event-choice')?.focus();
}

function chooseEvent(i) {
  if (!R?.event || R.event.done) return;
  const { id, choices } = R.event;
  const choice = choices[i];
  if (!choice) return;
  const res = choice.apply(S) || {};
  R.event.done = true;
  if (res.flags) Object.assign(S.flags, res.flags);
  if (res.pt) R.eventPt += res.pt;
  if (res.minutes) R.extraMinutes += res.minutes;
  R.events.push({ id, title: R.event.ev.title, label: choice.label, pt: res.pt || 0, correct: res.correct, text: res.text, minutes: res.minutes || 0 });
  if (res.correct === true) sfx.bonus();
  else if (res.correct === false) sfx.error();
  else sfx.click();
  hud();
  const parts = [];
  if (res.pt) parts.push(`評価 ${res.pt > 0 ? '+' : '−'}${Math.abs(res.pt)} pt`);
  if (res.minutes) parts.push(`時計 +${res.minutes} 分`);
  const card = document.querySelector('.event-card');
  card.querySelector('.event-choices').outerHTML = `<div class="event-result${res.correct === false ? ' is-bad' : ''}">
  <p class="event-picked">${esc(choice.label)}</p>
  <p>${esc(res.text || '')}</p>
  ${parts.length ? `<p class="event-delta">${parts.join('　')}</p>` : ''}
  <button class="btn btn-primary" data-act="event-close">業務に戻る <kbd>Enter</kbd></button>
</div>`;
  card.querySelector('[data-act="event-close"]').focus();
}

function closeEvent() {
  if (!R?.event?.done) return;
  R.event = null;
  R.pause.delete('event');
  document.getElementById('overlay').hidden = true;
  if (timeUp()) beginEnd();
  else nextItem();
}

// ---- 休憩

function pauseMenu() {
  if (!R || R.ending || R.event || R.pause.has('menu')) return;
  closeReasons();
  R.pause.add('menu');
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `<div class="pause-card" role="dialog" aria-modal="true" aria-label="休憩中">
  <p class="pause-title">休憩中</p>
  <p>時計は止まっています。</p>
  <div class="pause-keys">
    <p><kbd>A</kbd> 受理　<kbd>R</kbd> 却下（理由を選ぶ）　<kbd>1</kbd>〜<kbd>8</kbd> その理由で即却下</p>
    <p><kbd>Q</kbd> ポリシー　<kbd>W</kbd> ピア台帳　<kbd>E</kbd> ROA 一覧　<kbd>M</kbd> 効果音</p>
    <p>受付票や書類の AS 番号・アドレスにマウスを重ねると、同じ番号が光る。</p>
  </div>
  <div class="pause-actions">
    <button class="btn btn-primary" data-act="resume">再開する <kbd>Esc</kbd></button>
    <button class="btn" data-act="quit">タイトルへ戻る<small>${S.mode === 'story' ? 'きょうの業務はやり直しになる' : 'この回の記録は残らない'}</small></button>
  </div>
</div>`;
  overlay.hidden = false;
  overlay.querySelector('[data-act="resume"]').focus();
}

function resume() {
  if (!R?.pause.has('menu')) return;
  R.pause.delete('menu');
  document.getElementById('overlay').hidden = true;
}

// ---- 終業

function beginEnd() {
  if (!R || R.ending) return;
  R.ending = true;
  R.current = null;
  closeReasons();
  setControls(false);
  const coach = document.getElementById('coach');
  if (coach) coach.hidden = true;
  sfx.bell();
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `<div class="shift-end" role="dialog" aria-modal="true" aria-label="終業">
  <p class="shift-end-time">17:00</p>
  <p>終業のベルが鳴った。</p>
  <button class="btn btn-primary" data-act="report">日報を見る <kbd>Enter</kbd></button>
</div>`;
  overlay.hidden = false;
  overlay.querySelector('[data-act="report"]').focus();
}

// ---------------------------------------------------------------- 日報

function dayRank(acc, n) {
  if (n >= 8 && acc >= 0.95) return 'S';
  if (acc >= 0.85) return 'A';
  if (acc >= 0.7) return 'B';
  return 'C';
}

function reportScreen() {
  if (!R) return;
  screen = 'report';
  stopLoop();
  const d = R.day;
  const log = R.log;
  const n = log.length;
  const count = (r) => log.filter((l) => l.result === r).length;
  const ok = count('ok');
  const wrongReason = count('wrongReason');
  const accBad = count('accBad');
  const rejGood = count('rejGood');
  const acc = n ? ok / n : 0;
  const rank = dayRank(acc, n);
  const today = todayPt();
  const story = S.mode === 'story';
  let verdict = '';
  let next = '';

  if (story) {
    S.pt += today - d.cost;
    const t = S.total;
    t.processed += n;
    t.correct += ok;
    t.wrongReason += wrongReason;
    t.accBad += accBad;
    t.rejGood += rejGood;
    S.history.push({ day: d.n, n, ok, rank, pt: today - d.cost });
    S.lastLog = log.map(({ ex, ...rest }) => rest);
    if (S.pt < 0) {
      verdict = '<p class="report-verdict is-bad">評価がマイナスになった。</p>';
      next = '<button class="btn btn-primary btn-big" data-act="gameover">つづける</button>';
    } else if (S.dayIdx >= DAYS.length - 1) {
      next = '<button class="btn btn-primary btn-big" data-act="ending">1 週間の結果へ</button>';
    } else {
      S.dayIdx++;
      next = `<button class="btn btn-primary btn-big" data-act="next-day">DAY ${S.dayIdx + 1} へ</button>`;
    }
  } else {
    const best = load(BEST_KEY, null);
    const isBest = !best || today > best.pt;
    if (isBest) store(BEST_KEY, { pt: today, acc: Math.round(acc * 100) });
    verdict = `<p class="report-verdict">${isBest ? '自己ベスト更新！' : `自己ベスト ${best.pt} pt`}</p>`;
    next = '<button class="btn btn-primary btn-big" data-act="free">もう一度</button><button class="btn" data-act="title">タイトルへ</button>';
  }

  const mistakes = log.filter((l) => l.result !== 'ok');
  const resultLabel = { accBad: '誤受理', rejGood: '誤却下', wrongReason: '根拠ちがい' };
  app.innerHTML = `
<main class="screen report">
  <article class="paper report-sheet">
    <header class="report-head">
      <div><p class="report-kicker">業務日報</p><h1>${dayTitle(d)}</h1></div>
      <div class="rank-stamp rank-${rank}" aria-label="ランク ${rank}"><span>${rank}</span></div>
    </header>
    <div class="report-grid">
      <table class="report-table">
        <tbody>
          <tr><th>処理した経路</th><td>${n} 件</td></tr>
          <tr><th>正しい判断</th><td>${ok} 件</td></tr>
          <tr><th>誤受理（通してはいけない経路を通した）</th><td>${accBad} 件</td></tr>
          <tr><th>誤却下（正しい経路を止めた）</th><td>${rejGood} 件</td></tr>
          <tr><th>根拠ちがい（却下は正しいが理由が違う）</th><td>${wrongReason} 件</td></tr>
          <tr><th>正確さ</th><td>${Math.round(acc * 100)}%</td></tr>
          <tr><th>最大連続</th><td>${R.bestStreak}</td></tr>
        </tbody>
      </table>
      <table class="report-table report-pt">
        <tbody>
          <tr><th>正しい判断</th><td>+${R.earned}</td></tr>
          <tr><th>連続ボーナス</th><td>+${R.bonus}</td></tr>
          <tr><th>減点</th><td>${R.penalty ? '−' + R.penalty : '0'}</td></tr>
          ${R.eventPt ? `<tr><th>電話・アラート対応</th><td>${R.eventPt > 0 ? '+' : '−'}${Math.abs(R.eventPt)}</td></tr>` : ''}
          ${story ? `<tr><th>運用コスト</th><td>−${d.cost}</td></tr>` : ''}
          <tr class="sum"><th>${story ? 'きょうの収支' : 'スコア'}</th><td>${story ? (today - d.cost >= 0 ? '+' : '−') + Math.abs(today - d.cost) : today} pt</td></tr>
          ${story ? `<tr class="sum"><th>評価（累計）</th><td>${S.pt} pt</td></tr>` : ''}
        </tbody>
      </table>
    </div>
    ${verdict}
    ${R.events.length ? `<section class="report-events"><h2>電話・アラート</h2><ul>${R.events.map((e) => `<li><b>${esc(e.title)}</b>：${esc(e.label)}${e.pt ? `（${e.pt > 0 ? '+' : '−'}${Math.abs(e.pt)} pt）` : ''}</li>`).join('')}</ul></section>` : ''}
    <section class="report-mistakes">
      <h2>${mistakes.length ? `見直し（${mistakes.length} 件）` : '見直し'}</h2>
      ${
        mistakes.length
          ? `<ol>${mistakes
              .map(
                (l) => `<li class="mistake mistake-${l.result}">
        <p class="mistake-head"><span class="mistake-kind">${resultLabel[l.result]}</span><span class="mono">${l.time}</span>${esc(l.nName)}<span class="mono">${esc(l.prefix)}</span></p>
        <p class="mistake-path mono">AS_PATH ${esc(l.path)}</p>
        <p class="mistake-why">${esc(l.ex.head)}</p>
        <ul>${l.ex.lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </li>`,
              )
              .join('')}</ol>`
          : '<p class="report-clean">ミスなし。完璧な 1 日だった。</p>'
      }
    </section>
  </article>
  <div class="screen-actions">${next}</div>
</main>`;
  R = null;
  if (story && S.pt >= 0 && S.dayIdx < DAYS.length) {
    // 次の日の朝から再開できるように保存
    if (next.includes('next-day')) store(SAVE_KEY, { ...S });
  }
  app.querySelector('.screen-actions .btn')?.focus();
}

// ---------------------------------------------------------------- 結末

function gameOverScreen() {
  screen = 'gameover';
  app.innerHTML = `
<main class="screen ending">
  <article class="paper ending-sheet">
    <p class="report-kicker">辞令</p>
    <h1>担当解除</h1>
    <div class="ending-face">${faceSvg(PEOPLE.minami.face, 'worried', 72)}</div>
    <p class="ending-text">評価がマイナスになった。<br>ミナミ「……しばらく別の部署で頭を冷やしてくれ」</p>
    <p class="gameover-hint">ミスは 1 日 2 件までなら警告で済み、それ以降は 1 件 −10 pt。日報の「見直し」で、どのルールで迷ったかを確かめてから、もう一度この日に挑もう。制限時間を「ゆっくり」にする手もある。</p>
  </article>
  <div class="screen-actions">
    <button class="btn btn-primary btn-big" data-act="retry">この日をやり直す</button>
    <button class="btn" data-act="title">タイトルへ</button>
  </div>
</main>`;
  app.querySelector('.btn')?.focus();
}

function endingScreen() {
  screen = 'ending';
  store(SAVE_KEY, null);
  const e = endingFor(S);
  const t = S.total;
  const acc = t.processed ? Math.round((t.correct / t.processed) * 100) : 0;
  const lines = epilogue(S);
  app.innerHTML = `
<main class="screen ending">
  <article class="paper ending-sheet">
    <p class="report-kicker">1 週間の結果</p>
    <h1>${e.title}</h1>
    ${e.rank !== '—' ? `<div class="rank-stamp rank-${e.rank} ending-rank"><span>${e.rank}</span></div>` : ''}
    <p class="ending-text">${esc(e.text)}</p>
    ${lines.length ? `<ul class="ending-epilogue">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
    <table class="report-table ending-table"><tbody>
      <tr><th>処理した経路</th><td>${t.processed} 件</td></tr>
      <tr><th>正確さ</th><td>${acc}%</td></tr>
      <tr><th>通してしまった不正な経路</th><td>${t.accBad} 件</td></tr>
      <tr><th>止めてしまった正しい経路</th><td>${t.rejGood} 件</td></tr>
      <tr><th>最終評価</th><td>${S.pt} pt</td></tr>
    </tbody></table>
    <ol class="ending-days">${S.history.map((h) => `<li><span>DAY ${h.day}</span><span>${h.ok}/${h.n}</span><span class="rank-mini rank-${h.rank}">${h.rank}</span></li>`).join('')}</ol>
  </article>
  <div class="screen-actions">
    <button class="btn btn-primary btn-big" data-act="title">タイトルへ</button>
    <button class="btn" data-act="free">フリープレイ</button>
  </div>
</main>`;
  app.querySelector('.btn')?.focus();
}

// ---------------------------------------------------------------- 入力

const actions = {
  new() {
    S = newRun('story');
    briefingScreen();
  },
  continue() {
    const save = load(SAVE_KEY, null);
    if (!save) return;
    S = { ...newRun('story'), ...save };
    briefingScreen();
  },
  free() {
    S = newRun('free');
    startShift(FREE_DAY);
  },
  slow(el) {
    settings.slow = el.dataset.v === '1';
    store(SET_KEY, settings);
    $$('[data-act="slow"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === (settings.slow ? '1' : '0'))));
  },
  sound(el) {
    settings.mute = el.dataset.v === '0';
    setMuted(settings.mute);
    store(SET_KEY, settings);
    $$('[data-act="sound"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === (settings.mute ? '0' : '1'))));
    sfx.click();
  },
  mute() {
    settings.mute = !settings.mute;
    setMuted(settings.mute);
    store(SET_KEY, settings);
    const b = $('[data-act="mute"]');
    if (b) {
      b.textContent = settings.mute ? '音 off' : '音 on';
      b.setAttribute('aria-pressed', String(settings.mute));
    }
  },
  start() {
    startShift(DAYS[S.dayIdx]);
  },
  accept: () => decide('accept'),
  reject: () => openReasons(),
  reason: (el) => decide('reject', el.dataset.code),
  cancel: () => closeReasons(),
  tab: (el) => showTab(el.dataset.tab),
  'binder-close': () => document.getElementById('binder')?.classList.remove('is-open'),
  choice: (el) => chooseEvent(Number(el.dataset.i)),
  'event-close': () => closeEvent(),
  pause: () => pauseMenu(),
  resume: () => resume(),
  quit() {
    stopLoop();
    R = null;
    titleScreen();
  },
  report: () => reportScreen(),
  'next-day': () => briefingScreen(),
  gameover: () => gameOverScreen(),
  retry() {
    const save = load(SAVE_KEY, null);
    if (!save) {
      titleScreen();
      return;
    }
    S = { ...newRun('story'), ...save, attempt: (save.attempt || 0) + 1 };
    briefingScreen();
  },
  ending: () => endingScreen(),
  title: () => titleScreen(),
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (screen !== 'shift' || !R) return;
  let handled = true;
  if (R.event) {
    if (!R.event.done && /^[1-9]$/.test(k)) chooseEvent(Number(k) - 1);
    else if (R.event.done && k === 'Enter') closeEvent();
    else handled = false;
  } else if (R.pause.has('menu')) {
    if (k === 'Escape' || k === 'p') resume();
    else handled = false;
  } else if (R.ending) {
    if (k === 'Enter') reportScreen();
    else handled = false;
  } else if (k === 'a') decide('accept');
  else if (k === 'r') openReasons();
  else if (/^[1-8]$/.test(k)) {
    const code = CODE_BY_KEY[k];
    if (code && R.ctx.rules.has(code)) decide('reject', code);
    else handled = false;
  } else if (k === 'Escape') {
    const box = document.getElementById('reasons');
    if (box && !box.hidden) closeReasons();
    else pauseMenu();
  } else if (k === 'p') pauseMenu();
  else if (k === 'q') showTab('policy');
  else if (k === 'w') showTab('registry');
  else if (k === 'e') showTab('roa');
  else if (k === 'm') actions.mute();
  else handled = false;
  if (handled) e.preventDefault();
});

// 同じ AS 番号・アドレスを、受付票と書類の両方で光らせる（照合の手助け）
let hlKey = null;
function clearHl() {
  $$('.hl').forEach((el) => el.classList.remove('hl'));
  hlKey = null;
}
app.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-asn],[data-nh]');
  const key = el ? (el.dataset.asn ? `[data-asn="${el.dataset.asn}"]` : `[data-nh="${el.dataset.nh}"]`) : null;
  if (key === hlKey) return;
  clearHl();
  if (!key) return;
  hlKey = key;
  $$(key).forEach((x) => x.classList.add('hl'));
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'shift' && R && !R.ending && !R.event) pauseMenu();
});

if (DEBUG.has('debug')) {
  window.__routeDesk = { get S() { return S; }, get R() { return R; }, decide, chooseEvent, closeEvent, actions };
}

titleScreen();
