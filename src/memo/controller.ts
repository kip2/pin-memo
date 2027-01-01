// メモ画面の動き（詳細設計 2.3）。DOM には触らず、MemoView と Backend を通して動く。
// モデルベーステスト（tests/memoController.test.ts）の対象。
import { resolveScheme } from '../lib/appearance';
import { type Autosaver, createAutosaver, type TextSource, type Timers } from '../lib/autosave';
import { hotkeyLabel, type Platform } from '../lib/hotkeyLabel';
import type { Backend, HotkeyStatus, Unlisten } from '../lib/ipc';
import { dateStamp, type MemoShortcut, type ShortcutMap, timeStamp } from '../lib/memoShortcuts';
import { DEFAULT_SETTINGS, fontStack, type Settings } from '../lib/settings';
import { countChars, type SaveState } from '../lib/status';
import { findTheme, themeVars } from '../lib/themes';
import {
  conflictNotice,
  type VimConfig,
  type VimNotice,
  vimOwnedActions,
  vimrcNotice,
} from '../lib/vimConfig';

/** 画面の部品（main.ts が DOM で作る。テストでは記録するだけの偽物）。 */
export interface MemoView {
  setText(text: string): void;
  setHotkeyLabel(label: string): void;
  /**
   * 知らせを出す。null なら消す（ステータスバーに出す。Q-027）。
   * replacesSaveState が true なら、知らせが保存の状態と同じことを言うので、保存の状態を隠す
   * （保存の失敗・読み込みの失敗のときだけ。それ以外の知らせは保存の状態と並べる）
   */
  setNotice(message: string | null, replacesSaveState: boolean): void;
  /** 保存の状態（ステータスバー） */
  setSaveState(state: SaveState): void;
  /** 本文の文字数（ステータスバー）。保存の要求を送るときに数える */
  setCharCount(count: number): void;
  /** アプリの版（ステータスバー）。取れなかったら null */
  setVersion(version: string | null): void;
  /** CSS 変数（--bg など）と文字の大きさ・フォントを当てる */
  applyStyle(vars: Record<string, string>, fontSizePx: number, fontFamily: string): void;
  setReadOnly(readOnly: boolean): void;
  /** カーソルの位置に文字を入れる（選んでいれば置き換え。元に戻せる形で。Q-030） */
  insertText(text: string): void;
  /**
   * 「常に最前面」の印（ステータスバーのピン。Q-028・Q-030）。keys は切り替えのキーの表示
   * （キーが無ければ空の文字）
   */
  setAlwaysOnTop(on: boolean, keys: string): void;
  /**
   * Vim モードの状態（Q-036）。null なら切る（今の textarea に戻す）。入れていれば本文を
   * CodeMirror に替え（あとから読み込む）、vimrc の割り当てを流す
   */
  setVimConfig(cfg: VimConfig | null): void;
  /** Vim モードの知らせ（ステータスバー）。conflict はぶつかり（赤）、vimrc は飛ばした行・読めなかった理由 */
  setVimNotices(conflict: VimNotice | null, vimrc: VimNotice | null): void;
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
  /** 歯車（ステータスバーの左下）が押された */
  openSettings(): Promise<void>;
  /** ステータスバーのピンが押された（「常に最前面」を切り替える）。失敗しても知らせは出さない */
  toggleAlwaysOnTop(): Promise<void>;
  /** メモの中だけで効くキーが押された（Q-028・Q-030）。失敗しても知らせは出さない */
  shortcut(action: MemoShortcut): Promise<void>;
  /** 今のメモの中のキーの表（keydown の判定に使う） */
  shortcuts(): ShortcutMap;
  /** Vim モードで、このメモの操作のキーが Vim とぶつかっているか（ぶつかれば Vim に任せる。Q-036） */
  vimOwns(action: MemoShortcut): boolean;
  /** 今すぐ保存する（Vim の :w。Q-036）。保存できていれば true（:wq はできたときだけ隠す） */
  saveNow(): Promise<boolean>;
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
  let loaded = false;
  /** 送ったが、まだ返事のない保存の要求の数 */
  let inflight = 0;
  let saveState: SaveState | null = null;
  /** ピンに最後に渡した状態（変わったときだけ画面に渡す） */
  let pin: { on: boolean; keys: string } | null = null;
  /** 最後に受けた Vim モードの状態（切っていれば null。Q-036） */
  let vim: VimConfig | null = null;
  /** Vim モードの状態を画面に渡したか（本文を読み込む前に届いたら、読み込んでから渡す） */
  let vimShown = false;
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
  // 保存の状態を隠すのは、知らせが保存そのものに関わるとき（保存の失敗・読み込みの失敗）だけ。
  // キーの知らせ・退避の知らせは消えないことがあるので、保存の状態と並べて出す（Q-027）
  const showNotice = () => {
    if (saveError !== null) view.setNotice(`${SAVE_FAILED_PREFIX}: ${saveError}`, true);
    else if (hotkeyFailed) view.setNotice(HOTKEY_FAILED_NOTICE, false);
    else if (loadFailed) view.setNotice(LOAD_FAILED_NOTICE, true);
    else if (loadNotice !== null) view.setNotice(loadNotice, false);
    else view.setNotice(null, false);
  };

