// 経路（BGP UPDATE）の自動生成。
// 正しい経路を作り、狙ったルールにだけ違反するように崩す。
// 最後に必ずルールエンジンで判定し直すので、生成の意図と正解がずれることはない。
import { formatPrefix, parsePrefix, randomHost, randomSubnet } from './net.js';
import {
  BACKBONE, BLACKHOLE, BOGONS_BASIC, BOGONS_EXTRA, FAR_ROUTES, HIJACKERS, NEIGHBORS, PRIVATE_SAMPLES,
  RESERVED_SAMPLES, ROUTES, SCRUBBER_ROA, routesOf,
} from './world.js';
import { RULE_ORDER, evaluate, evaluateUniversal, origin, rpkiCheck } from './rules.js';
import { LEAK_LINES, makeSay } from './lines.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const chance = (rng, p) => rng() < p;

function weighted(rng, entries) {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [item, w] of entries) {
    r -= w;
    if (r < 0) return item;
  }
  return entries[entries.length - 1][0];
}

function hops(rng, max, exclude = []) {
  const k = Math.floor(rng() * (max + 1));
  const out = [];
  let guard = 0;
  while (out.length < k && guard++ < 20) {
    const a = pick(rng, BACKBONE);
    if (!out.includes(a) && !exclude.includes(a)) out.push(a);
  }
  return out;
}

// ROA の最大長と /24 の範囲内で、正しい長さのプレフィックスを選ぶ
function goodPrefix(route, rng) {
  const base = route.prefix;
  const maxLen = Math.min(24, route.roa ?? 24);
  if (base.len >= maxLen || chance(rng, 0.45)) return { ...base };
  const len = base.len + 1 + Math.floor(rng() * (maxLen - base.len));
  return randomSubnet(base, len, rng);
}

function blank(n, prefix, path) {
  return { n, prefix, path, nh: n.nh, comms: [], trick: null };
}

// 隣接ネットワーク n から届く、正しい経路
function legitFrom(n, rng, route) {
  if (n.type === 'transit') {
    const r = route || pick(rng, FAR_ROUTES.filter((x) => x.asn !== 6660));
    const path = [n.asn, ...hops(rng, 2, [r.asn]), r.asn];
    if (chance(rng, 0.15)) path.push(...Array(1 + Math.floor(rng() * 2)).fill(r.asn));
    return blank(n, goodPrefix(r, rng), path);
  }
  if (n.type === 'peer') {
    const r = route || pick(rng, routesOf(n.asSet));
    let path = r.asn === n.asn ? [n.asn] : [n.asn, r.asn];
    if (chance(rng, 0.12)) path = [n.asn, ...path];
    return blank(n, goodPrefix(r, rng), path);
  }
  const r = route || pick(rng, routesOf([n.asn]));
  const path = chance(rng, 0.2) ? Array(2 + Math.floor(rng() * 2)).fill(n.asn) : [n.asn];
  return blank(n, goodPrefix(r, rng), path);
}

function nearMissNh(n, nbrs, rng) {
  const cut = n.nh.lastIndexOf('.') + 1;
  const head = n.nh.slice(0, cut);
  const last = n.nh.slice(cut);
  const opts = [];
  const swapped = last.split('').reverse().join('');
  if (swapped !== last) opts.push(head + swapped);
  opts.push(head + (Number(last) + 1 + Math.floor(rng() * 4)));
  const others = nbrs.filter((x) => x.id !== n.id);
  if (others.length) opts.push(pick(rng, others).nh);
  return pick(rng, opts.filter((x) => x !== n.nh));
}

const byType = (nbrs, t) => nbrs.filter((n) => n.type === t);

