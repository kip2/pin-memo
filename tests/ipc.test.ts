import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, describe, expect, it } from 'vitest';
import { COMMANDS, tauriBackend } from '../src/lib/ipc';
import { DEFAULT_SETTINGS } from '../src/lib/settings';

afterEach(() => clearMocks());

describe('ipc（詳細設計 3.1）', () => {
  it('コマンドの名前と引数', async () => {
    const calls: [string, unknown][] = [];
    mockIPC((cmd, args) => {
      calls.push([cmd, args]);
      switch (cmd) {
        case COMMANDS.loadMemo:
          return { text: 'memo', notice: null };
        case COMMANDS.getSettings:
          return DEFAULT_SETTINGS;
        case COMMANDS.updateSettings:
          return { hotkeyRegistered: true, errors: [] };
        case COMMANDS.chooseSaveDir:
          return '/x';
        case COMMANDS.hotkeyStatus:
          return { hotkey: 'Super+Shift+E', registered: true };
        case COMMANDS.perfMark:
          return false;
        default:
          return null;
      }
    });
    const b = tauriBackend();
    expect(await b.loadMemo()).toEqual({ text: 'memo', notice: null });
    await b.saveMemo('あ');
    expect(await b.getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await b.updateSettings(DEFAULT_SETTINGS)).toEqual({
      hotkeyRegistered: true,
      errors: [],
    });
    expect(await b.chooseSaveDir()).toBe('/x');
    await b.openSettings();
    expect(await b.hotkeyStatus()).toEqual({ hotkey: 'Super+Shift+E', registered: true });
    await b.flushDone();
    expect(await b.perfMark('ready')).toBe(false);
    await b.settingsReady();
    expect(calls.map((c) => c[0])).toEqual([
      'load_memo',
      'save_memo',
      'get_settings',
      'update_settings',
      'choose_save_dir',
      'open_settings',
      'hotkey_status',
      'flush_done',
      'perf_mark',
      'settings_ready',
    ]);
    expect(calls[8]?.[1]).toEqual({ name: 'ready' });
    expect(calls[1]?.[1]).toEqual({ text: 'あ' });
    expect(calls[3]?.[1]).toEqual({ settings: DEFAULT_SETTINGS });
    await b.updateSettings(DEFAULT_SETTINGS, ['fontSize']);
    expect(calls.at(-1)).toEqual([
      'update_settings',
      { settings: DEFAULT_SETTINGS, changed: ['fontSize'] },
    ]);
  });

  it('アプリの版は Tauri の app の version から取る（Q-027）', async () => {
    const calls: string[] = [];
    mockIPC((cmd) => {
      calls.push(cmd);
      return cmd === 'plugin:app|version' ? '1.2.3' : null;
    });
    expect(await tauriBackend().appVersion()).toBe('1.2.3');
    expect(calls).toEqual(['plugin:app|version']);
  });

  it('知らせを受け取り、解除できる', async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const b = tauriBackend();
    const got: unknown[] = [];
    const off = await b.on('flush-request', (p) => void got.push(p));
    await emit('flush-request', { reason: 'quit' });
    off();
    await emit('flush-request', { reason: 'hide' });
    expect(got).toEqual([{ reason: 'quit' }]);
  });
});