  // 保存の状態は、保存の失敗 → 送っていない入力・返事待ち → 保存済み の順に決める。
  // 変わったときだけ画面に渡す（キーを打つたびに DOM を書き換えない。詳細設計 8.1）
  const setState = (next: SaveState) => {
    if (next === saveState) return;
    saveState = next;
    view.setSaveState(next);
  };
  const refreshState = () => {
    if (!loaded) return;
    if (saveError !== null) setState('failed');
    else if (inflight > 0 || autosaver?.hasPending()) setState('saving');
    else setState('saved');
  };

  const showPin = (on: boolean) => {
    const raw = (settings.shortcuts ?? DEFAULT_SETTINGS.shortcuts).alwaysOnTop ?? '';
    const keys = raw.trim() === '' ? '' : hotkeyLabel(raw, platform);
    if (pin !== null && pin.on === on && pin.keys === keys) return;
    pin = { on, keys };
    view.setAlwaysOnTop(on, keys);
  };

  const applySettings = (next: Settings) => {
    settings = next;
    showPin(next.alwaysOnTop);
    const theme = findTheme(next.theme);
    const { scheme } = resolveScheme(next.appearance, osDark, theme);
    view.applyStyle(
      themeVars(theme, scheme, next.opacity, next.fontColor),
      next.fontSize,
      fontStack(next.fontFamily),
    );
  };

  // Vim モードの状態を画面に渡す。本文を読み込む前（読み込めなかったときも）は渡さない
  // （読み込む前に入れ物を替えると、空の本文を替えることになるため）
  const showVim = () => {
    if (!loaded || disposed) return;
    const on = vim?.enabled ? vim : null;
    if (on === null && !vimShown) return;
    vimShown = on !== null;
    view.setVimConfig(on);
    view.setVimNotices(
      on === null ? null : conflictNotice(on.conflicts, platform),
      vimrcNotice(on),
    );
  };
  const applyVim = (cfg: VimConfig | null) => {
    vim = cfg;
    showVim();
  };

  const applyHotkey = (status: HotkeyStatus) => {
    view.setHotkeyLabel(hotkeyLabel(status.hotkey, platform));
    hotkeyFailed = !status.registered;
    showNotice();
  };

  /** 最後に送った保存の結果（:w・:wq が、その保存が届いたかを待つため） */
  let lastSave: Promise<boolean> = Promise.resolve(true);
  // 届かなかったら false を返す（autosaver は次に同じ中身でも送る）
  const save = (text: string) => {
    view.setCharCount(countChars(text));
    inflight++;
    refreshState();
    lastSave = backend.saveMemo(text).then(
      () => {
        inflight--;
        refreshState();
        return true;
      },
      (e: unknown) => {
        inflight--;
        saveError = String(e);
        showNotice();
        refreshState();
        return false;
      },
    );
    return lastSave;
  };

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
      setState('loading');
      // 版は起動を待たせないよう、読み込みとは別に取る
      void backend.appVersion().then(
        (v) => {
          if (!disposed) view.setVersion(v);
        },
        () => {
          if (!disposed) view.setVersion(null);
        },
      );
      // 待ち受けは順に待たず、まとめて待つ（IPC の往復を 1 回分にする。詳細設計 3.4）
      unlistens.push(
        ...(await Promise.all([
          backend.on('settings-changed', applySettings),
          backend.on('hotkey-status', applyHotkey),
          // トレイ・キー・ピンのどれで切り替えても届く（settings-changed より先に届くこともある）
          backend.on('always-on-top-changed', showPin),
          backend.on('flush-request', (p) => onFlushRequest(p.reason)),
          backend.on('save-error', (p) => {
            saveError = p.message;
            showNotice();
            refreshState();
          }),
          backend.on('vim-config-changed', applyVim),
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
      if (loadFailed) setState('readonly');
      if (loadFailed || frozen) return;
      const text = memo?.text ?? '';
      view.setText(text);
      view.setCharCount(countChars(text));
      autosaver = createAutosaver({ save, initial: text, onUnchanged: refreshState, ...timerOpts });
      loaded = true;
      refreshState();
      view.setReadOnly(false);
      void startPerf();
      // Vim モードは入れているときだけ状態を取る（切っていれば今と同じ。vimrc も読まない。Q-036）
      if (vim !== null) showVim();
      else if (settings.vimMode) {
        void backend.vimConfig().then(
          (cfg) => {
            // 取っている間に知らせが届いていれば、そちらが新しい
            if (vim === null) applyVim(cfg);
          },
          () => undefined,
        );
      }
    },
    input(text) {
      if (frozen) return;
      autosaver?.input(text);
      refreshState();
    },
    openSettings: () => backend.openSettings(),
    async toggleAlwaysOnTop() {
      // 状態は知らせ（always-on-top-changed）で伝わるので、ここでは待つだけ
      await backend.toggleAlwaysOnTop().catch(() => undefined);
    },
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
    vimOwns: (action) => vimOwnedActions(vim).has(action),
    async saveNow() {
      if (frozen || autosaver === null) return false;
      // 今の本文を必ず送り（前に失敗した保存のやり直しにもなる）、その保存の結果を返す
      await autosaver.flush(true).catch(() => undefined);
      return lastSave;
    },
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