// ---- 正しいのに引っかかりそうな経路 ----
const TRICKS = [
  {
    id: 'nearAsn',
    ok: (ctx, nb) => byType(nb, 'transit').length > 0,
    make(ctx, rng, nb) {
      const n = byType(nb, 'transit')[0];
      const r = pick(rng, FAR_ROUTES.filter((x) => ![6451, 6553, 6660].includes(x.asn)));
      return blank(n, goodPrefix(r, rng), [n.asn, pick(rng, [6451, 6553]), r.asn]);
    },
  },
  {
    id: 'nearPfx',
    ok: (ctx, nb) => ctx.rules.has('BOGON_PFX') && byType(nb, 'transit').length > 0,
    make(ctx, rng, nb) {
      const n = byType(nb, 'transit')[0];
      const r = pick(rng, ROUTES.filter((x) => x.p === '172.32.0.0/16' || x.p === '100.128.0.0/14'));
      return blank(n, goodPrefix(r, rng), [n.asn, ...hops(rng, 1, [r.asn]), r.asn]);
    },
  },
  {
    id: 'commTag',
    ok: (ctx, nb) => ctx.rules.has('BOGON_ASN') && nb.some((n) => n.type !== 'transit'),
    make(ctx, rng, nb) {
      const u = legitFrom(pick(rng, nb.filter((n) => n.type !== 'transit')), rng);
      u.comms = [pick(rng, ['65010:100', '64600:20', '65001:300'])];
      return u;
    },
  },
  {
    id: 'notFound',
    ok: () => true,
    make(ctx, rng, nb) {
      const opts = [];
      for (const n of nb) {
        const pool = n.type === 'transit' ? FAR_ROUTES : routesOf(n.type === 'peer' ? n.asSet : [n.asn]);
        for (const r of pool) if (r.roa == null && r.asn !== 6660) opts.push([n, r]);
      }
      if (!opts.length) return null;
      const [n, r] = pick(rng, opts);
      return legitFrom(n, rng, r);
    },
  },
  {
    id: 'slash24',
    ok: (ctx) => ctx.rules.has('TOO_LONG'),
    make(ctx, rng, nb) {
      const n = pick(rng, nb);
      const u = legitFrom(n, rng);
      const r = ROUTES.find((x) => x.asn === origin(u) && x.prefix.len <= 24);
      if (!r || (r.roa != null && r.roa < 24)) return null;
      u.prefix = randomSubnet(r.prefix, 24, rng);
      return u;
    },
  },
  {
    id: 'prepend',
    ok: (ctx, nb) => byType(nb, 'customer').length > 0,
    make(ctx, rng, nb) {
      const n = pick(rng, byType(nb, 'customer'));
      const u = legitFrom(n, rng);
      u.path = Array(3).fill(n.asn);
      return u;
    },
  },
  {
    id: 'noExport',
    ok: (ctx, nb) => nb.some((n) => n.type !== 'transit'),
    make(ctx, rng, nb) {
      const u = legitFrom(pick(rng, nb.filter((n) => n.type !== 'transit')), rng);
      u.comms = ['NO_EXPORT'];
      return u;
    },
  },
  {
    id: 'defaultTransit',
    ok: (ctx, nb) => ctx.rules.has('DEFAULT') && byType(nb, 'transit').length > 0,
    make(ctx, rng, nb) {
      const n = byType(nb, 'transit')[0];
      return blank(n, { addr: 0, len: 0 }, [n.asn]);
    },
  },
  {
    id: 'rtbh',
    ok: (ctx, nb) => ctx.rtbh && byType(nb, 'customer').length > 0,
    make(ctx, rng, nb) {
      const n = pick(rng, byType(nb, 'customer'));
      const u = blank(n, randomHost(n.prefixObjs[0], rng), [n.asn]);
      u.comms = [BLACKHOLE];
      return u;
    },
  },
  {
    id: 'unblocked',
    ok: (ctx, nb) => !!ctx.unblocked && byType(nb, 'transit').length > 0,
    make(ctx, rng, nb) {
      const n = byType(nb, 'transit')[0];
      const r = ROUTES.find((x) => x.asn === ctx.unblocked);
      return blank(n, goodPrefix(r, rng), [n.asn, ...hops(rng, 1), r.asn]);
    },
  },
  {
    id: 'multiRoa',
    ok: (ctx, nb) => ctx.validatorDown && ctx.roas.includes(SCRUBBER_ROA) && byType(nb, 'transit').length > 0,
    make(ctx, rng, nb) {
      const n = byType(nb, 'transit')[0];
      return blank(n, randomSubnet(SCRUBBER_ROA.prefix, pick(rng, [23, 24]), rng), [n.asn, 8800]);
    },
  },
];

