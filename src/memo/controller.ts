// メモ画面の動き（詳細設計 2.3）。DOM には触らず、MemoView と Backend を通して動く。
// モデルベーステスト（tests/memoController.test.ts）の対象。
import { resolveScheme } from '../lib/appearance';
import { type Autosaver, createAutosaver, type TextSource, type Timers } from '../lib/autosave';
import { hotkeyLabel, type Platform } from '../lib/hotkeyLabel';
import type { Backend, HotkeyStatus, Unlisten } from '../lib/ipc';
import { dateStamp, type MemoShortcut, type ShortcutMap, timeStamp } from '../lib/memoShortcuts';
import { DEFAULT_SETTINGS, fontStack, type Settings } from '../lib/settings';
import { findTheme, themeVars } from '../lib/themes';

/** 画面の部品（main.ts が DOM で作る。テストでは記録するだけの偽物）。 */
export interface MemoView {
  setText(text: string): void;
  setHotkeyLabel(label: string): void;
  /** null なら知らせを消す */
  setNotice(message: string | null): void;
  /** CSS 変数（--bg など）と文字の大きさ・フォントを当てる */
  applyStyle(vars: Record<string, string>, fontSizePx: number, fontFamily: string): void;
  setReadOnly(readOnly: boolean): void;
  /** カーソルの位置に文字を入れる（選んでいれば置き換え。元に戻せる形で。Q-030） */
  insertText(text: string): void;
}

export interface MemoControllerDeps {
  view: MemoView;
  backend: Backend;
  platform: Platform;
  /** OS がダークか（起動時の値） */
  osDark: boolean;
  timers?: Timers;
  delayMs?: number;
  /** 次の描画で呼ぶ（計測用。既定は requestAnimationFrame） */
  requestFrame?: (fn: () => void) => void;
  /** 今の時刻（日付・時刻を入れるキー。テストで差し替える） */
  now?: () => Date;
}

export const HOTKEY_FAILED_NOTICE = 'キーを登録できませんでした。設定で別のキーを選んでください';
export const LOAD_FAILED_NOTICE = 'メモを読み込めませんでした';
export const SAVE_FAILED_PREFIX = '保存できませんでした';

export interface MemoController {
  /** 起動: メモ・設定・キーの状態を読み、知らせを待ち受ける */
  start(): Promise<void>;
  /** 本文が入力された（関数を渡すと、本文は保存するときに読む） */
  input(text: TextSource): void;
  /** 歯車が押された */
  openSettings(): Promise<void>;
  /** メモの中だけで効くキーが押された（Q-028・Q-030）。失敗しても知らせは出さない */
  shortcut(action: MemoShortcut): Promise<void>;
  /** 今のメモの中のキーの表（keydown の判定に使う） */
  shortcuts(): ShortcutMap;
  /** OS のライト・ダークが変わった（F-014） */
  setOsDark(dark: boolean): void;
  /** 終了の Flush を終え、入力を止めたか */
  isFrozen(): boolean;
  dispose(): void;
}

