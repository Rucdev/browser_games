// 受付ポリシーのルールエンジン。
// 各ルールは「却下理由コード」と 1 対 1。経路（UPDATE）を判定して、違反の根拠を文章で返す。
import { contains, formatPrefix, inRanges, ipToString, lastAddress } from './net.js';
import {
  BLACKHOLE, BOGONS_BASIC, BOGONS_EXTRA, OWNER_NAMES, PRIVATE_ASN_RANGES, RESERVED_ASN_RANGES,
  TYPE_NAME, asnKind,
} from './world.js';

export const RULE_ORDER = ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT', 'BLOCK'];

// ジェネレータが「現実に問題のある経路か」を見るときに使うルール（通達だけは日替わりなので除く）
export const UNIVERSAL = new Set(['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT']);

export const origin = (u) => u.path[u.path.length - 1];
const pfx = (u) => formatPrefix(u.prefix);
const asName = (asn) => (OWNER_NAMES[asn] ? `AS${asn}（${OWNER_NAMES[asn]}）` : `AS${asn}`);

export function rpkiCheck(prefix, originAsn, roas) {
  const cover = roas.filter((r) => contains(r.prefix, prefix));
  if (!cover.length) return { state: 'NotFound', cover };
  const match = cover.find((r) => r.asn === originAsn && prefix.len <= r.max);
  return { state: match ? 'Valid' : 'Invalid', cover, match };
}

// RTBH 依頼: 顧客が自分の登録範囲内の /32 にブラックホール用コミュニティを付けたもの
export function isRtbh(u, ctx) {
  return (
    !!ctx.rtbh &&
    u.n.type === 'customer' &&
    u.prefix.len === 32 &&
    u.comms.includes(BLACKHOLE) &&
    u.n.prefixObjs.some((p) => contains(p, u.prefix))
  );
}

function bogonList(ctx) {
  return ctx.bogonExtra ? [...BOGONS_BASIC, ...BOGONS_EXTRA] : BOGONS_BASIC;
}