// ---- 狙ったルールに違反する経路 ----
const BAD = {
  RPKI(ctx, rng, nb) {
    const transit = byType(nb, 'transit')[0];
    const peers = byType(nb, 'peer');
    if (chance(rng, 0.6)) {
      // 他人のプレフィックスを名乗る（ハイジャック）
      const victim = pick(rng, ROUTES.filter((r) => r.roa != null && r.asn !== 8800));
      if (peers.length && chance(rng, 0.3)) {
        const n = pick(rng, peers);
        const member = pick(rng, n.asSet.filter((a) => a !== victim.asn));
        return blank(n, goodPrefix(victim, rng), member === n.asn ? [n.asn] : [n.asn, member]);
      }
      const hij = pick(rng, HIJACKERS.filter((a) => a !== victim.asn));
      return blank(transit, goodPrefix(victim, rng), [transit.asn, ...hops(rng, 1, [hij]), hij]);
    }
    // ROA の最大長より細かい
    const r = pick(rng, ROUTES.filter((x) => x.roa != null && x.roa < 24));
    const len = r.roa + 1 + Math.floor(rng() * (24 - r.roa));
    const prefix = randomSubnet(r.prefix, len, rng);
    const owner = peers.find((p) => p.asSet.includes(r.asn));
    if (owner && chance(rng, 0.5)) return blank(owner, prefix, r.asn === owner.asn ? [owner.asn] : [owner.asn, r.asn]);
    return blank(transit, prefix, [transit.asn, ...hops(rng, 2, [r.asn]), r.asn]);
  },

  BOGON_ASN(ctx, rng, nb) {
    const pool = ctx.asnExtended ? [...PRIVATE_SAMPLES, ...RESERVED_SAMPLES] : PRIVATE_SAMPLES;
    const a = pick(rng, pool);
    const n = pick(rng, nb.filter((x) => x.type !== 'customer'));
    let u = legitFrom(n, rng);
    if (u.path.length < 2 || origin(u) === u.path[0]) {
      if (n.type === 'transit') return null;
      const r = pick(rng, routesOf(n.asSet.filter((x) => x !== n.asn)));
      u = legitFrom(n, rng, r);
      u.path = [n.asn, r.asn];
    }
    // 先頭（ピア自身）と Origin の間に紛れ込ませる
    const firstOrigin = u.path.indexOf(origin(u));
    u.path.splice(1 + Math.floor(rng() * firstOrigin), 0, a);
    return u;
  },

  BOGON_PFX(ctx, rng, nb) {
    const list = ctx.bogonExtra ? [...BOGONS_BASIC, ...BOGONS_EXTRA] : BOGONS_BASIC;
    const b = pick(rng, list);
    const lens = [16, 20, 22, 24].filter((l) => l >= b.prefix.len);
    const len = pick(rng, lens);
    const prefix = len === b.prefix.len ? { ...b.prefix } : randomSubnet(b.prefix, len, rng);
    const u = legitFrom(pick(rng, nb.filter((x) => x.type !== 'customer')), rng);
    u.prefix = prefix;
    return u;
  },

  TOO_LONG(ctx, rng, nb) {
    const peers = byType(nb, 'peer');
    if (ctx.rtbh && peers.length && chance(rng, 0.35)) {
      // ピアからの /32 + 666 は RTBH の例外にならない
      const n = pick(rng, peers);
      const r = pick(rng, routesOf(n.asSet).filter((x) => x.roa == null));
      if (!r) return null;
      const u = blank(n, randomHost(r.prefix, rng), r.asn === n.asn ? [n.asn] : [n.asn, r.asn]);
      u.comms = [BLACKHOLE];
      return u;
    }
    const opts = [];
    for (const n of nb) {
      const pool = n.type === 'transit' ? FAR_ROUTES : routesOf(n.type === 'peer' ? n.asSet : [n.asn]);
      for (const r of pool) if (r.roa == null && r.asn !== 6660) opts.push([n, r]);
    }
    const [n, r] = pick(rng, opts);
    const u = legitFrom(n, rng, r);
    const len = pick(rng, [25, 25, 26, 27, 28, 32]);
    u.prefix = len === 32 ? randomHost(r.prefix, rng) : randomSubnet(r.prefix, len, rng);
    return u;
  },

  SPOOF(ctx, rng, nb) {
    const n = pick(rng, nb);
    const u = legitFrom(n, rng);
    if (chance(rng, 0.5)) {
      const fakes = [...NEIGHBORS.filter((x) => x.id !== n.id).map((x) => x.asn), 1880, 4130, 8420];
      const fake = pick(rng, fakes);
      if (u.path.length >= 2 && u.path[0] !== origin(u)) u.path[0] = fake;
      else u.path.unshift(fake);
    } else {
      u.nh = nearMissNh(n, nb, rng);
    }
    return u;
  },

  IRR(ctx, rng, nb) {
    const peers = byType(nb, 'peer');
    const custs = byType(nb, 'customer');
    if (peers.length && (chance(rng, 0.55) || !custs.length)) {
      const n = pick(rng, peers);
      const others = NEIGHBORS.filter((p) => p.type === 'peer' && p.id !== n.id);
      if (chance(rng, 0.5)) {
        // 別のピアの経路を横流し
        const p2 = pick(rng, others);
        const r = pick(rng, routesOf(p2.asSet));
        return blank(n, goodPrefix(r, rng), r.asn === p2.asn ? [n.asn, p2.asn] : [n.asn, p2.asn, r.asn]);
      }
      // 自分の上流から受けた経路を漏らす
      const r = pick(rng, FAR_ROUTES.filter((x) => x.asn !== 6660));
      return blank(n, goodPrefix(r, rng), [n.asn, ...hops(rng, 2, [r.asn]), r.asn]);
    }
    if (!custs.length) return null;
    const n = pick(rng, custs);
    const v = rng();
    if (v < 0.35) {
      // 別の顧客の経路を漏らす
      const c2 = pick(rng, NEIGHBORS.filter((c) => c.type === 'customer' && c.id !== n.id));
      const r = routesOf([c2.asn])[0];
      return blank(n, goodPrefix(r, rng), [n.asn, c2.asn]);
    }
    if (v < 0.7) {
      // 別の上流から受けた経路を漏らす
      const r = pick(rng, FAR_ROUTES.filter((x) => x.asn !== 6660));
      return blank(n, goodPrefix(r, rng), [n.asn, ...hops(rng, 1, [r.asn]), r.asn]);
    }
    // 打ち間違いで他人のプレフィックスを自分の AS から出す
    const r = pick(rng, FAR_ROUTES.filter((x) => x.roa == null && x.asn !== 6660));
    return blank(n, goodPrefix(r, rng), [n.asn]);
  },

  DEFAULT(ctx, rng, nb) {
    const peers = byType(nb, 'peer');
    const custs = byType(nb, 'customer');
    const n = peers.length && (chance(rng, 0.7) || !custs.length) ? pick(rng, peers) : pick(rng, custs);
    if (!n) return null;
    return blank(n, { addr: 0, len: 0 }, [n.asn]);
  },

  BLOCK(ctx, rng, nb) {
    if (!ctx.blocks.length) return null;
    const b = pick(rng, ctx.blocks);
    if (b.kind === 'neighbor') {
      const n = NEIGHBORS.find((x) => x.id === b.id);
      return legitFrom(n, rng);
    }
    const transit = byType(nb, 'transit')[0];
    const own = ROUTES.find((x) => x.asn === b.asn);
    if (own && chance(rng, 0.5)) return blank(transit, goodPrefix(own, rng), [transit.asn, ...hops(rng, 1), b.asn]);
    const r = pick(rng, FAR_ROUTES.filter((x) => x.asn !== b.asn));
    return blank(transit, goodPrefix(r, rng), [transit.asn, b.asn, r.asn]);
  },
};

