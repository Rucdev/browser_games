// ゲーム世界のデータ。登場する組織・AS 番号・アドレスはすべて架空。
import { parsePrefix } from './net.js';

export const US = { asn: 9600, name: 'ミナトネット', aggregate: '45.80.0.0/20' };
export const BLACKHOLE = `${US.asn}:666`;

// ---- 登場人物（顔は faces.js の仕様） ----
export const PEOPLE = {
  minami: {
    name: 'ミナミ', role: 'ミナトネット 当直長',
    face: { skin: '#e8b088', hair: '#6f6a66', style: 'short', glasses: 'square', headset: true, bg: '#c9d6cf' },
  },
  tanaka: {
    name: 'タナカ', role: '東方テレコム NOC',
    face: { skin: '#f2c9a0', hair: '#2b2620', style: 'side', headset: true, bg: '#d3dbe6' },
  },
  suzuki: {
    name: 'スズキ', role: '西方ネット NOC',
    face: { skin: '#f7d7b5', hair: '#8a5a2b', style: 'bob', bg: '#e6dcc6' },
  },
  kuroda: {
    name: 'クロダ', role: '南方リンク NOC',
    face: { skin: '#d99a68', hair: '#1a1a2e', style: 'spiky', brow: 'heavy', bg: '#e3d0cf' },
  },
  yamamoto: {
    name: 'ヤマモト', role: '北都大学 情報基盤センター',
    face: { skin: '#f2c9a0', hair: '#b0b0b0', style: 'messy', glasses: 'round', bg: '#d6e2d2' },
  },
  sakaki: {
    name: 'サカキ', role: 'みなと中央病院 情報システム課',
    face: { skin: '#f7d7b5', hair: '#2b2620', style: 'long', glasses: 'square', bg: '#d2e3e6' },
  },
  inoue: {
    name: 'イノウエ', role: 'ハヤテ物流 システム部',
    face: { skin: '#e8b088', hair: '#4a3520', style: 'cap', cap: '#2f7d4f', bg: '#e8e0c8' },
  },
  haibara: {
    name: 'ハイバラ', role: '灰色ネットワークス 営業部',
    face: { skin: '#e9c4a0', hair: '#3a3a40', style: 'slick', glasses: 'sun', bg: '#cfcfd4' },
  },
  ootomo: {
    name: 'オオトモ', role: 'ミナトネット 内部監査室',
    face: { skin: '#e8b088', hair: '#555', style: 'bald', glasses: 'round', bg: '#d8d4cc' },
  },
};

// ---- 隣接ネットワーク（ピア台帳） ----
// type: transit = 上流（フルルート） / peer = 対等ピア / customer = 顧客
const RAW_NEIGHBORS = [
  {
    id: 'toho', name: '東方テレコム', asn: 2100, type: 'transit', nh: '151.33.8.21',
    contact: 'tanaka', from: 1,
  },
  {
    id: 'seiho', name: '西方ネット', asn: 3300, type: 'peer', nh: '151.33.8.33',
    asSet: [3300, 3310, 3320], contact: 'suzuki', from: 1,
  },
  {
    id: 'hokuto', name: '北都大学', asn: 5100, type: 'customer', nh: '151.33.8.51',
    prefixes: ['61.20.0.0/22'], contact: 'yamamoto', from: 1,
  },
  {
    id: 'nanpo', name: '南方リンク', asn: 7700, type: 'peer', nh: '151.33.8.77',
    asSet: [7700, 7710], contact: 'kuroda', from: 2,
  },
  {
    id: 'minato', name: 'みなと中央病院', asn: 5200, type: 'customer', nh: '151.33.8.52',
    prefixes: ['103.52.8.0/22'], contact: 'sakaki', from: 2,
  },
  {
    id: 'hayate', name: 'ハヤテ物流', asn: 5300, type: 'customer', nh: '151.33.8.53',
    prefixes: ['122.88.64.0/21'], contact: 'inoue', from: 3,
  },
];
export const NEIGHBORS = RAW_NEIGHBORS.map((n) => ({
  asSet: [], prefixes: [], ...n, prefixObjs: (n.prefixes || []).map(parsePrefix),
}));

export const TYPE_NAME = { transit: 'トランジット', peer: 'ピア', customer: '顧客' };

