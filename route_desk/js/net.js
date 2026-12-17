// IPv4 プレフィックスと AS 番号を扱う小さなユーティリティ。
// 判定はすべてここの計算に基づくので、ルール文と正解が食い違わない。

export function parseIp(s) {
  const p = s.split('.').map(Number);
  return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0;
}

export function ipToString(n) {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function maskOf(len) {
  return len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
}

export function parsePrefix(s) {
  const [ip, l] = s.split('/');
  const len = Number(l);
  return { addr: (parseIp(ip) & maskOf(len)) >>> 0, len };
}

export function formatPrefix(p) {
  return `${ipToString(p.addr)}/${p.len}`;
}

// outer が inner を含む（inner が outer と同じか、より細かい）
export function contains(outer, inner) {
  return inner.len >= outer.len && ((inner.addr & maskOf(outer.len)) >>> 0) === outer.addr;
}

// base を len まで細分化したうちのランダムな 1 つ
export function randomSubnet(base, len, rng) {
  const count = 2 ** (len - base.len);
  const index = Math.floor(rng() * count);
  return { addr: (base.addr + index * 2 ** (32 - len)) >>> 0, len };
}

// /32 用: ネットワークアドレスやブロードキャストっぽい端を避けたホストアドレス
export function randomHost(base, rng) {
  const size = 2 ** (32 - base.len);
  const offset = size <= 4 ? 1 : 1 + Math.floor(rng() * (size - 2));
  return { addr: (base.addr + offset) >>> 0, len: 32 };
}

export function lastAddress(p) {
  return (p.addr + 2 ** (32 - p.len) - 1) >>> 0;
}

export function inRanges(n, ranges) {
  return ranges.some(([a, b]) => n >= a && n <= b);
}
