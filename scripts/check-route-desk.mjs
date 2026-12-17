// ROUTE DESK のルールエンジンと経路ジェネレータの自己検査。
//
//   node scripts/check-route-desk.mjs
//
// 1. 台本の経路（days.js の expect 付き）が、意図した正解（受理 or 却下理由）になっているか
// 2. 自動生成した経路が、生成の意図どおりに判定されるか
//    - 正しい経路として作ったものに、違反が 1 つもない（現実の基準でも）
//    - 不正な経路として作ったものに、狙ったルールの違反がある
//    - その日まだ教えていないルールにだけ違反する経路が出てこない

import { DAYS, FREE_DAY, dayContext } from '../route_desk/js/days.js';
import { makeGenerator, mulberry32, scriptedCase } from '../route_desk/js/generator.js';
import { evaluate, evaluateUniversal } from '../route_desk/js/rules.js';
import { formatPrefix } from '../route_desk/js/net.js';

const failures = [];
const fail = (msg) => failures.push(msg);
const S = { flags: {} };

for (const d of DAYS) {
  const ctx = dayContext(d);
  for (const sc of d.script) {
    if (sc.event) continue;
    const expect = sc.tutorial ? sc.tutorial.expect : sc.expect;
    if (expect == null) {
      fail(`DAY ${d.n} #${sc.at}: expect がない`);
      continue;
    }
    const say = typeof sc.say === 'function' ? sc.say(S) : sc.say;
    const u = scriptedCase({ ...sc, say }, ctx);
    const got = u.violations.map((v) => v.code).sort().join('+') || 'accept';
    const want = [expect].flat().sort().join('+');
    if (got !== want) fail(`DAY ${d.n} #${sc.at} ${formatPrefix(u.prefix)}: 正解が ${got}（意図は ${want}）`);
    const hidden = evaluateUniversal(u, ctx).filter((v) => !ctx.rules.has(v.code));
    if (hidden.length) fail(`DAY ${d.n} #${sc.at}: まだ教えていないルールに違反 ${hidden.map((v) => v.code)}`);
  }
}

let generated = 0;
for (const d of [...DAYS, FREE_DAY]) {
  const ctx = dayContext(d);
  for (let seed = 1; seed <= 40; seed++) {
    const gen = makeGenerator(ctx, mulberry32(seed * 7919 + d.n));
    for (let i = 0; i < 60; i++) {
      const dyn = d.special === 'leak' && i > 3 ? { leak: 0.4, nanpoDown: seed % 2 === 0 } : {};
      const u = gen.next(dyn);
      generated++;
      const label = `DAY ${d.n} seed ${seed} #${i} ${u.n.id} ${formatPrefix(u.prefix)} [${u.path.join(' ')}]`;
      const today = evaluate(u, ctx);
      const real = evaluateUniversal(u, ctx);
      if (u.kind === 'good' && (today.length || real.length)) fail(`${label}: 正しい経路のはずが違反あり ${[...today, ...real].map((v) => v.code)}`);
      if (u.kind === 'bad' && !today.some((v) => v.code === u.target)) fail(`${label}: 狙った ${u.target} の違反がない`);
      if (real.some((v) => !ctx.rules.has(v.code))) fail(`${label}: まだ教えていないルールに違反`);
      if (dyn.nanpoDown && u.n.id === 'nanpo') fail(`${label}: セッション停止中の南方リンクから届いた`);
    }
  }
}

if (failures.length) {
  console.error(failures.slice(0, 30).join('\n'));
  console.error(`\n${failures.length} 件の問題`);
  process.exit(1);
}
console.log(`OK：台本の経路と、自動生成した ${generated} 件の経路がすべて意図どおりに判定された`);