export function createMemoController(deps: MemoControllerDeps): MemoController {
  const { view, backend, platform } = deps;
  const now = deps.now ?? (() => new Date());
  let osDark = deps.osDark;
  let settings: Settings = DEFAULT_SETTINGS;
  let hotkeyFailed = false;
  let saveError: string | null = null;
  let loadFailed = false;
  let loadNotice: string | null = null;
  let frozen = false;
  let autosaver: Autosaver | null = null;
  let disposed = false;
  const unlistens: Unlisten[] = [];
  const requestFrame =
    deps.requestFrame ??
    ((fn: () => void) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn());
      else setTimeout(fn, 0);
    });

  const timerOpts = {
    ...(deps.timers ? { timers: deps.timers } : {}),
    ...(deps.delayMs !== undefined ? { delayMs: deps.delayMs } : {}),
  };

  // 知らせは 1 つだけ出す。保存の失敗をいちばん優先する（メモが失われうるため）。
  const showNotice = () => {
    if (saveError !== null) view.setNotice(`${SAVE_FAILED_PREFIX}: ${saveError}`);
    else if (hotkeyFailed) view.setNotice(HOTKEY_FAILED_NOTICE);
    else if (loadFailed) view.setNotice(LOAD_FAILED_NOTICE);
    else if (loadNotice !== null) view.setNotice(loadNotice);
    else view.setNotice(null);
  };

  const applySettings = (next: Settings) => {
    settings = next;
    const theme = findTheme(next.theme);
    const { scheme } = resolveScheme(next.appearance, osDark, theme);
    view.applyStyle(
      themeVars(theme, scheme, next.opacity, next.fontColor),
      next.fontSize,
      fontStack(next.fontFamily),
    );
  };

  const applyHotkey = (status: HotkeyStatus) => {
    view.setHotkeyLabel(hotkeyLabel(status.hotkey, platform));
    hotkeyFailed = !status.registered;
    showNotice();
  };

  // 届かなかったら false を返す（autosaver は次に同じ中身でも送る）
  const save = (text: string) =>
    backend.saveMemo(text).then(
      () => true,
      (e: unknown) => {
        saveError = String(e);
        showNotice();
        return false;
      },
    );

  // 計測（詳細設計 8.2）。無効なら perf_mark が false を返し、何も待ち受けない
  const startPerf = async () => {
    const on = await backend.perfMark('ready').catch(() => false);
    if (!on || disposed) return;
    const stop = await backend.on('perf-ping', () => {
      requestFrame(() => void backend.perfMark('shown').catch(() => false));
    });
    if (disposed) stop();
    else unlistens.push(stop);
  };

  const onFlushRequest = async (reason: 'hide' | 'quit') => {
    if (!autosaver) {
      // 読み込みの前に終了を求められた: 送るものはない
      if (reason === 'quit') await backend.flushDone();
      return;
    }
    if (reason === 'hide') {
      await autosaver.flush();
      return;
    }
    if (frozen) return;
    await autosaver.flush(true);
    autosaver.freeze();
    frozen = true;
    view.setReadOnly(true);
    await backend.flushDone();
  };

  return {
    async start() {
      view.setReadOnly(true);
      // 待ち受けは順に待たず、まとめて待つ（IPC の往復を 1 回分にする。詳細設計 3.4）
      unlistens.push(
        ...(await Promise.all([
          backend.on('settings-changed', applySettings),
          backend.on('hotkey-status', applyHotkey),
          backend.on('flush-request', (p) => onFlushRequest(p.reason)),
          backend.on('save-error', (p) => {
            saveError = p.message;
            showNotice();
          }),
        ])),
      );
      const [memo, current, hk] = await Promise.all([
        backend.loadMemo().catch(() => null),
        backend.getSettings().catch(() => DEFAULT_SETTINGS),
        backend.hotkeyStatus().catch(() => null),
      ]);
      applySettings(current);
      if (hk) applyHotkey(hk);
      else view.setHotkeyLabel(hotkeyLabel(current.hotkey, platform));
      // 読み込めなかったときは書き換えないよう、入力を受け付けない（上書きで失うのを防ぐ）
      loadFailed = memo === null;
      loadNotice = memo?.notice ?? null;
      showNotice();
      if (loadFailed || frozen) return;
      const text = memo?.text ?? '';
      view.setText(text);
      autosaver = createAutosaver({ save, initial: text, ...timerOpts });
      view.setReadOnly(false);
      void startPerf();
    },
    input(text) {
      if (frozen) return;
      autosaver?.input(text);
    },
    openSettings: () => backend.openSettings(),
    async shortcut(action) {
      // 状態は知らせ（always-on-top-changed・settings-changed）で伝わるので、ここでは待つだけ
      const quiet = (p: Promise<unknown>) => p.then(() => undefined).catch(() => undefined);
      switch (action) {
        case 'alwaysOnTop':
          return quiet(backend.toggleAlwaysOnTop());
        case 'fullscreen':
          return quiet(backend.toggleFullscreen());
        case 'fontLarger':
        case 'fontSmaller':
        case 'fontReset':
        case 'opacityUp':
        case 'opacityDown':
        case 'toggleScheme':
          return quiet(backend.stepSetting(action, osDark));
        case 'insertDate':
        case 'insertTime':
          // 編集できないとき（読み込み前・読み込めなかった・終了の保存のあと）は入れない
          if (autosaver === null || frozen || loadFailed) return;
          view.insertText(action === 'insertDate' ? dateStamp(now()) : timeStamp(now()));
          return;
        case 'openSettings':
          return quiet(backend.openSettings());
        case 'hideMemo':
          return quiet(backend.hideMemo());
      }
    },
    shortcuts: () => settings.shortcuts ?? DEFAULT_SETTINGS.shortcuts,
    setOsDark(dark) {
      osDark = dark;
      applySettings(settings);
    },
    isFrozen: () => frozen,
    dispose() {
      disposed = true;
      autosaver?.dispose();
      for (const u of unlistens.splice(0)) u();
    },
  };
}
