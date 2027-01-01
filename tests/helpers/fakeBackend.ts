// テスト用の偽の Backend。呼ばれた内容を記録し、知らせ（イベント）を手で出せる。
import type {
  Backend,
  BackendEvents,
  HotkeyStatus,
  ShortcutResult,
  StepAction,
  UpdateResult,
} from '../../src/lib/ipc';
import { DEFAULT_SETTINGS, type Settings } from '../../src/lib/settings';
import type { VimConfig } from '../../src/lib/vimConfig';

/** Vim モードを切っているときの状態（Q-036） */
export const VIM_OFF: VimConfig = {
  enabled: false,
  path: '/config/vimrc',
  defaultPath: true,
  result: null,
  error: null,
  conflicts: [],
};

type Handler = (payload: never) => void | Promise<void>;

export interface FakeBackend extends Backend {
  saved: string[];
  flushDoneCount: number;
  openSettingsCount: number;
  perfEnabled: boolean;
  perfMarks: string[];
  settingsReadyCount: number;
  version: string | Error;
  updates: Settings[];
  memo: string | Error;
  loadNotice: string | null;
  settings: Settings;
  hotkey: HotkeyStatus;
  updateResult: UpdateResult;
  chooseResult: string | null;
  alwaysOnTop: boolean;
  fullscreen: boolean;
  /** 呼ばれたショートカットの動き（toggleAlwaysOnTop・toggleFullscreen・hideMemo・openShortcuts） */
  toggles: string[];
  /** stepSetting の呼び出し（[操作, OS がダークか]） */
  steps: [StepAction, boolean][];
  /** setShortcut・resetShortcuts の呼び出し */
  shortcutCalls: [string, string | null][];
  shortcutResult: ShortcutResult;
  /** vimConfig などが返す Vim モードの状態 */
  vim: VimConfig | Error;
  /** vimConfig・reloadVimrc・chooseVimrc・resetVimrcPath の呼び出し */
  vimCalls: string[];
  emit<E extends keyof BackendEvents>(event: E, payload: BackendEvents[E]): Promise<void>;
  listenerCount(): number;
}

export function fakeBackend(): FakeBackend {
  const handlers = new Map<string, Set<Handler>>();
  const b: FakeBackend = {
    saved: [],
    flushDoneCount: 0,
    openSettingsCount: 0,
    perfEnabled: false,
    perfMarks: [],
    settingsReadyCount: 0,
    version: '0.1.0',
    updates: [],
    memo: '',
    loadNotice: null,
    settings: DEFAULT_SETTINGS,
    hotkey: { hotkey: DEFAULT_SETTINGS.hotkey, registered: true },
    updateResult: { hotkeyRegistered: true, errors: [] },
    chooseResult: null,
    alwaysOnTop: true,
    fullscreen: false,
    toggles: [],
    steps: [],
    shortcutCalls: [],
    shortcutResult: { keys: 'Ctrl+Alt+P', error: null, conflictWith: null, hotkeyRegistered: true },
    vim: VIM_OFF,
    vimCalls: [],
    async loadMemo() {
      if (b.memo instanceof Error) throw b.memo;
      return { text: b.memo, notice: b.loadNotice };
    },
    async saveMemo(text) {
      b.saved.push(text);
    },
    async getSettings() {
      return b.settings;
    },
    async updateSettings(s) {
      b.updates.push(s);
      return b.updateResult;
    },
    async chooseSaveDir() {
      return b.chooseResult;
    },
    async openSettings() {
      b.openSettingsCount++;
    },
    async hotkeyStatus() {
      return b.hotkey;
    },
    async flushDone() {
      b.flushDoneCount++;
    },
    async perfMark(name) {
      b.perfMarks.push(name);
      return b.perfEnabled;
    },
    async getAlwaysOnTop() {
      return b.alwaysOnTop;
    },
    async toggleAlwaysOnTop() {
      b.toggles.push('alwaysOnTop');
      b.alwaysOnTop = !b.alwaysOnTop;
      return b.alwaysOnTop;
    },
    async toggleFullscreen() {
      b.toggles.push('fullscreen');
      b.fullscreen = !b.fullscreen;
      return b.fullscreen;
    },
    async openShortcuts() {
      b.toggles.push('openShortcuts');
    },
    async shortcutsReady() {
      b.toggles.push('shortcutsReady');
    },
    async hideMemo() {
      b.toggles.push('hideMemo');
      return true;
    },
    async stepSetting(action, osDark) {
      b.steps.push([action, osDark]);
      return b.settings;
    },
    async setShortcut(target, keys) {
      b.shortcutCalls.push([target, keys]);
      return b.shortcutResult;
    },
    async resetShortcuts(target) {
      b.shortcutCalls.push(['reset', target]);
      return b.shortcutResult;
    },
    async settingsReady() {
      b.settingsReadyCount++;
    },
    async appVersion() {
      if (b.version instanceof Error) throw b.version;
      return b.version;
    },
    async vimConfig() {
      b.vimCalls.push('vimConfig');
      if (b.vim instanceof Error) throw b.vim;
      return b.vim;
    },
    async reloadVimrc() {
      b.vimCalls.push('reloadVimrc');
      if (b.vim instanceof Error) throw b.vim;
      return b.vim;
    },
    async chooseVimrc() {
      b.vimCalls.push('chooseVimrc');
      if (b.vim instanceof Error) throw b.vim;
      return b.vim;
    },
    async resetVimrcPath() {
      b.vimCalls.push('resetVimrcPath');
      if (b.vim instanceof Error) throw b.vim;
      return b.vim;
    },
    async on(event, handler) {
      const set = handlers.get(event) ?? new Set<Handler>();
      handlers.set(event, set);
      set.add(handler as Handler);
      return () => set.delete(handler as Handler);
    },
    async emit(event, payload) {
      for (const h of handlers.get(event) ?? []) await h(payload as never);
    },
    listenerCount: () => [...handlers.values()].reduce((n, s) => n + s.size, 0),
  };
  return b;
}
