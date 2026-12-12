#!/usr/bin/env node
// 画面のスクリーンショットを撮る（開発用。Q-026。使い方は docs/development.md）。
//
//   node scripts/screenshots.mjs [--out <フォルダ>] [--only <場面名の一部>] [--skip-build]
//
// 1. プレビュー（Tauri の API を偽物にした画面。screenshots/preview/）を screenshots/build に静的にビルドする。
// 2. この中で小さな HTTP サーバーを立て、headless の chromium で場面ごとにページを開いて PNG を撮る。
// 3. 撮った場面の一覧を <出力先>/index.json に書く。既定の出力先は screenshots/out。
//
// chromium は環境変数 PIN_MEMO_CHROMIUM で指定できる。無ければ Playwright の chrome-headless-shell、
// Playwright の chromium、/usr/bin/chromium の順に探す。
// 本物の WebKitGTK・WebView2 ではなく chromium で描くので、細かい描き方は実機と違うことがある。
import { execFile, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = join(ROOT, 'screenshots', 'build');

// ---- 撮る場面 ----
// 大きさは src-tauri/tauri.conf.json の初期の大きさ（論理 px）に合わせる
const MEMO = { page: 'index.html', width: 320, height: 240 };
const SETTINGS = { page: 'settings.html', width: 560, height: 600 };
// ショートカットキーのウィンドウ（Q-030）。一覧の全部が入るよう縦に伸ばして撮る（初期は 560×640）
const SHORTCUTS = { page: 'shortcuts.html', width: 560, height: 800 };

// scrollbars: true の場面はスクロールバーを隠さずに撮る（長い本文のスクロール。Q-027）
/** @type {{name: string, description: string, page: string, width: number, height: number, params?: Record<string, string>, dark?: boolean, scrollbars?: boolean}[]} */
const SCENES = [
  ...[
    ['mono', '白黒'],
    ['yellow', 'イエロー'],
    ['teal', 'ティール'],
    ['rose', 'ローズ'],
  ].flatMap(([theme, label]) =>
    ['light', 'dark'].map((mode) => ({
      name: `memo-${theme}-${mode}`,
      description: `メモ: ${label}・${mode === 'light' ? 'ライト' : 'ダーク'}（フォーカスなし）`,
      ...MEMO,
      params: { theme, appearance: mode, focus: '0' },
    })),
  ),
  ...[
    ['tokyo-night', 'Tokyo Night', 'dark'],
    ['catppuccin', 'Catppuccin', 'light'],
    ['gruvbox', 'Gruvbox', 'dark'],
  ].map(([theme, label, mode]) => ({
    name: `memo-${theme}-${mode}`,
    description: `メモ: ${label}・${mode === 'light' ? 'ライト' : 'ダーク'}（フォーカスなし）`,
    ...MEMO,
    params: { theme, appearance: mode, focus: '0' },
  })),
  {
    name: 'memo-focus-mono-light',
    description: 'メモ: 入力中（本文にフォーカスあり・白黒・ライト）',
    ...MEMO,
    params: { theme: 'mono', appearance: 'light', focus: '1' },
  },
  {
    name: 'memo-focus-teal-dark',
    description: 'メモ: 入力中（本文にフォーカスあり・ティール・ダーク）',
    ...MEMO,
    params: { theme: 'teal', appearance: 'dark', focus: '1' },
  },
  {
    name: 'memo-ontop-off-light',
    description: 'メモ: 常に最前面がオフ（ステータスバーのピンが薄い線。白黒・ライト。Q-028）',
    ...MEMO,
    params: { theme: 'mono', appearance: 'light', focus: '0', onTop: '0' },
  },
  {
    name: 'memo-ontop-off-dark',
    description: 'メモ: 常に最前面がオフ（ステータスバーのピンが薄い線。ティール・ダーク。Q-028）',
    ...MEMO,
    params: { theme: 'teal', appearance: 'dark', focus: '0', onTop: '0' },
  },
  {
    name: 'memo-notice-hotkey',
    description:
      'メモ: 知らせあり（キーを登録できなかった。保存の状態「保存済み」と並べる・イエロー・ライト）',
    ...MEMO,
    params: { theme: 'yellow', appearance: 'light', focus: '0', notice: 'hotkey' },
  },
  {
    name: 'memo-notice-hotkey-saving',
    description:
      'メモ: キーを登録できなかった知らせと「保存中…」を並べて出す（入力の直後・ティール・ダーク）',
    ...MEMO,
    params: {
      theme: 'teal',
      appearance: 'dark',
      focus: '0',
      notice: 'hotkey',
      type: '1',
      save: 'hang',
    },
  },
  {
    name: 'memo-notice-hotkey-narrow',
    description:
      'メモ: いちばん狭い幅（200px）でキーの知らせ。保存の状態と文字数は残り、知らせが「…」で省略される（イエロー・ライト）',
    ...MEMO,
    width: 200,
    height: 160,
    params: { theme: 'yellow', appearance: 'light', focus: '0', notice: 'hotkey' },
  },
  {
    name: 'memo-notice-save',
    description:
      'メモ: 知らせあり（保存できなかった。知らせが保存の状態の代わりに出る・白黒・ダーク）',
    ...MEMO,
    params: { theme: 'mono', appearance: 'dark', focus: '0', notice: 'save' },
  },
  {
    name: 'memo-fontcolor-red-light',
    description: 'メモ: 文字の色をテーマに合わせない（赤 #c62828・白黒・ライト）',
    ...MEMO,
    params: { theme: 'mono', appearance: 'light', focus: '0', fontColor: '#c62828' },
  },
  {
    name: 'memo-fontcolor-blue-dark',
    description:
      'メモ: 文字の色をテーマに合わせない（青 #1565c0・ティール・ダーク。暗くて読みにくい例）',
    ...MEMO,
    params: { theme: 'teal', appearance: 'dark', focus: '0', fontColor: '#1565c0' },
  },
  // ---- ステータスバーと長い本文（Q-027） ----
  {
    name: 'memo-status-saving',
    description: 'メモ: ステータスバー「保存中…」（入力の直後・イエロー・ライト）',
    ...MEMO,
    params: { theme: 'yellow', appearance: 'light', focus: '0', type: '1', save: 'hang' },
  },
  {
    name: 'memo-notice-load',
    description:
      'メモ: 知らせあり（メモを読み込めなかった。知らせが保存の状態の代わりに出る・ローズ・ライト）',
    ...MEMO,
    params: { theme: 'rose', appearance: 'light', focus: '0', notice: 'load' },
  },
  {
    name: 'memo-narrow',
    description: 'メモ: いちばん狭い幅（200px）。キーの説明は省略され、札は残る（白黒・ライト）',
    ...MEMO,
    width: 200,
    height: 160,
    params: { theme: 'mono', appearance: 'light', focus: '0' },
  },
  {
    name: 'memo-long-top',
    description: 'メモ: 長い本文（100 行）・先頭。スクロールバーあり（白黒・ライト）',
    ...MEMO,
    scrollbars: true,
    params: { theme: 'mono', appearance: 'light', focus: '0', lines: '100' },
  },
  {
    name: 'memo-long-end-light',
    description: 'メモ: 長い本文（100 行）・最後までスクロール（ティール・ライト）',
    ...MEMO,
    scrollbars: true,
    params: { theme: 'teal', appearance: 'light', focus: '0', lines: '100', scroll: 'end' },
  },
  {
    name: 'memo-long-end-dark',
    description: 'メモ: 長い本文（100 行）・最後までスクロール・入力中（Tokyo Night・ダーク）',
    ...MEMO,
    scrollbars: true,
    params: { theme: 'tokyo-night', appearance: 'dark', focus: '1', lines: '100', scroll: 'end' },
  },
  {
    name: 'settings-light',
    description: '設定: ライト（OS がライト。メモの色は白黒）',
    ...SETTINGS,
    params: { theme: 'mono', appearance: 'system' },
  },
  {
    name: 'settings-dark',
    description: '設定: ダーク（OS がダーク。メモの色は白黒）',
    ...SETTINGS,
    params: { theme: 'mono', appearance: 'system' },
    dark: true,
  },
  {
    name: 'settings-fontcolor-custom-then-theme',
    description:
      '設定: 白黒・ライトで文字の色を「自由に選ぶ」にしてから、メモの色をローズに変えたあと（文字の色は黒のまま）',
    ...SETTINGS,
    params: { theme: 'mono', appearance: 'light', steps: 'font:custom,theme:rose' },
  },
  {
    name: 'settings-fontcolor-preset-then-theme',
    description:
      '設定: 文字の色を既定の色「紺」にしてから、メモの色をティール・表示モードをダークに変えたあと（紺のまま）',
    ...SETTINGS,
    params: { theme: 'mono', appearance: 'light', steps: 'font:#1e3a8a,theme:teal,mode:dark' },
  },
  {
    name: 'settings-light-full',
    description: '設定: ライト・下まで（ウィンドウを縦に伸ばして全体を撮る）',
    ...SETTINGS,
    height: 860,
    params: { theme: 'teal', appearance: 'light' },
  },
  // ---- Vim モード（実験。Q-036） ----
  {
    name: 'memo-vim-normal-light',
    description:
      'メモ: Vim モード・ノーマル（モードの札 NORMAL、ブロックのカーソル、Esc のぶつかりを赤く出す・白黒・ライト）',
    ...MEMO,
    params: { theme: 'mono', appearance: 'light', focus: '1', vim: '1' },
  },
  {
    name: 'memo-vim-insert-dark',
    description: 'メモ: Vim モード・挿入（i を押したあと。札 INSERT・ティール・ダーク）',
    ...MEMO,
    params: { theme: 'teal', appearance: 'dark', focus: '1', vim: '1', vimKeys: 'i' },
  },
  {
    name: 'memo-vim-conflicts-skipped',
    description:
      'メモ: Vim モード・ぶつかり 2 件（「ほか 1 件」）と vimrc で飛ばした行の知らせ（イエロー・ライト）',
    ...MEMO,
    width: 480,
    params: {
      theme: 'yellow',
      appearance: 'light',
      focus: '1',
      vim: '1',
      vimrc: 'sample',
      conflicts: 'many',
    },
  },
  {
    name: 'memo-vim-narrow',
    description:
      'メモ: Vim モード・いちばん狭い幅（200px）。文字数を隠し、ぶつかりの知らせは頭だけ「…」で出す（Tokyo Night・ダーク）',
    ...MEMO,
    width: 200,
    height: 160,
    params: { theme: 'tokyo-night', appearance: 'dark', focus: '1', vim: '1' },
  },
  {
    name: 'settings-vim-light',
    description:
      '設定: Vim モード（実験）の欄。vimrc の場所・ぶつかり（赤）・飛ばした行の一覧（ライト。下まで）',
    ...SETTINGS,
    height: 1400,
    params: { theme: 'mono', appearance: 'light', vim: '1', vimrc: 'sample', conflicts: 'many' },
  },
  {
    name: 'settings-vim-dark',
    description: '設定: Vim モード（実験）の欄。vimrc を読めなかったとき（ダーク。下まで）',
    ...SETTINGS,
    height: 1200,
    params: { theme: 'mono', appearance: 'system', vim: '1', vimrc: 'error' },
    dark: true,
  },
  {
    name: 'settings-vim-off',
    description: '設定: Vim モードを切っているとき（既定。一覧は出さない・ライト。下まで）',
    ...SETTINGS,
    height: 1100,
    params: { theme: 'mono', appearance: 'light' },
  },
  {
    name: 'shortcuts-vim-conflict-light',
    description:
      'ショートカットキーのウィンドウ: Vim モードで Vim のキーと重なる行（Esc・Ctrl+R）に赤い印（ライト）',
    ...SHORTCUTS,
    height: 900,
    params: { vim: '1', conflicts: 'many' },
  },
  ...[false, true].flatMap((dark) => {
    const mode = dark ? 'dark' : 'light';
    const label = dark ? 'ダーク' : 'ライト';
    return [
      {
        name: `shortcuts-${mode}`,
        description: `ショートカットキーのウィンドウ: ふつう（${label}）`,
        ...SHORTCUTS,
        dark,
      },
      {
        name: `shortcuts-capture-${mode}`,
        description: `ショートカットキーのウィンドウ: 入力モード（「文字を大きく」の「変更」を押したところ・${label}）`,
        ...SHORTCUTS,
        params: { capture: 'fontLarger' },
        dark,
      },
      {
        name: `shortcuts-holding-${mode}`,
        description: `ショートカットキーのウィンドウ: 入力モードで Ctrl+Alt を押している途中（${label}）`,
        ...SHORTCUTS,
        params: { capture: 'insertTime', press: 'Ctrl+Alt+' },
        dark,
      },
      {
        name: `shortcuts-conflict-${mode}`,
        description: `ショートカットキーのウィンドウ: ぶつかったときの注意（「文字を大きく」に Ctrl+Alt+T を押した・${label}）`,
        ...SHORTCUTS,
        params: { capture: 'fontLarger', press: 'Ctrl+Alt+T' },
        dark,
      },
    ];
  }),
];

// ---- 引数 ----
function parseArgs(argv) {
  const opts = { out: join(ROOT, 'screenshots', 'out'), only: null, build: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = resolve(argv[++i] ?? '');
    else if (a === '--only') opts.only = argv[++i] ?? '';
    else if (a === '--skip-build') opts.build = false;
    else if (a === '-h' || a === '--help') {
      console.log(
        '使い方: node scripts/screenshots.mjs [--out <フォルダ>] [--only <場面名の一部>] [--skip-build]',
      );
      process.exit(0);
    } else {
      console.error(`知らない引数です: ${a}`);
      process.exit(2);
    }
  }
  return opts;
}

// ---- chromium を探す ----
function findChromium() {
  if (process.env.PIN_MEMO_CHROMIUM) return process.env.PIN_MEMO_CHROMIUM;
  const pw = join(homedir(), '.cache', 'ms-playwright');
  const candidates = [];
  if (existsSync(pw)) {
    const dirs = readdirSync(pw).sort().reverse();
    for (const d of dirs.filter((x) => x.startsWith('chromium_headless_shell-'))) {
      candidates.push(join(pw, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
    }
    for (const d of dirs.filter((x) => /^chromium-\d+$/.test(x))) {
      candidates.push(join(pw, d, 'chrome-linux64', 'chrome'));
    }
  }
  candidates.push('/usr/bin/chromium', '/usr/bin/google-chrome');
  const found = candidates.find((c) => existsSync(c));
  if (!found)
    throw new Error('chromium が見つかりません。PIN_MEMO_CHROMIUM で場所を指定してください');
  return found;
}

// ---- 静的ファイルのサーバー ----
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function serve(dir) {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    const file = join(dir, path === sep || path === '/' ? 'index.html' : path);
    if (!file.startsWith(dir + sep) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// ---- 撮る ----
async function shoot(chromium, baseUrl, scene, outDir, profile) {
  const query = new URLSearchParams(scene.params ?? {}).toString();
  const url = `${baseUrl}/${scene.page}${query ? `?${query}` : ''}`;
  const file = join(outDir, `${scene.name}.png`);
  const args = [
    '--headless',
    '--no-sandbox',
    '--no-zygote',
    '--disable-gpu',
    ...(scene.scrollbars ? [] : ['--hide-scrollbars']),
    '--no-first-run',
    `--user-data-dir=${profile}`,
    // スマホでも読めるよう 2 倍で撮る。ウィンドウの外（角丸の外）は透明にする
    '--force-device-scale-factor=2',
    '--default-background-color=00000000',
    `--window-size=${scene.width},${scene.height}`,
    // 起動の処理と sceneHooks.ts（300ms 後）が終わるまで待つ
    '--virtual-time-budget=3000',
    `--blink-settings=preferredColorScheme=${scene.dark ? 0 : 1}`,
    ...(scene.dark ? ['--force-dark-mode'] : []),
    `--screenshot=${file}`,
    url,
  ];
  // chromium が ~ に書こうとしないよう、設定・キャッシュの場所を一時フォルダにする
  const env = { ...process.env, HOME: profile, XDG_CONFIG_HOME: profile, XDG_CACHE_HOME: profile };
  await run(chromium, args, { env, timeout: 60_000 });
  if (!existsSync(file)) throw new Error(`${scene.name}: PNG ができませんでした`);
  return file;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.build) {
    const vite = join(ROOT, 'node_modules', '.bin', 'vite');
    const r = spawnSync(
      vite,
      ['build', '--configLoader', 'native', '--config', 'screenshots/preview/vite.config.ts'],
      { cwd: ROOT, stdio: 'inherit' },
    );
    if (r.status !== 0) throw new Error('プレビューのビルドに失敗しました');
  }
  const chromium = findChromium();
  const scenes = SCENES.filter((s) => !opts.only || s.name.includes(opts.only));
  mkdirSync(opts.out, { recursive: true });
  const profile = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'pin-memo-shots-'));
  const server = await serve(BUILD);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  console.log(`chromium: ${chromium}`);
  const done = [];
  try {
    for (const s of scenes) {
      await shoot(chromium, base, s, opts.out, profile);
      console.log(`  ${s.name}.png  ${s.description}`);
      done.push({
        name: s.name,
        description: s.description,
        file: `${s.name}.png`,
        width: s.width,
        height: s.height,
        scale: 2,
      });
    }
  } finally {
    server.close();
  }
  const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const branch = spawnSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' });
  const indexFile = join(opts.out, 'index.json');
  // --only で一部だけ撮り直したときは、前の一覧のほかの場面を残す（並びは SCENES の順）
  const previous =
    opts.only && existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')).scenes : [];
  const byName = new Map([...previous, ...done].map((s) => [s.name, s]));
  const index = {
    takenAt: new Date().toISOString(),
    branch: branch.stdout.trim(),
    commit: commit.stdout.trim(),
    browser: chromium,
    scenes: SCENES.map((s) => byName.get(s.name)).filter(Boolean),
  };
  writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
  console.log(`${done.length} 枚を ${opts.out} に撮りました（一覧: index.json）`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