// ---- インターネット上の経路（誰がどのプレフィックスを持っているか） ----
// roa: ROA の最大長（null なら ROA 未登録 → RPKI は NotFound）
const RAW_ROUTES = [
  { p: '45.80.0.0/20', asn: 9600, roa: 24, owner: 'ミナトネット（自社）' },
  { p: '61.20.0.0/22', asn: 5100, roa: 24, owner: '北都大学' },
  { p: '103.52.8.0/22', asn: 5200, roa: 24, owner: 'みなと中央病院' },
  { p: '122.88.64.0/21', asn: 5300, roa: null, owner: 'ハヤテ物流' },
  { p: '84.23.0.0/18', asn: 3300, roa: 24, owner: '西方ネット' },
  { p: '84.23.128.0/20', asn: 3310, roa: null, owner: '西方ネットの顧客' },
  { p: '197.40.0.0/20', asn: 3320, roa: 22, owner: '西方ネットの顧客' },
  { p: '110.66.0.0/17', asn: 7700, roa: 24, owner: '南方リンク' },
  { p: '110.66.200.0/22', asn: 7710, roa: null, owner: '南方リンクの顧客' },
  { p: '58.21.0.0/16', asn: 2100, roa: 24, owner: '東方テレコム' },
  { p: '31.44.0.0/16', asn: 4400, roa: 24, owner: 'ヨツバ回線' },
  { p: '77.48.10.0/23', asn: 4810, roa: null, owner: 'シオサイ通信' },
  { p: '89.59.40.0/22', asn: 5940, roa: 22, owner: 'コハク電算' },
  { p: '143.61.0.0/16', asn: 6120, roa: 20, owner: 'アオバ学術網' },
  { p: '172.32.0.0/16', asn: 6880, roa: null, owner: 'ツバメ放送' },
  { p: '202.81.20.0/22', asn: 8120, roa: 24, owner: 'ヤマト証券' },
  { p: '212.91.40.0/21', asn: 9140, roa: null, owner: 'カモメ商事' },
  { p: '100.128.0.0/14', asn: 6451, roa: null, owner: 'イカリ網' },
  { p: '185.88.0.0/22', asn: 8800, roa: 24, owner: 'クリアパイプ（DDoS 対策事業者）' },
  { p: '185.66.60.0/22', asn: 6660, roa: null, owner: '灰色ネットワークス' },
];
export const ROUTES = RAW_ROUTES.map((r) => ({ ...r, prefix: parsePrefix(r.p) }));

export function routesOf(asns) {
  return ROUTES.filter((r) => asns.includes(r.asn));
}

// 上流（トランジット）経由でしか届かない遠くのネットワーク
const LOCAL_ASNS = new Set([9600, 5100, 5200, 5300, 3300, 3310, 3320, 7700, 7710, 2100, 6660]);
export const FAR_ROUTES = ROUTES.filter((r) => !LOCAL_ASNS.has(r.asn));

// 経路の途中に現れる中継 AS（6451 / 6553 は 4 桁。64512〜 のプライベートAS と見間違えやすい）
export const BACKBONE = [1880, 3040, 4130, 5560, 6230, 8420, 9010, 6451, 6553];
// 他人のプレフィックスを名乗る AS（ハイジャック役）
export const HIJACKERS = [4810, 6880, 9140, 6230, 8420, 5560, 4130];

export const OWNER_NAMES = {
  9600: 'ミナトネット', 2100: '東方テレコム', 3300: '西方ネット', 7700: '南方リンク',
  5100: '北都大学', 5200: 'みなと中央病院', 5300: 'ハヤテ物流', 6660: '灰色ネットワークス',
  8800: 'クリアパイプ',
};

// ---- ROA ----
export function baseRoas() {
  return ROUTES.filter((r) => r.roa != null).map((r) => ({ prefix: r.prefix, p: r.p, max: r.roa, asn: r.asn }));
}
// 病院が DDoS 対策事業者の AS を ROA に追加した後の分（Day 6 以降）
export const SCRUBBER_ROA = { prefix: parsePrefix('103.52.8.0/22'), p: '103.52.8.0/22', max: 24, asn: 8800 };

// ---- ボゴン（インターネットに存在しないはずのアドレス） ----
const RAW_BOGONS_BASIC = [
  { p: '10.0.0.0/8', name: 'プライベート' },
  { p: '172.16.0.0/12', name: 'プライベート', range: '172.16〜172.31' },
  { p: '192.168.0.0/16', name: 'プライベート' },
  { p: '192.0.2.0/24', name: 'ドキュメント用' },
  { p: '198.51.100.0/24', name: 'ドキュメント用' },
  { p: '203.0.113.0/24', name: 'ドキュメント用' },
];
const RAW_BOGONS_EXTRA = [
  { p: '100.64.0.0/10', name: 'CGN 共有', range: '100.64〜100.127' },
  { p: '127.0.0.0/8', name: 'ループバック' },
  { p: '169.254.0.0/16', name: 'リンクローカル' },
];
const withPrefix = (b) => ({ range: '', ...b, prefix: parsePrefix(b.p) });
export const BOGONS_BASIC = RAW_BOGONS_BASIC.map(withPrefix);
export const BOGONS_EXTRA = RAW_BOGONS_EXTRA.map(withPrefix);

// ---- 予約 AS ----
export const PRIVATE_ASN_RANGES = [[64512, 65534], [4200000000, 4294967294]];
export const RESERVED_ASN_RANGES = [[0, 0], [23456, 23456], [64496, 131071], [4200000000, 4294967295]];
export const PRIVATE_SAMPLES = [64512, 64600, 64999, 65000, 65001, 65010, 65100, 65432, 65500, 65534, 4200000001];
export const RESERVED_SAMPLES = [0, 23456, 64500, 64510, 65535, 65540, 70000, 4200001234];

export function asnKind(asn) {
  if (asn === 0) return 'AS 0（予約）';
  if (asn === 23456) return 'AS_TRANS（予約）';
  if (asn >= 64496 && asn <= 64511) return 'ドキュメント用AS';
  if (asn >= 64512 && asn <= 65534) return 'プライベートAS';
  if (asn === 65535) return '予約AS';
  if (asn >= 65536 && asn <= 65551) return 'ドキュメント用AS';
  if (asn >= 65552 && asn <= 131071) return '予約AS';
  if (asn >= 4200000000 && asn <= 4294967294) return 'プライベートAS（32 ビット）';
  if (asn === 4294967295) return '予約AS';
  return null;
}
