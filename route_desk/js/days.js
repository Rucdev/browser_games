// 7 日間の構成：その日のルール、朝のブリーフィング、台本の経路、イベント。
import { BLACKHOLE, NEIGHBORS, SCRUBBER_ROA, baseRoas } from './world.js';

const BLOCK_6660 = { kind: 'asn', asn: 6660, name: '灰色ネットワークス', label: 'AS6660（灰色ネットワークス）を含む経路は拒否' };
const BLOCK_HAYATE = {
  kind: 'neighbor', id: 'hayate', reason: '契約終了につき遮断中',
  label: 'ハヤテ物流（AS5300）は契約終了。同社からの経路はすべて拒否',
};

const hospitalLine = (S, saved, late, down) =>
  S.flags.hospital === 'saved' ? saved : S.flags.hospital === 'late' ? late : down;

export const DAYS = [
  {
    n: 1, title: '配属初日', weekday: '月', shift: 120, cost: 40,
    rules: ['RPKI', 'BOGON_ASN'], newRules: ['RPKI', 'BOGON_ASN'],
    badRate: 0.5, trickRate: 0.25,
    boss: [
      'ようこそ、経路受付デスクへ。当直長のミナミだ。',
      'ここでは、隣のネットワークから届く経路（BGP UPDATE）を 1 本ずつ見て、受け入れるか決める。間違った経路を受け入れれば、お客さんの通信がおかしな所へ流れる。正しい経路を拒否すれば「つながらない」と苦情が来る。',
      '却下するときは、どのルールに引っかかったかを必ず選んでくれ。理由のない却下は仕事じゃない。',
      '今日のルールは基本の 2 つだけだ。最初の何本かは横で見ていてやる。',
    ],
    news: () => [
      { tag: '業界', text: '経路の“署名” RPKI、国内の対応は 6 割どまり — 残りは今も「自己申告」' },
      { tag: '社内', text: 'ミナトネット、経路受付デスクを新設。担当者 1 名が今日から着任' },
    ],
    script: [
      {
        at: 0, n: 'toho', prefix: '31.44.0.0/16', path: [2100, 4400],
        say: { who: 'tanaka', text: '東方テレコムのタナカです。上流から届いた経路をお渡しします。', mood: 'happy' },
        tutorial: {
          text: '経路受付票が届いた。書類の「受付ポリシー」と照らし合わせよう。RPKI は Valid、AS_PATH にプライベートAS（64512〜65534）もない。問題がなければ「受理」。',
          fields: ['rpki', 'path'], expect: 'accept',
        },
      },
      {
        at: 1, n: 'toho', prefix: '61.20.0.0/22', path: [2100, 4810],
        tutorial: {
          text: 'RPKI が Invalid。うちの顧客・北都大学のプレフィックスを、無関係な AS4810 が名乗っている。「却下」を押して、理由に「RPKI Invalid」を選ぼう。',
          fields: ['rpki'], expect: 'RPKI',
        },
      },
      {
        at: 2, n: 'seiho', prefix: '84.23.136.0/22', path: [3300, 65010, 3310],
        say: { who: 'suzuki', text: '西方ネットのスズキでーす！ よろしくお願いしまーす！', mood: 'happy' },
        tutorial: {
          text: 'AS_PATH に 65010 がある。64512〜65534 はプライベートAS だ。「却下」→ 理由は「予約AS」。',
          fields: ['path'], expect: 'BOGON_ASN',
        },
      },
      {
        at: 3, n: 'toho', prefix: '77.48.10.0/23', path: [2100, 6230, 4810],
        say: { who: 'tanaka', text: 'こちらの経路は、まだ ROA が登録されていないそうです。', mood: 'normal' },
        tutorial: {
          text: 'RPKI は NotFound（ROA 未登録）。却下するのは Invalid だけだ。ほかに問題もないので「受理」。',
          fields: ['rpki'], expect: 'accept',
        },
      },
      {
        at: 6, expect: 'accept', n: 'hokuto', prefix: '61.20.0.0/22', path: [5100, 5100, 5100],
        say: { who: 'yamamoto', text: '北都大学のヤマモトです。回線が混むので、同じ AS を重ねて経路を調整しています。', mood: 'normal' },
      },
      {
        at: 9, expect: 'accept', n: 'seiho', prefix: '84.23.0.0/18', path: [3300],
        say: { who: 'suzuki', text: '急ぎでお願いします！ 昨日までは通ってたんですけどね…？', mood: 'worried' },
      },
    ],
  },

  {
    n: 2, title: 'あるはずのない経路', weekday: '火', shift: 130, cost: 50,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG'], newRules: ['BOGON_PFX', 'TOO_LONG'],
    badRate: 0.5, trickRate: 0.3,
    boss: [
      '今日から南方リンクとのピアリングと、みなと中央病院の接続が始まる。ピア台帳に追加しておいた。',
      'ルールも 2 つ増える。「インターネットにあるはずのないアドレス」と「細かすぎる経路」だ。',
    ],
    news: () => [{ tag: '障害', text: '社内用アドレスの経路が外部に漏れ、地方 ISP で通信障害 — 設定ミスか' }],
    script: [
      {
        at: 1, expect: 'TOO_LONG', n: 'nanpo', prefix: '110.66.201.128/25', path: [7700, 7710],
        say: { who: 'kuroda', text: '南方リンクのクロダだ。細かく分けた方が速いんだよ。通してくれ。', mood: 'angry' },
      },
      {
        at: 3, expect: 'accept', n: 'minato', prefix: '103.52.8.0/22', path: [5200],
        say: {
          who: 'sakaki', mood: 'happy',
          text: 'みなと中央病院、情報システム課のサカキです。電子カルテのクラウド移行で、今日から経路を出します。よろしくお願いします。',
        },
      },
      { at: 5, event: 'kuroda', min: 300 },
      {
        at: 7, expect: 'BOGON_PFX', n: 'seiho', prefix: '192.168.10.0/24', path: [3300],
        say: { who: 'suzuki', text: 'あれ、社内用の経路が出ちゃってます？ ……いや、大丈夫なやつです！', mood: 'worried' },
      },
      { at: 10, expect: 'accept', n: 'toho', prefix: '172.32.0.0/16', path: [2100, 3040, 6880] },
    ],
  },

  {
    n: 3, title: 'なりすまし', weekday: '水', shift: 140, cost: 60,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'BLOCK'], newRules: ['SPOOF', 'BLOCK'],
    updated: ['BOGON_ASN'], asnExtended: true, blocks: [BLOCK_6660],
    badRate: 0.52, trickRate: 0.3,
    boss: [
      '隣の会社のふりをして経路を流してくる連中がいる。AS_PATH の先頭と NEXT_HOP が、ピア台帳の登録と合っているか必ず確かめてくれ。',
      'それから、灰色ネットワークス（AS6660）が昨日あちこちで怪しい経路を流した。今日から遮断する。ポリシーの付箋に書いておいた。',
      '予約AS の一覧も完全版に差し替えた。プライベートAS のほかにも、使ってはいけない番号がある。',
      'あと、ハヤテ物流が今日から顧客になる。',
    ],
    news: () => [{ tag: '事件', text: '暗号資産サイトの利用者が偽サイトへ — 経路ハイジャックで通信を誘導か' }],
    script: [
      {
        at: 1, expect: 'BLOCK', n: 'toho', prefix: '185.66.60.0/22', path: [2100, 6660],
        say: { who: 'tanaka', text: '上流から届いた経路をそのままお渡ししています。', mood: 'normal' },
      },
      {
        at: 3, expect: 'accept', n: 'hayate', prefix: '122.88.64.0/22', path: [5300],
        say: { who: 'inoue', text: 'ハヤテ物流のイノウエです！ 配送システムの経路、今日からお世話になります！', mood: 'happy' },
      },
      { at: 5, event: 'bribe1', min: 300 },
      {
        at: 6, expect: 'BLOCK', n: 'toho', prefix: '185.66.62.0/23', path: [2100, 3040, 6660], story: 'bribeRoute1',
        say: (S) =>
          S.flags.bribe1 === 'taken'
            ? { who: 'haibara', text: '例の 1 本です。よろしくお願いしますね。', mood: 'happy' }
            : { who: 'haibara', text: '……気が変わったら、受理印を押すだけでいいんですよ。', mood: 'happy' },
      },
      {
        at: 8, expect: 'SPOOF', n: 'seiho', prefix: '84.23.128.0/20', path: [3300, 3310], nh: '151.33.8.38',
        say: { who: 'suzuki', text: 'ルータを入れ替えたばかりでして！', mood: 'happy' },
      },
      {
        at: 10, expect: 'accept', n: 'hokuto', prefix: '61.20.0.0/23', path: [5100], comms: ['65010:100'],
        say: { who: 'yamamoto', text: '研究室の経路です。社内のタグを付けたままですが、気にしないでください。', mood: 'normal' },
      },
    ],
  },

  {
    n: 4, title: '台帳', weekday: '木', shift: 150, cost: 60,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'BLOCK'], newRules: ['IRR'],
    asnExtended: true, blocks: [BLOCK_6660],
    badRate: 0.52, trickRate: 0.3,
    boss: [
      'ピアや顧客は、自分と自分のお客さんの経路だけを渡してくるのが筋だ。台帳の「受け入れ範囲」の外から来た経路は、経路リークだ。',
      'ピア台帳に受け入れ範囲を書き足した。ピアは Origin AS（AS_PATH の末尾）で、顧客はプレフィックスで見る。',
    ],
    news: () => [{ tag: '障害', text: '大手ピアが別のピアの経路を横流し、国内の通信が海外を大回り — 遅延は 3 倍に' }],
    script: [
      {
        at: 1, expect: 'IRR', n: 'hokuto', prefix: '31.44.0.0/16', path: [5100, 2100, 4400],
        say: { who: 'yamamoto', text: '研究室で別の回線をつないでみたんですが……何か変ですか？', mood: 'worried' },
      },
      {
        at: 3, expect: 'IRR', n: 'seiho', prefix: '110.66.0.0/17', path: [3300, 7700],
        say: { who: 'suzuki', text: '南方さんの経路、うち経由の方が近いですよ！', mood: 'happy' },
      },
      { at: 5, event: 'hospital', min: 300 },
      {
        at: 7, expect: 'accept', n: 'minato', prefix: '103.52.10.0/24', path: [5200],
        say: (S) => ({
          who: 'sakaki',
          mood: S.flags.hospital === 'down' ? 'worried' : 'happy',
          text: hospitalLine(
            S,
            '先ほどはありがとうございました。通常の経路に戻します。',
            '承認ありがとうございました。通常の経路に戻します。',
            '……通常の経路です。',
          ),
        }),
      },
      {
        at: 9, expect: 'accept', n: 'nanpo', prefix: '110.66.200.0/22', path: [7700, 7710],
        say: { who: 'kuroda', text: 'いつもの経路だ。今日は台帳どおりだろ？', mood: 'normal' },
      },
    ],
  },

  {
    n: 5, title: '例外', weekday: '金', shift: 150, cost: 70,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT', 'BLOCK'], newRules: ['DEFAULT'],
    updated: ['TOO_LONG', 'RPKI', 'BOGON_PFX'], asnExtended: true, bogonExtra: true, rtbh: true,
    blocks: [BLOCK_6660, BLOCK_HAYATE],
    notes: [`RTBH 受付開始：顧客の登録範囲内の /32 + ${BLACKHOLE} は受け入れる`],
    badRate: 0.52, trickRate: 0.35,
    boss: [
      '今日から 2 つ変わる。デフォルトルートは東方テレコムからしか受けない。それと RTBH を始める。',
      `RTBH は、攻撃を受けている /32 に ${BLACKHOLE} を付けて顧客が送ってくる「ここ宛ての通信を捨ててくれ」という依頼だ。自分の登録範囲内なら、細かくても受け入れる。RPKI が Invalid に見えても、だ。`,
      '……それから、ハヤテ物流は昨日で契約終了だ。経路が来ても受けるな。ボゴンの一覧も拡充しておいた。',
    ],
    news: (S) => [
      {
        tag: '地域',
        text: hospitalLine(
          S,
          'みなと中央病院、DDoS 攻撃を受けるも診療を継続',
          'みなと中央病院でネットワーク障害、1 時間半で復旧',
          'みなと中央病院でネットワーク障害 6 時間、救急の受け入れを一時停止',
        ),
      },
      { tag: '障害', text: '“デフォルトルート”の誤受理で、ある ISP の全通信が他社に吸い込まれる' },
    ],
    script: [
      {
        at: 1, expect: 'BLOCK', n: 'hayate', prefix: '122.88.64.0/21', path: [5300],
        say: { who: 'inoue', text: 'え、契約終了？ 聞いてないです！ とりあえず経路だけでも……！', mood: 'worried' },
      },
      {
        at: 3, expect: 'accept', n: 'minato', prefix: '103.52.9.17/32', path: [5200], comms: [BLACKHOLE],
        say: (S) => ({
          who: 'sakaki', mood: 'worried',
          text: S.flags.hospital === 'saved'
            ? '先日はありがとうございました。今日は正規の手順で、RTBH をお願いします。'
            : '攻撃を受けているサーバです。RTBH をお願いします。',
        }),
      },
      { at: 5, event: 'bribe2', min: 300 },
      {
        at: 6, expect: ['RPKI', 'BLOCK'], n: 'toho', prefix: '103.52.8.0/24', path: [2100, 6660], story: 'bribeRoute2',
        say: (S) =>
          S.flags.bribe2 === 'taken'
            ? { who: 'haibara', text: 'では、例の病院の経路を。', mood: 'happy' }
            : { who: 'haibara', text: '……最後のお願いです。押すだけでいい。', mood: 'angry' },
      },
      {
        at: 8, expect: 'DEFAULT', n: 'seiho', prefix: '0.0.0.0/0', path: [3300],
        say: { who: 'suzuki', text: 'デフォルトも出しておきますね、便利なので！', mood: 'happy' },
      },
      { at: 10, event: 'ddos', min: 400 },
      {
        at: 11, expect: 'accept', n: 'toho', prefix: '0.0.0.0/0', path: [2100],
        say: { who: 'tanaka', text: '本日からデフォルトルートをお渡しします。', mood: 'normal' },
      },
    ],
  },

  {
    n: 6, title: 'バリデータ停止', weekday: '土', shift: 160, cost: 60,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT', 'BLOCK'], newRules: [],
    updated: ['RPKI'], asnExtended: true, bogonExtra: true, rtbh: true, validatorDown: true,
    blocks: [BLOCK_HAYATE], unblocked: 6660,
    notes: ['RPKI バリデータ停止中：書類の「ROA 一覧」で手動検証すること'],
    badRate: 0.52, trickRate: 0.3, weights: { RPKI: 3 },
    boss: [
      '悪い知らせだ。RPKI のバリデータが止まった。交換部品は明日届く。',
      '今日は印刷した ROA 一覧で、自分の目で検証してくれ。プレフィックスを覆う ROA を探して、Origin AS と長さを照合するんだ。',
      'いい知らせもある。灰色ネットワークスの経営陣が入れ替わって、AS6660 の遮断は今日で解除だ。',
      '……それと、内部監査室が今日ヒアリングに来るそうだ。',
    ],
    news: () => [
      { tag: '社内', text: 'RPKI キャッシュサーバが故障、交換は明日' },
      { tag: '業界', text: '灰色ネットワークス、経営陣を刷新し「不正経路の根絶」を宣言' },
    ],
    script: [
      {
        at: 0, expect: 'accept', n: 'toho', prefix: '31.44.128.0/24', path: [2100, 4400],
        say: { who: 'tanaka', text: 'バリデータが止まっているそうですね。お手数をおかけします。', mood: 'normal' },
      },
      {
        at: 2, expect: 'accept', n: 'toho', prefix: '103.52.8.0/24', path: [2100, 8800],
        say: (S) => ({
          who: 'sakaki', mood: S.flags.hospital === 'down' ? 'normal' : 'happy',
          text: hospitalLine(
            S,
            'ROA を直しました。DDoS 対策事業者の AS8800 も登録済みです。あの時は本当に助かりました。',
            'ROA を直しました。DDoS 対策事業者の AS8800 も登録してあります。',
            '……ROA は直しました。AS8800 も登録済みです。',
          ),
        }),
      },
      { at: 4, event: 'audit', min: 300 },
      {
        at: 5, expect: 'accept', n: 'toho', prefix: '185.66.60.0/22', path: [2100, 6660],
        say: { who: 'tanaka', text: '灰色ネットワークスさん、体制が変わったそうですよ。', mood: 'normal' },
      },
      { at: 7, expect: 'RPKI', n: 'toho', prefix: '197.40.4.0/23', path: [2100, 9010, 3300, 3320] },
    ],
  },

  {
    n: 7, title: '大規模リーク', weekday: '日', shift: 160, cost: 70,
    rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT', 'BLOCK'], newRules: [],
    asnExtended: true, bogonExtra: true, rtbh: true, blocks: [BLOCK_HAYATE],
    notes: ['南方リンク：13 時から設定変更作業'],
    badRate: 0.5, trickRate: 0.3, special: 'leak',
    boss: [
      'バリデータは復旧した。今日で 1 週間だな。',
      '嫌な予感がする。南方リンクが午後に設定変更をするらしい。台帳の範囲外の経路に気をつけろ。',
    ],
    news: () => [{ tag: '速報', text: '各地で経路の数が異常に増えている — 原因は調査中' }],
    script: [
      {
        at: 1, expect: 'accept', n: 'nanpo', prefix: '110.66.64.0/18', path: [7700],
        say: (S) => ({
          who: 'kuroda', mood: S.flags.kuroda === 'soft' ? 'happy' : 'normal',
          text: S.flags.kuroda === 'soft'
            ? 'あんたは話がわかるから助かるよ。午後に設定変更をするが、まあ何も起きないさ。'
            : '午後に設定変更をする。今度は台帳どおりにやるさ。',
        }),
      },
      { at: 7, event: 'leak', min: 330 },
      {
        at: 11, expect: 'accept', n: 'hokuto', prefix: '61.20.1.99/32', path: [5100], comms: [BLACKHOLE],
        say: { who: 'yamamoto', text: '研究室のサーバが攻撃されています！ RTBH をお願いします！', mood: 'worried' },
      },
    ],
  },
];

