// E2E の手伝い: アプリのコマンドを呼ぶ、メモ画面のウィンドウに切り替える。

export interface WindowState {
  visible: boolean;
  alwaysOnTop: boolean;
  decorated: boolean;
  fullscreen: boolean;
  settingsVisible: boolean;
  shortcutsVisible: boolean;
  width: number;
  height: number;
  offsetFromCenter: [number, number];
}

export interface DiskState {
  memo: string;
  settings: {
    theme: string;
    fontSize: number;
    fontColor: string;
    opacity: number;
    appearance: string;
    shortcuts: Record<string, string>;
    autostart: boolean;
    alwaysOnTop: boolean;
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
export const KEY = {
  tab: '\uE004',
  shift: '\uE008',
  ctrl: '\uE009',
  alt: '\uE00A',
  escape: '\uE00C',
  arrowDown: '\uE015',
} as const;

export const MEMO_TITLE = 'pin-memo';
export const SETTINGS_TITLE = 'pin-memo の設定';
export const SHORTCUTS_TITLE = 'pin-memo のショートカットキー';

/**
 * OS のウィンドウの「常に最前面」を確かめられるか。Linux（tao）の is_always_on_top() は
 * ウィンドウマネージャーの知らせでしか変わらず、CI の Xvfb にはウィンドウマネージャーがないので、
 * 切り替えても作ったときの値のまま返る（Q-030）。Linux ではアプリの状態と settings.json で確かめる。
 */
export const OS_REPORTS_ALWAYS_ON_TOP = process.platform === 'win32';

/** 修飾キーを押したまま keys を押し、最後に修飾キーを離す。 */
export async function chord(mods: string[], key: string): Promise<void> {
  await browser.keys([...mods, key]);
  await browser.keys(mods); // 押したままの修飾キーを離す
}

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
