// @tauri-apps/api/core の偽物（プレビュー用。Q-026）。見本の設定とメモを返す。設定の保存は、
// 本物の接続層と同じく settings-changed を送り返す（ファイルには書かない）。
import { COMMANDS, type ShortcutResult } from '../../src/lib/ipc';
import { MEMO_SHORTCUTS, memoShortcutLabel, VISIBILITY_ID } from '../../src/lib/memoShortcuts';
import type { Settings } from '../../src/lib/settings';
import { emitFake } from './fakeEvent';
import { scene } from './scene';

/** set_shortcut の見本: ぶつかるキーだけを弾き（core と同じ文）、ほかは受け付ける */
function setShortcut(target: string, keys: string): ShortcutResult {
  const s = scene.settings;
  const users: [string, string][] = [
    [VISIBILITY_ID, s.hotkey],
    ...MEMO_SHORTCUTS.map((d): [string, string] => [d.action, s.shortcuts[d.action]]),
  ];
  const other = users.find(([id, k]) => id !== target && k === keys);
  if (other) {
    return {
      keys: null,
      error: `${keys} は「${memoShortcutLabel(other[0])}」で使っています。先にそちらを変えてください`,
      conflictWith: other[0],
      hotkeyRegistered: true,
    };
  }
  if (target === VISIBILITY_ID) s.hotkey = keys;
  else s.shortcuts = { ...s.shortcuts, [target]: keys };
  setTimeout(() => emitFake('settings-changed', s), 0);
  return { keys, error: null, conflictWith: null, hotkeyRegistered: true };
}

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const answer = (v: unknown) => Promise.resolve(v as T);
  switch (cmd) {
    case COMMANDS.loadMemo:
      if (scene.notice === 'load') return Promise.reject(new Error('読み込めません（見本）'));
      return answer({ text: scene.text, notice: null });
    case COMMANDS.getSettings:
      return answer(scene.settings);
    case COMMANDS.hotkeyStatus:
      return answer({ hotkey: scene.settings.hotkey, registered: scene.notice !== 'hotkey' });
    case COMMANDS.updateSettings: {
      const requested = args?.settings as Settings;
      const changed = args?.changed as (keyof Settings)[] | undefined;
      // 本物と同じく、changed があればその項目だけを変える
      scene.settings =
        changed === undefined
          ? requested
          : { ...scene.settings, ...Object.fromEntries(changed.map((k) => [k, requested[k]])) };
      const stored = scene.settings;
      setTimeout(() => emitFake('settings-changed', stored), 0);
      return answer({ hotkeyRegistered: true, errors: [], settings: stored });
    }
    case COMMANDS.perfMark:
      return answer(false);
    case COMMANDS.saveMemo:
      // 保存中の場面では返事を返さない（「保存中…」のまま撮る。Q-027）
      if (scene.save === 'hang') return new Promise<T>(() => {});
      return answer(undefined);
    case COMMANDS.chooseSaveDir:
      return answer(null);
    case COMMANDS.getAlwaysOnTop:
    case COMMANDS.toggleAlwaysOnTop:
      return answer(scene.settings.alwaysOnTop);
    case COMMANDS.toggleFullscreen:
      return answer(false);
    case COMMANDS.setShortcut: {
      const a = args as { target: string; keys: string };
      return answer(setShortcut(a.target, a.keys));
    }
    case COMMANDS.resetShortcuts:
      return answer({ keys: '', error: null, conflictWith: null, hotkeyRegistered: true });
    case COMMANDS.stepSetting:
      return answer(scene.settings);
    default:
      // open_settings・flush_done・settings_ready は何もしない
      return answer(undefined);
  }
}