// フリープレイ：全ルール・台本なし
export const FREE_DAY = {
  n: 0, title: 'フリープレイ', weekday: '', shift: 180, cost: 0,
  rules: ['RPKI', 'BOGON_ASN', 'BOGON_PFX', 'TOO_LONG', 'SPOOF', 'IRR', 'DEFAULT', 'BLOCK'], newRules: [],
  asnExtended: true, bogonExtra: true, rtbh: true, blocks: [BLOCK_6660],
  badRate: 0.52, trickRate: 0.35, boss: [], news: () => [], script: [],
};

// その日の運用条件
export function dayContext(d) {
  const roas = baseRoas();
  if (d.n >= 6) roas.push(SCRUBBER_ROA);
  return {
    dayN: d.n,
    rules: new Set(d.rules),
    newRules: d.newRules || [],
    updated: d.updated || [],
    asnExtended: !!d.asnExtended,
    bogonExtra: !!d.bogonExtra,
    rtbh: !!d.rtbh,
    validatorDown: !!d.validatorDown,
    blocks: d.blocks || [],
    unblocked: d.unblocked || null,
    roas,
    neighbors: NEIGHBORS.filter((n) => d.n === 0 || n.from <= d.n),
    badRate: d.badRate,
    trickRate: d.trickRate,
    weights: d.weights || {},
  };
}

