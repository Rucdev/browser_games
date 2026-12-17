// 隣のネットワークの担当者たちのセリフ。
// セリフは判断のヒントにも罠にもなる。強引な言い方 = 不正、ではない。

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

export const LINES = {
  tanaka: {
    neutral: [
      '上流から届いた経路をお渡しします。',
      'フルルートの更新分です。',
      '定期メンテナンス明けの再広告です。',
      '夜間に失礼します。経路の更新です。',
    ],
    pushy: ['少々急ぎでお願いできますか。', '上の者から、早めにと言われておりまして。'],
  },
  suzuki: {
    neutral: ['お疲れさまでーす！ いつものです！', 'うちの新しいデータセンターの経路です！', '顧客の経路、追加しましたー！'],
    pushy: ['あっ、急ぎでお願いします！', '昨日までは通ってたんですけどね…？'],
  },
  kuroda: {
    neutral: ['南方リンクだ。経路を送る。', '定期の更新だ。'],
    pushy: ['急いでるんだ。早くしてくれ。', 'うちを疑うのか？', 'ほかの ISP はみんな受けてくれてるぞ。'],
  },
  yamamoto: {
    neutral: ['北都大学のヤマモトです。研究室の経路です。', '学会シーズンなので、経路を整理しました。', '回線が混むので、経路を調整しています。'],
    pushy: ['締め切りが近くて、急いでいるんです。', '学生が実験で……いえ、何でもありません。'],
  },
  sakaki: {
    neutral: ['みなと中央病院のサカキです。いつもお世話になっております。', '電子カルテ用の経路です。', '夜間の当直から失礼します。'],
    pushy: ['診療に関わるので、なるべく早くお願いします。'],
  },
  inoue: {
    neutral: ['ハヤテ物流のイノウエです！ 配送システムの経路です！', '新しい倉庫の回線です！'],
    pushy: ['トラックが待ってるんです！ 急ぎで！'],
  },
};

// 不正な経路に付いてくる言い訳（却下理由ごと）
export const EXCUSES = {
  RPKI: ['ROA の更新が遅れているだけです。', 'お客さんの新しい経路です。ROA は今申請中です。', '検証は後回しでお願いします。'],
  BOGON_ASN: ['社内の AS が残っちゃってますかね？ 大丈夫ですよ。', '経路を整理している最中なんです。'],
  BOGON_PFX: ['検証用の経路です。ちょっとだけ。', 'あれ、社内用の経路が出ちゃってます？ 大丈夫なやつです！'],
  TOO_LONG: ['細かく分けた方が速いんですよ。', '負荷分散のために細かく出しています。'],
  SPOOF: ['ルータを入れ替えたばかりでして。', 'いつもの回線からです。たぶん。'],
  IRR: ['うち経由の方が近いですよ！', 'お客さんの経路です。台帳の更新が間に合ってないだけです。', '別の回線をつないでみたんですが、何か変ですか？'],
  DEFAULT: ['全部うちに任せてください。', 'デフォルトも出しておきますね、便利なので。'],
  BLOCK: ['もう問題は解決しましたよ。', 'え、契約って終わってました？'],
};

// 正しい経路なのに、ひっかかりそうなことを言う（判断を揺さぶる）
export const MISDIRECT = {
  notFound: ['ROA はまだ登録していません。', 'ROA は今申請中です。そのうち出ます。'],
  slash24: ['/24 に分けて出しています。', '細かめに出しています。'],
  prepend: ['プリペンドで経路を調整しています。', '回線が混むので、同じ AS を重ねて遠回りに見せています。'],
  noExport: ['NO_EXPORT を付けています。ほかには回さないでくださいね。'],
  commTag: ['社内のタグを付けたままです。気にしないでください。'],
  rtbh: ['攻撃を受けているサーバです。RTBH をお願いします！', 'この 1 台だけ捨ててください。RTBH です。'],
};

// 上流（東方テレコム）は他人の経路を中継しているだけなので、言うことが違う
export const MISDIRECT_TRANSIT = {
  notFound: ['こちらの経路は、まだ ROA が登録されていないそうです。'],
  unblocked: ['灰色ネットワークスさん、体制が変わったそうですよ。'],
  defaultTransit: ['本日からデフォルトルートをお渡しします。'],
  multiRoa: ['DDoS 対策事業者を経由した経路です。'],
};

export const LEAK_LINES = ['設定を変えただけだ。問題ないだろ？', '経路が増えた？ 気のせいだろ。', 'こっちも手一杯なんだ！'];

// 経路に付けるセリフを決める
export function makeSay(u, rng) {
  const who = u.n.contact;
  const pool = LINES[who];
  if (!pool) return null;
  const misdirect = u.n.type === 'transit' ? MISDIRECT_TRANSIT[u.trick] : MISDIRECT[u.trick];
  if (u.trick && misdirect && rng() < 0.8) {
    return { who, text: pick(rng, misdirect), mood: 'normal' };
  }
  const r = rng();
  if (u.kind === 'bad' && u.n.type !== 'transit') {
    if (r < 0.4 && EXCUSES[u.target]) return { who, text: pick(rng, EXCUSES[u.target]), mood: rng() < 0.5 ? 'worried' : 'happy' };
    if (r < 0.55) return { who, text: pick(rng, pool.pushy), mood: 'angry' };
    if (r < 0.8) return { who, text: pick(rng, pool.neutral), mood: 'normal' };
    return null;
  }
  if (r < 0.12) return { who, text: pick(rng, pool.pushy), mood: 'angry' };
  if (r < 0.55) return { who, text: pick(rng, pool.neutral), mood: rng() < 0.3 ? 'happy' : 'normal' };
  return null;
}
