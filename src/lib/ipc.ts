// 画面と接続層のやり取り（詳細設計 3.1）。名前はここにまとめ、ほかのモジュールは Backend を通して呼ぶ。
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Settings } from './settings';
import type { VimConfig } from './vimConfig';

export const COMMANDS = {
  loadMemo: 'load_memo',
  saveMemo: 'save_memo',
  getSettings: 'get_settings',
  updateSettings: 'update_settings',
  chooseSaveDir: 'choose_save_dir',
  openSettings: 'open_settings',
  hotkeyStatus: 'hotkey_status',
  flushDone: 'flush_done',
  perfMark: 'perf_mark',
  getAlwaysOnTop: 'get_always_on_top',
  toggleAlwaysOnTop: 'toggle_always_on_top',
  toggleFullscreen: 'toggle_fullscreen',
  openShortcuts: 'open_shortcuts',
  shortcutsReady: 'shortcuts_ready',
  hideMemo: 'hide_memo',
  stepSetting: 'step_setting',
  setShortcut: 'set_shortcut',
  resetShortcuts: 'reset_shortcuts',
  settingsReady: 'settings_ready',
  vimConfig: 'vim_config',
  reloadVimrc: 'reload_vimrc',
  chooseVimrc: 'choose_vimrc',
  resetVimrcPath: 'reset_vimrc_path',
} as const;

/** キーで一歩変える設定（Q-030） */
export type StepAction =
  | 'fontLarger'
  | 'fontSmaller'
  | 'fontReset'
  | 'opacityUp'
  | 'opacityDown'
  | 'toggleScheme';

/** set_shortcut・reset_shortcuts の結果（Q-030） */
export interface ShortcutResult {
  /** 決まったキー（変えられなかったときは null） */
  keys: string | null;
  /** 変えられなかった理由 */
  error: string | null;
  /** ぶつかった相手の操作の ID */
  conflictWith: string | null;
  hotkeyRegistered: boolean;
}

export interface HotkeyStatus {
  hotkey: string;
  registered: boolean;
}

/** 起動時のメモ。notice は読めなかったメモを退避したときの知らせ。 */
export interface LoadedMemo {
  text: string;
  notice: string | null;
}

export interface UpdateResult {
  hotkeyRegistered: boolean;
  errors: string[];
  /** 接続層が実際に入れた設定（整形・却下のあと）。知らせとの突き合わせに使う（Q-029） */
  settings?: Settings;
}

export interface BackendEvents {
  'settings-changed': Settings;
  'hotkey-status': HotkeyStatus;
  'flush-request': { reason: 'hide' | 'quit' };
  /** message が null なら、失敗のあと書けた（知らせを消す） */
  'save-error': { message: string | null };
  /** 計測が有効なときだけ、ホットキーで出したあとに届く（詳細設計 8.2） */
  'perf-ping': null;
  /** 「常に最前面」が切り替わった（Q-028。メモのキー・トレイのどちらからでも届く） */
  'always-on-top-changed': boolean;
  /** Vim モードの状態が変わった（入れた・切った・vimrc を読み直した・メモのキーが変わった。Q-036） */
  'vim-config-changed': VimConfig;
}

export type Unlisten = () => void;