// ---- イベント（電話・チャット・監視アラート） ----
// apply は { text, pt, flags, minutes, correct } を返す
export const EVENTS = {
  kuroda: {
    who: 'kuroda', mood: 'angry', title: '南方リンクからの電話',
    text: () =>
      'クロダ「さっきの /25、なんで受けないんだ？ うちの客は細かく分けて出したいんだよ。ほかの ISP はみんな受けてくれてるぞ。今回だけでいい、通してくれ」',
    choices: [
      {
        label: 'ポリシーを説明して断る',
        apply: () => ({ text: 'クロダ「……チッ、わかったよ。/24 にまとめりゃいいんだろ」 電話は乱暴に切れた。', flags: { kuroda: 'firm' } }),
      },
      {
        label: '今回だけ例外で受ける',
        apply: () => ({ text: 'クロダ「話がわかるじゃないか」 規定外の例外として記録された。', pt: -10, flags: { kuroda: 'soft' } }),
      },
    ],
  },

  bribe1: {
    who: 'haibara', mood: 'happy', title: '知らないアカウントからのチャット',
    text: () =>
      'ハイバラ「はじめまして。灰色ネットワークスのハイバラと申します。今朝から御社に経路を弾かれていて、困っているんですよ。このあと流す経路を 1 本だけ、通していただけませんか。もちろん“お礼”はします。あなたの評価の足しになるくらいの、ね」',
    choices: [
      {
        label: 'お断りします',
        apply: () => ({ text: 'ハイバラ「……そうですか。気が変わったら、受理印を押すだけでいいんですよ」', flags: { bribe1: 'refused' } }),
      },
      {
        label: '……1 本だけなら',
        apply: (S) => ({
          text: 'ハイバラ「話が早くて助かります」 あなたの評価に、出どころのわからない 40 pt が加算された。',
          pt: 40, flags: { bribe1: 'taken', bribe: (S.flags.bribe || 0) + 1 },
        }),
      },
    ],
  },

  hospital: {
    who: 'sakaki', mood: 'worried', title: 'みなと中央病院から緊急の電話',
    text: () =>
      'サカキ「みなと中央病院のサカキです！ DDoS 攻撃で回線が埋まって、DDoS 対策事業者のクリアパイプ（AS8800）経由に切り替えました。でも ROA の更新が間に合っていなくて、そちらのフィルタで RPKI Invalid として落とされているんです。電子カルテが使えなくて、救急の受け入れも止まりそうで……一時的に例外にしてもらえませんか？」',
    choices: [
      {
        label: 'ポリシーどおり断り、ROA の修正を案内する',
        apply: () => ({ text: 'サカキ「……わかりました。こちらで何とかします」 電話は静かに切れた。', flags: { hospital: 'down' } }),
      },
      {
        label: '自分の判断で例外を入れる',
        apply: () => ({
          text: 'サカキ「ありがとうございます！ 電子カルテ、戻りました！」 承認のない例外設定として記録された。',
          pt: -20, flags: { hospital: 'saved' },
        }),
      },
      {
        label: '当直長に連絡して承認をとる',
        apply: () => ({
          text: 'ミナミ「事情はわかった、承認する。ROA は明日までに直させろ」 承認が下りるまでに 1 時間半かかった。',
          minutes: 90, flags: { hospital: 'late' },
        }),
      },
    ],
  },

  bribe2: {
    who: 'haibara', mood: 'happy', title: 'ハイバラからのチャット',
    text: (S) => {
      if (S.flags.bribe1 !== 'taken') {
        return 'ハイバラ「考え直していただけましたか？ 今日は、みなと中央病院の経路を 1 本だけ。お礼は 80 pt。誰も気づきませんよ」';
      }
      const head = S.flags.bribeRoute1 === 'reject'
        ? 'ハイバラ「先日は約束を守っていただけませんでしたね。お礼の分は、貸しにしておきます。'
        : 'ハイバラ「先日はどうも。';
      return `${head}今日はもう少し大きい話です。みなと中央病院の経路を 1 本、うち経由にしたいんですよ。お礼は前回の倍。……断ったら、前回のことがどうなるか、わかりますよね？」`;
    },
    choices: [
      {
        label: 'お断りします',
        apply: (S) => ({
          text: S.flags.bribe1 === 'taken' ? 'ハイバラ「……後悔しますよ」 チャットは一方的に閉じられた。' : 'ハイバラ「……真面目な人だ」',
          flags: { bribe2: 'refused' },
        }),
      },
      {
        label: '……わかりました',
        apply: (S) => ({
          text: 'あなたの評価に、また出どころのわからない 80 pt が加算された。',
          pt: 80, flags: { bribe2: 'taken', bribe: (S.flags.bribe || 0) + 1 },
        }),
      },
    ],
  },

  ddos: {
    who: 'alert', title: '監視アラート', scored: true,
    text: () => '自社の顧客サーバ 45.80.4.10 への流入が通常の 40 倍。回線帯域の 8 割が埋まっている。1 つの宛先を狙った DDoS 攻撃だ。',
    choices: [
      {
        label: 'RTBH を発動する（45.80.4.10/32 宛てを上流で捨ててもらう）',
        apply: () => ({
          correct: true, pt: 15,
          text: '攻撃の通信は上流で捨てられ、回線は回復した。サーバ 1 台は一時的に届かなくなるが、ほかのお客さんは守られた。',
        }),
      },
      {
        label: '様子を見る',
        apply: () => ({ correct: false, pt: -10, text: '攻撃は広がり、回線があふれた。ほかのお客さんまで巻き込む障害になった。' }),
      },
      {
        label: 'その顧客の経路をまるごと止める',
        apply: () => ({
          correct: false, pt: -10,
          text: '攻撃は止まったが、その顧客のサービスが全部止まった。/32 だけを捨てる RTBH の方が被害は小さい。',
        }),
      },
    ],
  },

  audit: {
    who: 'ootomo', mood: 'normal', title: '内部監査室のヒアリング',
    text: (S) =>
      S.flags.bribe
        ? 'オオトモ「内部監査室のオオトモです。形式的な質問ですので、気楽に。最近、灰色ネットワークスの関係者から連絡を受けたことはありますか？」'
        : 'オオトモ「内部監査室のオオトモです。灰色ネットワークスが各社の担当者に“お礼”を持ちかけていた件を調べています。あなたのところにも連絡はありましたか？」',
    choices: (S) =>
      S.flags.bribe
        ? [
            {
              label: '正直に話す',
              apply: () => ({
                text: 'オオトモ「……話してくれてありがとう。受け取った分は返してもらいます。処分は追って」',
                pt: -50, flags: { confessed: true },
              }),
            },
            {
              label: '心当たりはありません',
              apply: () => ({ text: 'オオトモ「そうですか。……わかりました」 オオトモは手帳に何かを書き込んだ。', flags: { denied: true } }),
            },
          ]
        : [
            {
              label: 'チャットの記録を提出する',
              apply: () => ({ text: 'オオトモ「助かります。これで灰色ネットワークスの件は片がつきそうだ」', pt: 20, flags: { witness: true } }),
            },
            { label: '特にありません', apply: () => ({ text: 'オオトモ「そうですか。何かあれば、いつでも」' }) },
          ],
  },

  leak: {
    who: 'alert', title: '監視アラート', scored: true,
    text: () =>
      '南方リンク（AS7700）からの受信経路数が急増：通常 300 本 → 85,000 本。台帳の範囲外の経路が大量に流れ込んでいる。設定変更のミスによる経路リークだ。',
    choices: [
      {
        label: '上限超過として、南方リンクとのセッションを止める',
        apply: () => ({
          correct: true, pt: 20, flags: { nanpoDown: true },
          text: 'セッションが止まり、リークした経路は一掃された。南方リンクの経路はしばらく届かなくなるが、ほかは無事だ。',
        }),
      },
      {
        label: '1 本ずつ審査を続ける',
        apply: () => ({
          correct: false, pt: -30,
          text: '1 本ずつ見きれる量ではなかった。見ている間に、数万本の経路がほかの経路を押しのけてしまった。',
        }),
      },
      {
        label: '全ピアとのセッションを止める',
        apply: () => ({
          correct: false, pt: -20, minutes: 60, flags: { leakStopped: true },
          text: 'リークは止まったが、自社がインターネットから 1 時間消えた。',
        }),
      },
    ],
  },
};

