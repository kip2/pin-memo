// E2E（基本設計 7.4）: WebdriverIO + tauri-driver で、feature e2e 付きで組み立てたアプリを動かす。
// 先に `pnpm tauri build --debug --no-bundle --features e2e` で target/debug/pin-memo を作っておく。
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const exe = process.platform === 'win32' ? 'pin-memo.exe' : 'pin-memo';
const application = process.env.PIN_MEMO_E2E_APP ?? path.join(root, 'target', 'debug', exe);
const artifacts = path.join(here, '.artifacts');

// 設定とメモは毎回まっさらな一時フォルダに置く（起動し直しても同じフォルダを使う）
process.env.PIN_MEMO_CONFIG_DIR ??= mkdtempSync(path.join(os.tmpdir(), 'pin-memo-e2e-'));

let tauriDriver: ChildProcess | undefined;

export const config: WebdriverIO.Config = {
  runner: 'local',
  hostname: '127.0.0.1',
  port: 4444,
  specs: ['./specs/**/*.e2e.ts'],
  maxInstances: 1,
  capabilities: [
    {
      // tauri-driver が読む項目（WebdriverIO の型にはない）
      'tauri:options': { application },
    } as WebdriverIO.Capabilities,
  ],
  logLevel: 'warn',
  outputDir: artifacts,
  reporters: ['spec'],
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 60_000 },
  waitforTimeout: 10_000,

  onPrepare() {
    mkdirSync(artifacts, { recursive: true });
  },

  // tauri-driver を立てる（PATH にあるもの。TAURI_DRIVER で場所を変えられる）。
  // TAURI_NATIVE_DRIVER があれば、その WebDriver（msedgedriver など）を使う（CI で詳しい記録を取るため）
  beforeSession() {
    const native = process.env.TAURI_NATIVE_DRIVER;
    const args = native ? ['--native-driver', native] : [];
    tauriDriver = spawn(process.env.TAURI_DRIVER ?? 'tauri-driver', args, {
      stdio: [null, process.stdout, process.stderr],
    });
  },

  afterSession() {
    tauriDriver?.kill();
  },

  // 失敗したときは画面を残す（CI が e2e/.artifacts/ を上げる）
  async afterTest(test, _context, { passed }) {
    if (passed) return;
    const name = `${test.parent}-${test.title}`.replace(/[^\w.-]+/g, '_').slice(0, 120);
    await browser.saveScreenshot(path.join(artifacts, `${name}.png`)).catch(() => undefined);
  },
};
