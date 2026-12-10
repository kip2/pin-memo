// 画面と接続層のやり取り（詳細設計 3.1）。名前はここにまとめ、ほかのモジュールは Backend を通して呼ぶ。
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
  getAlwaysOnTop: 'get_always_on_top',
  toggleAlwaysOnTop: 'toggle_always_on_top',
  toggleFullscreen: 'toggle_fullscreen',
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
}

export type Unlisten = () => void;

export interface Backend {
  loadMemo(): Promise<LoadedMemo>;
  saveMemo(text: string): Promise<void>;
  getSettings(): Promise<Settings>;
  updateSettings(settings: Settings): Promise<UpdateResult>;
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
    updateSettings: (settings) => invoke<UpdateResult>(COMMANDS.updateSettings, { settings }),
    chooseSaveDir: () => invoke<string | null>(COMMANDS.chooseSaveDir),
    openSettings: () => invoke<void>(COMMANDS.openSettings),
    hotkeyStatus: () => invoke<HotkeyStatus>(COMMANDS.hotkeyStatus),
    flushDone: () => invoke<void>(COMMANDS.flushDone),
    perfMark: (name) => invoke<boolean>(COMMANDS.perfMark, { name }),
    getAlwaysOnTop: () => invoke<boolean>(COMMANDS.getAlwaysOnTop),
    toggleAlwaysOnTop: () => invoke<boolean>(COMMANDS.toggleAlwaysOnTop),
    toggleFullscreen: () => invoke<boolean>(COMMANDS.toggleFullscreen),
    on: (event, handler) => listen(event, (e) => handler(e.payload as never)),
  };
}