export interface Backend {
  loadMemo(): Promise<LoadedMemo>;
  saveMemo(text: string): Promise<void>;
  getSettings(): Promise<Settings>;
  /** changed があれば、その項目だけを変える（ほかは接続層の今の値のまま。Q-029） */
  updateSettings(settings: Settings, changed?: readonly string[]): Promise<UpdateResult>;
  chooseSaveDir(): Promise<string | null>;
  openSettings(): Promise<void>;
  hotkeyStatus(): Promise<HotkeyStatus>;
  flushDone(): Promise<void>;
  /** 計測の印。計測が有効なら true */
  perfMark(name: 'ready' | 'shown'): Promise<boolean>;
  /** 「常に最前面」か */
  getAlwaysOnTop(): Promise<boolean>;
  /** 「常に最前面」を切り替え、切り替えたあとの状態を返す */
  toggleAlwaysOnTop(): Promise<boolean>;
  /** 全画面にする・戻す。切り替えたあとの状態を返す */
  toggleFullscreen(): Promise<boolean>;
  /** ショートカットキーのウィンドウを開く（Q-030） */
  openShortcuts(): Promise<void>;
  /** ショートカットキーのウィンドウの最初の描画が終わった（隠して作ったウィンドウを見せる） */
  shortcutsReady(): Promise<void>;
  /** メモを隠す（Esc） */
  hideMemo(): Promise<boolean>;
  /** 文字の大きさ・透明度・表示モードを一歩変える。osDark は OS がダークか */
  stepSetting(action: StepAction, osDark: boolean): Promise<Settings>;
  /** キーを変える。target は操作の ID か toggleVisibility */
  setShortcut(target: string, keys: string): Promise<ShortcutResult>;
  /** 既定のキーに戻す。target が null なら全部 */
  resetShortcuts(target: string | null): Promise<ShortcutResult>;
  /** 設定ウィンドウの最初の描画が終わった（接続層がウィンドウを見せる。Q-029） */
  settingsReady(): Promise<void>;
  /** アプリの版（tauri.conf.json の version。ステータスバーに出す。Q-027） */
  appVersion(): Promise<string>;
  /** Vim モードの状態（Q-036）。切っているときは vimrc を読まない */
  vimConfig(): Promise<VimConfig>;
  /** vimrc を読み直す（vim-config-changed でも届く） */
  reloadVimrc(): Promise<VimConfig>;
  /** ファイルを選んで vimrc の場所を変える。やめたら null */
  chooseVimrc(): Promise<VimConfig | null>;
  /** vimrc の場所を既定（設定フォルダの vimrc）に戻す */
  resetVimrcPath(): Promise<VimConfig>;
  on<E extends keyof BackendEvents>(
    event: E,
    handler: (payload: BackendEvents[E]) => void | Promise<void>,
  ): Promise<Unlisten>;
}

/** Tauri の invoke・listen を使う本物の Backend。 */
export function tauriBackend(): Backend {
  return {
    loadMemo: () => invoke<LoadedMemo>(COMMANDS.loadMemo),
    saveMemo: (text) => invoke<void>(COMMANDS.saveMemo, { text }),
    getSettings: () => invoke<Settings>(COMMANDS.getSettings),
    updateSettings: (settings, changed) =>
      invoke<UpdateResult>(
        COMMANDS.updateSettings,
        changed === undefined ? { settings } : { settings, changed: [...changed] },
      ),
    chooseSaveDir: () => invoke<string | null>(COMMANDS.chooseSaveDir),
    openSettings: () => invoke<void>(COMMANDS.openSettings),
    hotkeyStatus: () => invoke<HotkeyStatus>(COMMANDS.hotkeyStatus),
    flushDone: () => invoke<void>(COMMANDS.flushDone),
    perfMark: (name) => invoke<boolean>(COMMANDS.perfMark, { name }),
    getAlwaysOnTop: () => invoke<boolean>(COMMANDS.getAlwaysOnTop),
    toggleAlwaysOnTop: () => invoke<boolean>(COMMANDS.toggleAlwaysOnTop),
    toggleFullscreen: () => invoke<boolean>(COMMANDS.toggleFullscreen),
    openShortcuts: () => invoke<void>(COMMANDS.openShortcuts),
    shortcutsReady: () => invoke<void>(COMMANDS.shortcutsReady),
    hideMemo: () => invoke<boolean>(COMMANDS.hideMemo),
    stepSetting: (action, osDark) => invoke<Settings>(COMMANDS.stepSetting, { action, osDark }),
    setShortcut: (target, keys) => invoke<ShortcutResult>(COMMANDS.setShortcut, { target, keys }),
    resetShortcuts: (target) => invoke<ShortcutResult>(COMMANDS.resetShortcuts, { target }),
    settingsReady: () => invoke<void>(COMMANDS.settingsReady),
    appVersion: () => getVersion(),
    vimConfig: () => invoke<VimConfig>(COMMANDS.vimConfig),
    reloadVimrc: () => invoke<VimConfig>(COMMANDS.reloadVimrc),
    chooseVimrc: () => invoke<VimConfig | null>(COMMANDS.chooseVimrc),
    resetVimrcPath: () => invoke<VimConfig>(COMMANDS.resetVimrcPath),
    on: (event, handler) => listen(event, (e) => handler(e.payload as never)),
  };
}