export const RULES = {
  RPKI: {
    label: 'RPKI Invalid',
    cond(ctx) {
      let s = '<b>RPKI の検証結果が Invalid</b> の経路。NotFound（ROA 未登録）は拒否理由にならない。';
      if (ctx.validatorDown) {
        s +=
          '<span class="cond-note warn">バリデータ停止中：ROA 一覧で照合する。プレフィックスを覆う ROA のうち、Origin AS が一致し、長さが最大長以内のものが 1 つでもあれば Valid。どれも合わなければ Invalid。覆う ROA がなければ NotFound。</span>';
      }
      if (ctx.rtbh) s += '<span class="cond-note">例外：RTBH 依頼（「細かすぎ」の例外を参照）は対象外。</span>';
      return s;
    },
    real: 'ROA は「このプレフィックスは、この AS が、この長さまで広告してよい」という署名付きの宣言。Invalid は、他人のプレフィックスを名乗る経路（ハイジャック）や、許可より細かい経路。',
    check(u, ctx) {
      if (isRtbh(u, ctx)) return null;
      const r = rpkiCheck(u.prefix, origin(u), ctx.roas);
      if (r.state !== 'Invalid') return null;
      const o = origin(u);
      const sameOrigin = r.cover.find((x) => x.asn === o);
      let msg;
      if (sameOrigin) {
        msg = `ROA（${sameOrigin.p} 最大 /${sameOrigin.max}・AS${sameOrigin.asn}）より細かい /${u.prefix.len}。許可された長さを超えている`;
      } else {
        const allowed = [...new Set(r.cover.map((x) => `AS${x.asn}`))].join('・');
        msg = `ROA で ${r.cover[0].p} を広告してよいのは ${allowed}。この経路の Origin は ${asName(o)} — ハイジャックの疑い`;
      }
      return { code: 'RPKI', field: 'rpki', msg };
    },
    pass(u, ctx) {
      if (isRtbh(u, ctx)) return 'RTBH 依頼なので RPKI の対象外';
      const r = rpkiCheck(u.prefix, origin(u), ctx.roas);
      if (r.state === 'NotFound') return 'RPKI は NotFound（ROA 未登録）。拒否するのは Invalid だけ';
      return `RPKI は Valid（ROA ${r.match.p} 最大 /${r.match.max}・AS${r.match.asn} と一致）`;
    },
  },

  BOGON_ASN: {
    label: '予約AS',
    cond(ctx) {
      return ctx.asnExtended
        ? 'AS_PATH に<b>予約AS</b>を含む経路：AS 0、AS 23456、<span class="mono">64496〜131071</span>、<span class="mono">4200000000</span> 以上。'
        : 'AS_PATH に<b>プライベートAS</b>を含む経路：<span class="mono">64512〜65534</span> と <span class="mono">4200000000〜4294967294</span>。';
    },
    real: 'プライベートAS は組織の内側だけで使う番号。インターネットに出てきた経路に残っているのは設定ミスの跡。',
    check(u, ctx) {
      const ranges = ctx.asnExtended ? RESERVED_ASN_RANGES : PRIVATE_ASN_RANGES;
      const idx = u.path.findIndex((a) => inRanges(a, ranges));
      if (idx < 0) return null;
      const a = u.path[idx];
      return { code: 'BOGON_ASN', field: 'path', idx, msg: `AS_PATH の ${a} は${asnKind(a)}` };
    },
    pass(u, ctx) {
      let s = `AS_PATH（${u.path.join(' ')}）に${ctx.asnExtended ? '予約AS' : 'プライベートAS'}はない`;
      const near = u.path.find((a) => a === 6451 || a === 6553);
      if (near) s += `。${near} は 4 桁の普通の AS で、5 桁の 64512〜 とは別物`;
      const tag = u.comms.find((c) => /^(6[45]\d{3}|42\d{8}):/.test(c));
      if (tag) s += `。COMMUNITY の ${tag} はただのタグで、AS_PATH ではない`;
      return s;
    },
  },

  BOGON_PFX: {
    label: 'ボゴン',
    cond(ctx) {
      const items = [
        '10.0.0.0/8',
        '172.16.0.0/12（172.16〜172.31）',
        '192.168.0.0/16',
        '192.0.2.0/24、198.51.100.0/24、203.0.113.0/24（ドキュメント用）',
      ];
      if (ctx.bogonExtra) items.push('100.64.0.0/10（100.64〜100.127）', '127.0.0.0/8、169.254.0.0/16');
      return `プレフィックスが<b>ボゴン</b>（インターネットに存在しないはずのアドレス）の中にある経路：<ul class="cond-list">${items
        .map((i) => `<li>${i}</li>`)
        .join('')}</ul>`;
    },
    real: 'RFC 1918 のプライベートアドレスや、説明書用（RFC 5737）のアドレスは、インターネットの経路表に載ってはいけない。',
    check(u, ctx) {
      const b = bogonList(ctx).find((x) => contains(x.prefix, u.prefix));
      if (!b) return null;
      return {
        code: 'BOGON_PFX', field: 'prefix',
        msg: `${pfx(u)} は ${b.p}（${b.name}${b.range ? '：' + b.range : ''}）の中`,
      };
    },
    pass(u, ctx) {
      let s = `${pfx(u)} はボゴン一覧のどれにも入らない`;
      const first = u.prefix.addr >>> 24;
      const near = bogonList(ctx).find((b) => b.prefix.addr >>> 24 === first && u.prefix.len > 0);
      if (near) s += `。${near.p} は ${ipToString(near.prefix.addr)}〜${ipToString(lastAddress(near.prefix))} まで`;
      return s;
    },
  },

  TOO_LONG: {
    label: '細かすぎ',
    cond(ctx) {
      let s = 'プレフィックス長が <b>/25 以上</b>（/25〜/32）の経路。/24 までは受け入れてよい。';
      if (ctx.rtbh) {
        s += `<span class="cond-note">例外（RTBH）：<b>顧客</b>が<b>自分の登録範囲内の /32</b> に <b class="mono">${BLACKHOLE}</b> を付けたものは受け入れる。</span>`;
      }
      return s;
    },
    real: '多くのネットワークは IPv4 で /24 より細かい経路を受け取らない。世界中のルータの経路表が膨らみすぎないための慣習。',
    check(u, ctx) {
      if (u.prefix.len <= 24 || isRtbh(u, ctx)) return null;
      let msg = `/${u.prefix.len} は細かすぎる（/24 まで）`;
      if (ctx.rtbh && u.prefix.len === 32) {
        if (u.n.type !== 'customer') msg += `。RTBH の例外は顧客だけ（${u.n.name} は${TYPE_NAME[u.n.type]}）`;
        else if (!u.comms.includes(BLACKHOLE)) msg += `。${BLACKHOLE} が付いていないので RTBH 依頼ではない`;
        else msg += `。${u.n.name} の登録範囲の外なので RTBH の例外にならない`;
      }
      return { code: 'TOO_LONG', field: 'prefix', msg };
    },
    pass(u, ctx) {
      if (isRtbh(u, ctx)) return 'RTBH 依頼（顧客の登録範囲内の /32 + ' + BLACKHOLE + '）なので例外として受け入れてよい';
      return `/${u.prefix.len} は /24 以内`;
    },
  },

  SPOOF: {
    label: 'なりすまし',
    cond() {
      return '送信元ピアと身元が合わない経路：<b>AS_PATH の先頭</b>がピアの AS と違う、または <b>NEXT_HOP</b> がピア台帳のアドレスと違う。';
    },
    real: 'eBGP では、隣から届く経路の AS_PATH の先頭は隣自身の AS になる（enforce-first-as）。NEXT_HOP も普通は隣のアドレス。',
    check(u) {
      if (u.path[0] !== u.n.asn) {
        return {
          code: 'SPOOF', field: 'path', idx: 0,
          msg: `AS_PATH の先頭 AS${u.path[0]} が ${u.n.name}（AS${u.n.asn}）と違う`,
        };
      }
      if (u.nh !== u.n.nh) {
        return { code: 'SPOOF', field: 'nh', msg: `NEXT_HOP ${u.nh} が ${u.n.name} の登録アドレス ${u.n.nh} と違う` };
      }
      return null;
    },
    pass(u) {
      return `AS_PATH の先頭（AS${u.path[0]}）も NEXT_HOP（${u.nh}）も ${u.n.name} の登録どおり`;
    },
  },

  IRR: {
    label: '台帳外',
    cond() {
      return 'ピア台帳の<b>受け入れ範囲の外</b>の経路（経路リーク）。<ul class="cond-list"><li>ピア：Origin AS（AS_PATH の末尾）が登録 AS のどれか</li><li>顧客：プレフィックスが登録プレフィックスの中</li><li>トランジット：制限なし</li></ul>';
    },
    real: 'IRR（経路登録データベース）の情報から、相手ごとに受け入れる範囲を決めておくのが定石。範囲外の経路は、どこかで漏れた「経路リーク」の可能性が高い。',
    check(u) {
      const n = u.n;
      if (n.type === 'transit') return null;
      if (n.type === 'peer') {
        const o = origin(u);
        if (n.asSet.includes(o)) return null;
        return {
          code: 'IRR', field: 'path', idx: u.path.length - 1,
          msg: `Origin AS${o} は ${n.name} の登録 AS（${n.asSet.join('・')}）にない — 経路リーク`,
        };
      }
      if (n.prefixObjs.some((p) => contains(p, u.prefix))) return null;
      return {
        code: 'IRR', field: 'prefix',
        msg: `${pfx(u)} は ${n.name} の登録プレフィックス（${n.prefixes.join('・')}）の外 — 経路リーク`,
      };
    },
    pass(u) {
      const n = u.n;
      if (n.type === 'transit') return `トランジット（${n.name}）からの経路は制限なし`;
      if (n.type === 'peer') return `Origin AS${origin(u)} は ${n.name} の登録 AS に含まれる`;
      return `${pfx(u)} は ${n.name} の登録範囲 ${n.prefixes.join('・')} の中`;
    },
  },

  DEFAULT: {
    label: 'デフォルト',
    cond() {
      return '<b class="mono">0.0.0.0/0</b>（デフォルトルート）を<b>トランジット以外</b>から受けたもの。';
    },
    real: 'デフォルトルートは「知らない宛先は全部こっちへ」という経路。上流以外から受けると、全部の通信が吸い込まれかねない。',
    check(u) {
      if (u.prefix.len !== 0 || u.n.type === 'transit') return null;
      return {
        code: 'DEFAULT', field: 'prefix',
        msg: `デフォルトルートを${TYPE_NAME[u.n.type]}の ${u.n.name} から受けている（受けてよいのはトランジットだけ）`,
      };
    },
    pass(u) {
      return u.prefix.len !== 0 ? 'デフォルトルート（0.0.0.0/0）ではない' : 'トランジットからのデフォルトルートは正規';
    },
  },

  BLOCK: {
    label: '通達違反',
    cond() {
      return '<b>本日の通達</b>（付箋）で禁止された経路。';
    },
    real: '問題を起こした AS の一時遮断、契約が終わった顧客の停止など、運用の判断は日々変わる。朝の通達は必ず確認。',
    check(u, ctx) {
      for (const b of ctx.blocks) {
        if (b.kind === 'asn') {
          const idx = u.path.indexOf(b.asn);
          if (idx >= 0) return { code: 'BLOCK', field: 'path', idx, msg: `AS_PATH に遮断中の AS${b.asn}（${b.name}）` };
        } else if (b.kind === 'neighbor' && u.n.id === b.id) {
          return { code: 'BLOCK', field: 'from', msg: `${u.n.name} は${b.reason}` };
        }
      }
      return null;
    },
    pass(u, ctx) {
      if (ctx.unblocked && u.path.includes(ctx.unblocked)) return `AS${ctx.unblocked} の遮断は解除済み`;
      return '本日の通達に当たらない';
    },
  },
};

// その日のルールで判定する。違反がなければ受理が正解、あれば違反コードのどれでも正しい却下理由。
export function evaluate(u, ctx, codes = ctx.rules) {
  const out = [];
  for (const code of RULE_ORDER) {
    if (!codes.has(code)) continue;
    const v = RULES[code].check(u, ctx);
    if (v) out.push(v);
  }
  return out;
}

// 現実の基準（ボゴン・予約AS は完全版）での違反。ジェネレータが「意図しない違反」を避けるのに使う。
export function evaluateUniversal(u, ctx) {
  const full = { ...ctx, asnExtended: true, bogonExtra: true };
  return evaluate(u, full, UNIVERSAL);
}
