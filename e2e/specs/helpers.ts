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
    fontColor: string;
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
 * 要素の DOM の文字（textContent）が期待どおりになるまで待つ。
 * WebDriver の getText（toHaveText）は「見えている文字」を返すため、Linux（WebKitGTK）の CI では
 * 日本語の札（省略のため overflow: hidden）が "" と読まれた（日本語のフォントがなく字の幅が 0 になるためとみられる）。
 * 文字が正しいかはこちらで確かめ、見た目はスクリーンショット（scripts/screenshots.mjs）で確かめる。
 */
export async function waitForTextContent(
  selector: string,
  expected: string | RegExp,
): Promise<void> {
  let last: string | null = null;
  try {
    await browser.waitUntil(async () => {
      last = await browser.execute(
        (s: string) => document.querySelector(s)?.textContent ?? null,
        selector,
      );
      return (
        last !== null && (typeof expected === 'string' ? last === expected : expected.test(last))
      );
    });
  } catch {
    throw new Error(
      `${selector} の文字が ${String(expected)} にならない／最後の文字: ${JSON.stringify(last)}`,
    );
  }
}

/**
 * 要素が描画されているか（display: none・visibility: hidden でないか）を computed style で見る。
 * waitForTextContent は文字しか見ないので、見えていることはこちらで確かめる。字の幅には頼らない
 * （CI で日本語の字の幅が 0 になる件と関係しないように）。
 */
export async function isRendered(selector: string): Promise<boolean> {
  return browser.execute((s: string) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }, selector);
}