function feasible(code, ctx, nb) {
  if (code === 'BLOCK') return ctx.blocks.length > 0;
  if (code === 'DEFAULT' || code === 'IRR') return nb.some((n) => n.type !== 'transit');
  return true;
}

function neighborWeight(n) {
  return n.type === 'transit' ? 3 : n.type === 'peer' ? 2 : 1.5;
}

// 南方リンクの大規模リーク（最終日）
function leakCase(rng) {
  const n = NEIGHBORS.find((x) => x.id === 'nanpo');
  const r = pick(rng, FAR_ROUTES.filter((x) => x.asn !== 6660));
  const path = [n.asn, ...hops(rng, 3, [r.asn]), r.asn];
  if (path.length < 3) path.splice(1, 0, 2100);
  return blank(n, goodPrefix(r, rng), path);
}

// ctx: その日の運用条件（main.js の dayContext）
export function makeGenerator(ctx, rng) {
  const recent = [];

  function finalize(u, kind, target) {
    u.kind = kind;
    u.target = target;
    u.rpki = rpkiCheck(u.prefix, origin(u), ctx.roas).state;
    u.violations = evaluate(u, ctx);
    return u;
  }

  function next(dyn = {}) {
    const blockedIds = new Set(ctx.blocks.filter((b) => b.kind === 'neighbor').map((b) => b.id));
    const nb = ctx.neighbors.filter((n) => !blockedIds.has(n.id) && !(dyn.nanpoDown && n.id === 'nanpo'));
    const codes = RULE_ORDER.filter((c) => ctx.rules.has(c) && feasible(c, ctx, nb));

    for (let attempt = 0; attempt < 80; attempt++) {
      let u = null;
      let kind = 'good';
      let target = null;
      if (dyn.leak && !dyn.nanpoDown && chance(rng, dyn.leak)) {
        u = leakCase(rng);
        kind = 'bad';
        target = 'IRR';
      } else if (chance(rng, ctx.badRate)) {
        kind = 'bad';
        target = weighted(
          rng,
          codes.map((c) => [c, (ctx.newRules.includes(c) ? 2.5 : 1) * (ctx.weights[c] ?? 1)]),
        );
        u = BAD[target](ctx, rng, nb);
      } else {
        const tricks = TRICKS.filter((t) => t.ok(ctx, nb));
        if (tricks.length && chance(rng, ctx.trickRate)) {
          const t = pick(rng, tricks);
          u = t.make(ctx, rng, nb);
          if (u) u.trick = t.id;
        }
        if (!u) u = legitFrom(weighted(rng, nb.map((n) => [n, neighborWeight(n)])), rng);
      }
      if (!u) continue;

      if (!u.comms.length && !u.trick && chance(rng, 0.25)) {
        u.comms.push(pick(rng, ['NO_EXPORT', `${u.n.asn}:100`, `${u.n.asn}:120`, '9600:100']));
      }

      const today = evaluate(u, ctx);
      const uni = evaluateUniversal(u, ctx);
      if (kind === 'good') {
        if (today.length || uni.length) continue;
      } else {
        if (!today.some((v) => v.code === target)) continue;
        if (uni.some((v) => !ctx.rules.has(v.code))) continue;
        if (today.length > 1 && attempt < 40) continue;
      }
      const key = `${u.n.id}|${formatPrefix(u.prefix)}`;
      if (recent.includes(key) && attempt < 60) continue;
      recent.push(key);
      if (recent.length > 10) recent.shift();

      finalize(u, kind, target);
      u.say = dyn.leak && target === 'IRR' && u.n.id === 'nanpo' && chance(rng, 0.35)
        ? { who: 'kuroda', text: pick(rng, LEAK_LINES), mood: 'angry' }
        : makeSay(u, rng);
      return u;
    }
    // 念のための保険（通常ここには来ない）
    const transit = byType(nb, 'transit')[0];
    const u = transit ? legitFrom(transit, rng, ROUTES.find((r) => r.asn === 4400)) : legitFrom(nb[0], rng);
    u.say = null;
    const v = evaluate(u, ctx);
    return finalize(u, v.length ? 'bad' : 'good', v[0]?.code ?? null);
  }

  return { next };
}

// 台本の経路（固定の内容）を判定可能な形にする
export function scriptedCase(spec, ctx) {
  const n = NEIGHBORS.find((x) => x.id === spec.n);
  const u = {
    n,
    prefix: parsePrefix(spec.prefix),
    path: spec.path.slice(),
    nh: spec.nh || n.nh,
    comms: spec.comms ? spec.comms.slice() : [],
    trick: null,
    say: spec.say || null,
    story: spec.story || null,
    tutorial: spec.tutorial || null,
  };
  u.rpki = rpkiCheck(u.prefix, origin(u), ctx.roas).state;
  u.violations = evaluate(u, ctx);
  u.kind = u.violations.length ? 'bad' : 'good';
  u.target = u.violations[0]?.code ?? null;
  return u;
}
