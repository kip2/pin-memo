// E2E の手伝い: アプリのコマンドを呼ぶ、メモ画面のウィンドウに切り替える。

export interface WindowState {
  visible: boolean;
  alwaysOnTop: boolean;
  decorated: boolean;
  width: number;
  height: number;
  offsetFromCenter: [number, number];
}

export interface DiskState {
  memo: string;
  settings: {
    theme: string;
    fontSize: number;
    fontFamily: string;
    fontColor: string;
    opacity: number;
    autostart: boolean;
    hotkey: string;
    windowSize: { width: number; height: number };
  };
  idle: boolean;
}

/** アプリのコマンドを呼ぶ（画面の中の Tauri の invoke を使う）。 */
export async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  return browser.execute(
    (c: string, a: Record<string, unknown>) =>
      (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__.invoke(c, a),
    cmd,
    args,
  ) as Promise<T>;
}

/** ウィンドウの題名で切り替える。 */
export async function switchToTitle(title: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      for (const h of await browser.getWindowHandles()) {
        await browser.switchToWindow(h);
        if ((await browser.getTitle()) === title) return true;
      }
      return false;
    },
    { timeoutMsg: `「${title}」のウィンドウが見つからない` },
  );
}

/** WebDriver の特殊キー（W3C WebDriver の表）。 */
export const KEY = { tab: '\uE004', ctrl: '\uE009', alt: '\uE00A' } as const;

export const MEMO_TITLE = 'pin-memo';
export const SETTINGS_TITLE = 'pin-memo の設定';

/** メモ画面の CSS 変数の値。 */
export async function cssVar(name: string): Promise<string> {
  return browser.execute(
    (n: string) => document.documentElement.style.getPropertyValue(n).trim(),
    name,
  );
}

/** ディスクに書き終えるまで待つ。 */
export async function waitForDisk(pred: (d: DiskState) => boolean, msg: string): Promise<void> {
  let last: DiskState | undefined;
  try {
    await browser.waitUntil(async () => {
      last = await invoke<DiskState>('e2e_disk_state');
      return last.idle && pred(last);
    });
  } catch {
    // 落ちたときに、ディスクの中身を残して原因を追えるようにする
    throw new Error(`${msg}／最後のディスクの状態: ${JSON.stringify(last)}`);
  }
}

/**
 * 歯車から設定ウィンドウを開き、最初の描画（設定の読み込み）が終わって見えるまで待つ（Q-029）。
 * 設定ウィンドウは隠したまま作られ、読み込みが終わる前に触ると、あとから届く描画で入力が消える。
 */
export async function openSettings(): Promise<void> {
  await $('#open-settings').click();
  await switchToTitle(SETTINGS_TITLE);
  await browser.waitUntil(
    async () =>
      (await invoke<boolean>('e2e_settings_visible')) &&
      !(await browser.execute(() => document.documentElement.hasAttribute('data-loading'))),
    { timeoutMsg: '設定ウィンドウの読み込みが終わらない' },
  );
}
