// テスト用の偽の Backend。呼ばれた内容を記録し、知らせ（イベント）を手で出せる。
import type { Backend, BackendEvents, HotkeyStatus, UpdateResult } from '../../src/lib/ipc';
import { DEFAULT_SETTINGS, type Settings } from '../../src/lib/settings';

type Handler = (payload: never) => void | Promise<void>;

export interface FakeBackend extends Backend {
  saved: string[];
  flushDoneCount: number;
  openSettingsCount: number;
  perfEnabled: boolean;
  perfMarks: string[];
  updates: Settings[];
  memo: string | Error;
  loadNotice: string | null;
  settings: Settings;
  hotkey: HotkeyStatus;
  updateResult: UpdateResult;
  chooseResult: string | null;
  alwaysOnTop: boolean;
  fullscreen: boolean;
  /** 呼ばれたショートカットの動き（toggleAlwaysOnTop・toggleFullscreen） */
  toggles: string[];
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
