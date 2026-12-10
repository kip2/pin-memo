// 画面と接続層のやり取り（詳細設計 3.1）。名前はここにまとめ、ほかのモジュールは Backend を通して呼ぶ。
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Settings } from './settings';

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
  settingsReady: 'settings_ready',
} as const;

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
  /** 設定ウィンドウの最初の描画が終わった（接続層がウィンドウを見せる。Q-029） */
  settingsReady(): Promise<void>;
  /** アプリの版（tauri.conf.json の version。ステータスバーに出す。Q-027） */
  appVersion(): Promise<string>;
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
    settingsReady: () => invoke<void>(COMMANDS.settingsReady),
    appVersion: () => getVersion(),
    on: (event, handler) => listen(event, (e) => handler(e.payload as never)),
  };
}
