// 各ゲームフォルダを dist/<game>/ にビルドする。
//
// - index.html が読み込むローカルの <script src> をエントリとして esbuild でバンドルし、
//   npm パッケージ（three など）も含めた 1 ファイルの通常スクリプト（IIFE）にする。
//   → 外部 CDN へのリクエストがなくなり、ゲームのフォルダだけで完結する。
// - .js 以外のファイル（HTML / CSS / 画像 / モデルなど）はそのままコピーする。
//
// 使い方:
//   node scripts/build.mjs           dist/ にビルド
//   node scripts/build.mjs --serve   ビルドして http://localhost:8000 で配信（変更を監視）

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SERVE = process.argv.includes('--serve');
const PORT = 8000;

// index.html を持つ直下のフォルダをゲームとみなす
const IGNORED = new Set(['node_modules', 'dist', 'scripts']);
const games = fs
  .readdirSync(ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !IGNORED.has(d.name))
  .map((d) => d.name)
  .filter((name) => fs.existsSync(path.join(ROOT, name, 'index.html')));

// <script src="..."> のうちローカルファイルを参照しているもの
const SCRIPT_RE = /<script\b([^>]*?)\bsrc="([^"]+)"([^>]*)><\/script>/g;
const isLocal = (src) => !/^(https?:)?\/\//.test(src) && !src.startsWith('data:');

function entriesFor(game) {
  const html = fs.readFileSync(path.join(ROOT, game, 'index.html'), 'utf8');
  return [...html.matchAll(SCRIPT_RE)]
    .map((m) => m[2])
    .filter(isLocal)
    .map((src) => {
      const rel = path.posix.join(game, src);
      return { in: path.join(ROOT, rel), out: rel.replace(/\.[cm]?js$/, '') };
    });
}

// バンドル後は通常スクリプトになるので type="module" を外し、同じ実行タイミングになるよう defer を付ける
function rewriteHtml(html) {
  return html.replace(SCRIPT_RE, (tag, before, src, after) => {
    if (!isLocal(src)) return tag;
    const attrs = `${before} ${after}`.replace(/\s*type="module"/, '').replace(/\s*\bdefer\b/, '');
    return `<script defer src="${src}"${attrs.trimEnd() ? ' ' + attrs.trim() : ''}></script>`;
  });
}

// .js 以外をコピー（JS はバンドル結果に含まれる）
function copyStatic(game) {
  const src = path.join(ROOT, game);
  const dest = path.join(DIST, game);
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (file) => fs.statSync(file).isDirectory() || !/\.[cm]?js$/.test(file),
  });
  const htmlPath = path.join(dest, 'index.html');
  fs.writeFileSync(htmlPath, rewriteHtml(fs.readFileSync(htmlPath, 'utf8')));
}

const buildOptions = {
  entryPoints: games.flatMap(entriesFor),
  outdir: DIST,
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !SERVE,
  sourcemap: SERVE ? 'inline' : false,
  logLevel: 'info',
};

fs.rmSync(DIST, { recursive: true, force: true });
games.forEach(copyStatic);

if (SERVE) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  // HTML や画像の変更もコピーし直す
  for (const game of games) {
    fs.watch(path.join(ROOT, game), { recursive: true }, (_event, file) => {
      if (file && !/\.[cm]?js$/.test(file)) copyStatic(game);
    });
  }
  await ctx.serve({ servedir: DIST, port: PORT });
  console.log(`\n  http://localhost:${PORT}/<game>/ で開けます: ${games.join(', ')}\n`);
} else {
  await esbuild.build(buildOptions);
  console.log(`\nbuilt ${games.length} games → dist/: ${games.join(', ')}`);
}