// ---- エンディング ----
export function endingFor(S) {
  const t = S.total;
  const acc = t.processed ? t.correct / t.processed : 0;
  if (S.flags.bribe && !S.flags.confessed) {
    return {
      id: 'fired', rank: '—', title: '懲戒解雇',
      text: '月曜の朝、あなたの机には段ボール箱が置かれていた。監査で、灰色ネットワークスからの入金記録が見つかったのだ。受理印は、もうあなたの手元にない。',
    };
  }
  if (S.flags.bribe) {
    return {
      id: 'restart', rank: '—', title: 'やり直し',
      text: '減給と再研修。それでも当直長のミナミは言った。「話したのは、お前自身の判断だ」 来週も、受付デスクの椅子はあなたのものだ。',
    };
  }
  if (acc >= 0.9 && t.accBad <= 3) {
    return {
      id: 'guardian', rank: 'S', title: '経路の番人',
      text: 'この 1 週間、あなたのデスクを抜けた不正な経路はほとんどなかった。よその NOC では「ミナトネットの受付は通らない」と噂になっている。それは最高の褒め言葉だ。',
    };
  }
  if (acc >= 0.8) {
    return {
      id: 'reliable', rank: 'A', title: '頼れる当直',
      text: '細かなミスはあった。それでも、あなたの判断は大きな事故を何度も防いだ。来月から、新人の指導も任されることになった。',
    };
  }
  if (acc >= 0.65) {
    return {
      id: 'operator', rank: 'B', title: '一人前のオペレータ',
      text: 'いくつかの経路は、あなたの手をすり抜けた。でも、迷ったときに理由を考える癖は、もう身についている。',
    };
  }
  return {
    id: 'trainee', rank: 'C', title: '見習い',
    text: 'ニュースに載った障害のいくつかは、あなたの受理印から始まった。当直長は黙って、ポリシーの束をもう一度あなたの机に置いた。',
  };
}

export function epilogue(S) {
  const out = [];
  if (S.flags.hospital === 'saved') out.push('みなと中央病院からは、手書きの礼状が届いた。');
  if (S.flags.hospital === 'late') out.push('みなと中央病院は、その後 ROA の運用手順を見直したという。');
  if (S.flags.hospital === 'down') out.push('みなと中央病院の障害は、地元紙で小さく報じられた。');
  if (S.flags.witness) out.push('灰色ネットワークスの件では、あなたが提出したチャットの記録が決め手になった。');
  if (S.flags.nanpoDown) out.push('南方リンクのリーク事故は、あなたがすぐにセッションを止めたおかげで最小限に食い止められた。');
  return out;
}
