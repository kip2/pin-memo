import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveScheme } from '../src/lib/appearance';
import { AUTOSAVE_DELAY_MS } from '../src/lib/autosave';
import { hotkeyLabel } from '../src/lib/hotkeyLabel';
import { DEFAULT_SETTINGS, type Settings } from '../src/lib/settings';
import { countChars, type SaveState } from '../src/lib/status';
import { findTheme, THEMES, themeVars } from '../src/lib/themes';
import type { VimConfig, VimNotice } from '../src/lib/vimConfig';
import {
  createMemoController,
  HOTKEY_FAILED_NOTICE,
  LOAD_FAILED_NOTICE,
  type MemoController,
  type MemoView,
  SAVE_FAILED_PREFIX,
} from '../src/memo/controller';
import { type FakeBackend, fakeBackend } from './helpers/fakeBackend';
import { type FakeTimers, fakeTimers } from './helpers/fakeTimers';

interface RecordedView extends MemoView {
  text: string | null;
  label: string;
  notice: string | null;
  /** 知らせが保存の状態を隠すか */
  stateHidden: boolean;
  vars: Record<string, string>;
  fontSize: number;
  fontFamily: string;
  readOnly: boolean;
  /** insertText で入れた文字 */
  inserted: string[];
  saveState: SaveState | null;
  charCount: number | null;
  version: string | null;
  /** setVimConfig に渡した状態（渡した順。Q-036） */
  vims: (VimConfig | null)[];
  /** setVimNotices に最後に渡した知らせ */
  vimNotices: [VimNotice | null, VimNotice | null] | null;
}

function recordedView(): RecordedView {
  const v: RecordedView = {
    text: null,
    label: '',
    notice: null,
    stateHidden: false,
    vars: {},
    fontSize: 0,
    fontFamily: '',
    readOnly: false,
    inserted: [],
    insertText: (t) => {
      v.inserted.push(t);
    },
    setAlwaysOnTop: () => {},
    vims: [],
    vimNotices: null,
    setVimConfig: (cfg) => void v.vims.push(cfg),
    setVimNotices: (a, b) => {
      v.vimNotices = [a, b];
    },
    saveState: null,
    charCount: null,
    version: null,
    setText: (t) => {
      v.text = t;
    },
    setHotkeyLabel: (l) => {
      v.label = l;
    },
    setNotice: (n, hide) => {
      v.notice = n;
      v.stateHidden = hide;
    },
    applyStyle: (vars, size, family) => {
      v.vars = vars;
      v.fontSize = size;
      v.fontFamily = family;
    },
    setReadOnly: (r) => {
      v.readOnly = r;
    },
    setSaveState: (s) => {
      v.saveState = s;
    },
    setCharCount: (n) => {
      v.charCount = n;
    },
    setVersion: (ver) => {
      v.version = ver;
    },
  };
  return v;
}

interface Real {
  c: MemoController;
  view: RecordedView;
  backend: FakeBackend;
  timers: FakeTimers;
}

async function started(memo: string | Error = '前のメモ', osDark = false): Promise<Real> {
  const view = recordedView();
  const backend = fakeBackend();
  backend.memo = memo;
  const timers = fakeTimers();
  const c = createMemoController({ view, backend, platform: 'windows', osDark, timers });
  await c.start();
  return { c, view, backend, timers };
}

const flushMicrotasks = () => new Promise((r) => setTimeout(r, 0));

describe('メモ画面の動き（例）', () => {
  it('起動: 本文・キーの表示・配色を出し、入力を受け付ける', async () => {
    const { view } = await started('こんにちは');
    expect(view.text).toBe('こんにちは');
    expect(view.label).toBe('Win+Shift+E');
    expect(view.notice).toBeNull();
    expect(view.readOnly).toBe(false);
    expect(view.vars['--bg']).toBe('rgba(255, 255, 255, 1)');
    expect(view.fontSize).toBe(14);
  });

  it('読み込めなかったら、上書きしないよう入力を止めて知らせる', async () => {
    const { view, c, backend, timers } = await started(new Error('読めない'));
    expect(view.readOnly).toBe(true);
    expect(view.notice).toBe(LOAD_FAILED_NOTICE);
    c.input('x');
    timers.advance(AUTOSAVE_DELAY_MS);
    expect(backend.saved).toEqual([]);
    // 終了を求められても待たせない
    await backend.emit('flush-request', { reason: 'quit' });
    expect(backend.flushDoneCount).toBe(1);
  });

  it('読めなかったメモを退避したときは、知らせを出して空で始める', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    backend.loadNotice = '退避しました';
    const c = createMemoController({
      view,
      backend,
      platform: 'windows',
      osDark: false,
      timers: fakeTimers(),
    });
    await c.start();
    expect(view.notice).toBe('退避しました');
    expect(view.text).toBe('');
    expect(view.readOnly).toBe(false);
  });

  it('OS がダークになったら、両方を持つテーマはダークに切り替わる（F-014）', async () => {
    const { view, c } = await started();
    c.setOsDark(true);
    expect(view.vars['--bg']).toBe('rgba(0, 0, 0, 1)');
  });

  it('文字の色を選ぶと、本文の文字だけがその色になり、OS のダークに切り替えても変わらない（F-016）', async () => {
    const { view, c, backend } = await started();
    await backend.emit('settings-changed', { ...DEFAULT_SETTINGS, fontColor: '#1e3a8a' });
    expect(view.vars['--fg']).toBe('#1e3a8a');
    expect(view.vars['--bar-fg']).toBe('#000000');
    c.setOsDark(true);
    expect(view.vars['--bg']).toBe('rgba(0, 0, 0, 1)');
    expect(view.vars['--fg']).toBe('#1e3a8a');
    await backend.emit('settings-changed', { ...DEFAULT_SETTINGS, fontColor: 'theme' });
    expect(view.vars['--fg']).toBe('#ffffff');
  });

  it('歯車で設定を開く', async () => {
    const { c, backend } = await started();
    await c.openSettings();
    expect(backend.openSettingsCount).toBe(1);
  });

  it('メモの中のキーで、常に最前面・全画面を切り替える（Q-028）', async () => {
    const { c, backend, view } = await started();
    await c.shortcut('alwaysOnTop');
    await c.shortcut('fullscreen');
    await c.shortcut('alwaysOnTop');
    expect(backend.toggles).toEqual(['alwaysOnTop', 'fullscreen', 'alwaysOnTop']);
    expect(backend.alwaysOnTop).toBe(true);
    expect(backend.fullscreen).toBe(true);
    // 切り替えに失敗しても落ちず、知らせも出さない
    backend.toggleFullscreen = () => Promise.reject(new Error('no'));
    await expect(c.shortcut('fullscreen')).resolves.toBeUndefined();
    expect(view.notice).toBeNull();
  });

  it('メモの中のキーで、設定の一歩・設定を開く・隠すを呼ぶ（Q-030）', async () => {
    const { c, backend, view } = await started('x', true);
    for (const a of [
      'fontLarger',
      'fontSmaller',
      'fontReset',
      'opacityUp',
      'opacityDown',
      'toggleScheme',
    ] as const) {
      await c.shortcut(a);
    }
    expect(backend.steps.map((s) => s[0])).toEqual([
      'fontLarger',
      'fontSmaller',
      'fontReset',
      'opacityUp',
      'opacityDown',
      'toggleScheme',
    ]);
    // OS がダークかを渡す（「システム」のときのライト・ダークの切り替えに使う）
    expect(backend.steps.every((s) => s[1])).toBe(true);
    c.setOsDark(false);
    await c.shortcut('toggleScheme');
    expect(backend.steps.at(-1)).toEqual(['toggleScheme', false]);
    await c.shortcut('openSettings');
    expect(backend.openSettingsCount).toBe(1);
    await c.shortcut('hideMemo');
    expect(backend.toggles).toEqual(['hideMemo']);
    // 失敗しても落ちず、知らせも出さない
    backend.stepSetting = () => Promise.reject(new Error('no'));
    await expect(c.shortcut('fontLarger')).resolves.toBeUndefined();
    expect(view.notice).toBeNull();
  });

  it('日付・時刻のキーで、決まった形の文字を入れる（Q-030）', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    const c = createMemoController({
      view,
      backend,
      platform: 'windows',
      osDark: false,
      timers: fakeTimers(),
      now: () => new Date(2026, 11, 1, 9, 5),
    });
    // 読み込みの前は入れない
    await c.shortcut('insertDate');
    expect(view.inserted).toEqual([]);
    await c.start();
    await c.shortcut('insertDate');
    await c.shortcut('insertTime');
    expect(view.inserted).toEqual(['2026-12-01', '09:05']);
  });

  it('読み込めなかったメモには日付を入れない', async () => {
    const { c, view } = await started(new Error('壊れている'));
    await c.shortcut('insertDate');
    expect(view.inserted).toEqual([]);
  });

  it('キーの表は設定のものを使い、変われば追いかける', async () => {
    const { c, backend } = await started();
    expect(c.shortcuts()).toEqual(DEFAULT_SETTINGS.shortcuts);
    const next = { ...DEFAULT_SETTINGS.shortcuts, fontLarger: 'Ctrl+Alt+=' };
    await backend.emit('settings-changed', { ...DEFAULT_SETTINGS, shortcuts: next });
    expect(c.shortcuts().fontLarger).toBe('Ctrl+Alt+=');
  });

  it('保存の要求が失敗したら知らせる', async () => {
    const { c, backend, view, timers } = await started();
    backend.saveMemo = () => Promise.reject(new Error('busy'));
    c.input('x');
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(view.notice).toBe(`${SAVE_FAILED_PREFIX}: Error: busy`);
  });

  it('読み込みの前に隠す・終了を求められても落ちない', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    let release: () => void = () => {};
    backend.loadMemo = () =>
      new Promise((r) => {
        release = () => r({ text: 'あと', notice: null });
      });
    const c = createMemoController({
      view,
      backend,
      platform: 'windows',
      osDark: false,
      timers: fakeTimers(),
    });
    const starting = c.start();
    await flushMicrotasks();
    await backend.emit('flush-request', { reason: 'hide' });
    expect(backend.saved).toEqual([]);
    expect(backend.flushDoneCount).toBe(0);
    await backend.emit('flush-request', { reason: 'quit' });
    expect(backend.flushDoneCount).toBe(1);
    release();
    await starting;
  });

  it('起動直後は知らせがなく、キーの状態が取れなければ設定のキーを出す', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    backend.hotkeyStatus = () => Promise.reject(new Error('x'));
    backend.settings = { ...DEFAULT_SETTINGS, hotkey: 'Ctrl+Alt+M' };
    const c = createMemoController({
      view,
      backend,
      platform: 'windows',
      osDark: false,
      timers: fakeTimers(),
    });
    await c.start();
    expect(view.label).toBe('Ctrl+Alt+M');
    expect(view.notice).toBeNull();
  });

  it('本文を関数で渡しても保存される', async () => {
    const { c, backend, timers } = await started('');
    let body = 'a';
    c.input(() => body);
    body = 'ab';
    c.input(() => body);
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(backend.saved).toEqual(['ab']);
  });

  it('計測が無効なら、ready を送るだけで何も待ち受けない', async () => {
    const { backend } = await started();
    await flushMicrotasks();
    expect(backend.perfMarks).toEqual(['ready']);
    expect(backend.listenerCount()).toBe(6);
  });

  it('計測が有効なら、perf-ping の次の描画で shown を返す', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    backend.perfEnabled = true;
    const frames: (() => void)[] = [];
    const c = createMemoController({
      view,
      backend,
      platform: 'windows',
      osDark: false,
      timers: fakeTimers(),
      requestFrame: (fn) => void frames.push(fn),
    });
    await c.start();
    await flushMicrotasks();
    expect(backend.listenerCount()).toBe(7);
    await backend.emit('perf-ping', null);
    expect(backend.perfMarks).toEqual(['ready']);
    frames.shift()?.();
    expect(backend.perfMarks).toEqual(['ready', 'shown']);
    c.dispose();
    expect(backend.listenerCount()).toBe(0);
  });

  it('dispose で知らせの待ち受けをやめる', async () => {
    const { c, backend } = await started();
    expect(backend.listenerCount()).toBe(6);
    c.dispose();
    expect(backend.listenerCount()).toBe(0);
  });
});

// ---- モデルベーステスト（fast-check の commands） ----

interface Model {
  lastTyped: string;
  /** 前に送った中身（同じなら送らない。TLA+ の sent） */
  lastSent: string;
  dirty: boolean;
  savedCount: number;
  hotkey: string;
  registered: boolean;
  saveError: string | null;
  settings: Settings;
  osDark: boolean;
  frozen: boolean;
  flushDone: number;
}

function expectedNotice(m: Model): string | null {
  if (m.saveError !== null) return `${SAVE_FAILED_PREFIX}: ${m.saveError}`;
  if (!m.registered) return HOTKEY_FAILED_NOTICE;
  return null;
}

// ステータスバー（Q-027）: 失敗 → 送っていない入力 → 保存済み の順
function expectedSaveState(m: Model): SaveState {
  if (m.saveError !== null) return 'failed';
  if (m.dirty) return 'saving';
  return 'saved';
}

function checkCommon(m: Model, r: Real) {
  expect(r.view.notice).toBe(expectedNotice(m));
  expect(r.view.saveState).toBe(expectedSaveState(m));
  // 保存の状態を隠すのは保存の失敗のときだけ。キーの知らせのときは並べて出す（Q-027）
  expect(r.view.stateHidden).toBe(m.saveError !== null);
  // 文字数は送った（または送らずに済んだ）中身のもの
  expect(r.view.charCount).toBe(countChars(m.lastSent));
  expect(r.view.label).toBe(hotkeyLabel(m.hotkey, 'windows'));
  expect(r.view.readOnly).toBe(m.frozen);
  expect(r.backend.saved.length).toBe(m.savedCount);
  if (m.savedCount > 0 && !m.dirty) expect(r.backend.saved.at(-1)).toBe(m.lastTyped);
  expect(r.backend.flushDoneCount).toBe(m.flushDone);
  expect(r.c.isFrozen()).toBe(m.frozen);
  const theme = findTheme(m.settings.theme);
  const { scheme } = resolveScheme(m.settings.appearance, m.osDark, theme);
  expect(r.view.vars).toEqual(themeVars(theme, scheme, m.settings.opacity, m.settings.fontColor));
  // 文字の色（F-016）: テーマに合わせる以外は、表示モード・OS・テーマにかかわらずその色
  if (m.settings.fontColor !== 'theme') expect(r.view.vars['--fg']).toBe(m.settings.fontColor);
  expect(r.view.fontSize).toBe(m.settings.fontSize);
}

type Cmd = fc.AsyncCommand<Model, Real>;

class TypeCmd implements Cmd {
  constructor(readonly text: string) {}
  check = () => true;
  async run(m: Model, r: Real) {
    r.c.input(this.text);
    if (!m.frozen) {
      m.lastTyped = this.text;
      m.dirty = true;
    }
    checkCommon(m, r);
  }
  toString = () => `Type(${JSON.stringify(this.text)})`;
}

class TickCmd implements Cmd {
  constructor(readonly ms: number) {}
  check = () => true;
  async run(m: Model, r: Real) {
    r.timers.advance(this.ms);
    await flushMicrotasks();
    if (m.dirty && this.ms >= AUTOSAVE_DELAY_MS) {
      m.dirty = false;
      if (m.lastTyped !== m.lastSent) {
        m.savedCount++;
        m.lastSent = m.lastTyped;
      }
    }
    checkCommon(m, r);
  }
  toString = () => `Tick(${this.ms})`;
}

class HideCmd implements Cmd {
  check = () => true;
  async run(m: Model, r: Real) {
    await r.backend.emit('flush-request', { reason: 'hide' });
    if (m.dirty) {
      m.dirty = false;
      if (m.lastTyped !== m.lastSent) {
        m.savedCount++;
        m.lastSent = m.lastTyped;
      }
    }
    checkCommon(m, r);
  }
  toString = () => 'Hide';
}

class QuitCmd implements Cmd {
  check = () => true;
  async run(m: Model, r: Real) {
    await r.backend.emit('flush-request', { reason: 'quit' });
    if (!m.frozen) {
      m.savedCount++;
      m.lastSent = m.lastTyped;
      m.dirty = false;
      m.frozen = true;
      m.flushDone++;
      // 終了の Flush のあと、ディスクへ送った最後の中身は最後に入力した中身（QuitSavesLatest）
      expect(r.backend.saved.at(-1)).toBe(m.lastTyped);
    }
    checkCommon(m, r);
  }
  toString = () => 'Quit';
}

class HotkeyCmd implements Cmd {
  constructor(
    readonly hotkey: string,
    readonly registered: boolean,
  ) {}
  check = () => true;
  async run(m: Model, r: Real) {
    await r.backend.emit('hotkey-status', { hotkey: this.hotkey, registered: this.registered });
    m.hotkey = this.hotkey;
    m.registered = this.registered;
    checkCommon(m, r);
  }
  toString = () => `Hotkey(${this.hotkey}, ${this.registered})`;
}

class SaveErrorCmd implements Cmd {
  constructor(readonly message: string | null) {}
  check = () => true;
  async run(m: Model, r: Real) {
    await r.backend.emit('save-error', { message: this.message });
    m.saveError = this.message;
    checkCommon(m, r);
  }
  toString = () => `SaveError(${this.message})`;
}

class SettingsCmd implements Cmd {
  constructor(readonly settings: Settings) {}
  check = () => true;
  async run(m: Model, r: Real) {
    await r.backend.emit('settings-changed', this.settings);
    m.settings = this.settings;
    checkCommon(m, r);
  }
  toString = () =>
    `Settings(${this.settings.theme}, ${this.settings.appearance}, ${this.settings.opacity})`;
}

class OsDarkCmd implements Cmd {
  constructor(readonly dark: boolean) {}
  check = () => true;
  async run(m: Model, r: Real) {
    r.c.setOsDark(this.dark);
    m.osDark = this.dark;
    checkCommon(m, r);
  }
  toString = () => `OsDark(${this.dark})`;
}

const settingsArb = fc
  .record({
    theme: fc.constantFrom(...THEMES.map((t) => t.id)),
    appearance: fc.constantFrom('system' as const, 'light' as const, 'dark' as const),
    opacity: fc.integer({ min: 30, max: 100 }),
    fontSize: fc.integer({ min: 10, max: 32 }),
    fontColor: fc.constantFrom('theme', '#ffffff', '#1e3a8a', '#abcdef'),
  })
  .map((p) => ({ ...DEFAULT_SETTINGS, ...p }));

const commands = [
  // 短い文字列から選ぶので、前に送った中身に戻す入力（TLA+ の Revert）もよく起きる
  fc.constantFrom('', 'a', 'ab', '起動時').map((t) => new TypeCmd(t)),
  fc.string({ maxLength: 4 }).map((t) => new TypeCmd(t)),
  fc.constantFrom(100, AUTOSAVE_DELAY_MS, 2000).map((ms) => new TickCmd(ms)),
  fc.constant(new HideCmd()),
  fc.constant(new QuitCmd()),
  fc
    .tuple(fc.constantFrom('Super+Shift+E', 'Ctrl+Alt+M', 'Super+Shift+W'), fc.boolean())
    .map(([h, ok]) => new HotkeyCmd(h, ok)),
  fc.option(fc.constantFrom('disk full', 'denied'), { nil: null }).map((m) => new SaveErrorCmd(m)),
  settingsArb.map((s) => new SettingsCmd(s)),
  fc.boolean().map((d) => new OsDarkCmd(d)),
];

describe('メモ画面の動き（モデルベース）', () => {
  it('どんな操作の並びでも、表示・知らせ・保存がモデルと一致する', async () => {
    await fc.assert(
      fc.asyncProperty(fc.commands(commands, { maxCommands: 30 }), async (cmds) => {
        const real = await started('起動時');
        const model: Model = {
          lastTyped: '起動時',
          lastSent: '起動時',
          dirty: false,
          savedCount: 0,
          hotkey: DEFAULT_SETTINGS.hotkey,
          registered: true,
          saveError: null,
          settings: DEFAULT_SETTINGS,
          osDark: false,
          frozen: false,
          flushDone: 0,
        };
        await fc.asyncModelRun(() => ({ model, real }), cmds);
        real.c.dispose();
      }),
      { numRuns: 200 },
    );
  });
});

describe('Vim モード（実験。Q-036）', () => {
  const vimOn = (over: Partial<VimConfig> = {}): VimConfig => ({
    enabled: true,
    path: '/config/vimrc',
    defaultPath: true,
    result: { leader: '\\', mappings: [], options: [], skipped: [] },
    error: null,
    conflicts: [{ action: 'hideMemo', keys: 'Esc' }],
    ...over,
  });

  async function startedWith(settings: Settings, vim: VimConfig | Error, memo = 'メモ') {
    const view = recordedView();
    const backend = fakeBackend();
    backend.memo = memo;
    backend.settings = settings;
    backend.vim = vim;
    const c = createMemoController({ view, backend, platform: 'windows', osDark: false });
    await c.start();
    await flushMicrotasks();
    return { c, view, backend };
  }

  it('切っているときは Vim の状態を取らず（vimrc を読まない）、画面にも何も渡さない', async () => {
    const { c, view, backend } = await startedWith(DEFAULT_SETTINGS, vimOn());
    expect(backend.vimCalls).toEqual([]);
    expect(view.vims).toEqual([]);
    expect(view.vimNotices).toBeNull();
    expect(c.vimOwns('hideMemo')).toBe(false);
  });

  it('入れているときは、本文を読み込んでから状態を取り、ぶつかりを赤い知らせにする', async () => {
    const cfg = vimOn();
    const { c, view, backend } = await startedWith({ ...DEFAULT_SETTINGS, vimMode: true }, cfg);
    expect(backend.vimCalls).toEqual(['vimConfig']);
    expect(view.text).toBe('メモ');
    expect(view.vims).toEqual([cfg]);
    expect(view.vimNotices?.[0]?.text).toBe('ぶつかり: Esc（メモを隠す）');
    expect(view.vimNotices?.[1]).toBeNull();
    // ぶつかった操作は Vim に任せ、ほかの操作はメモで行う
    expect(c.vimOwns('hideMemo')).toBe(true);
    expect(c.vimOwns('fontLarger')).toBe(false);
  });

  it('状態を取れなくても、textarea のまま動く', async () => {
    const { view, c } = await startedWith(
      { ...DEFAULT_SETTINGS, vimMode: true },
      new Error('だめ'),
    );
    expect(view.vims).toEqual([]);
    expect(c.vimOwns('hideMemo')).toBe(false);
  });

  it('知らせ（vim-config-changed）で入れる・切るが変わる。飛ばした行も知らせる', async () => {
    const { c, view, backend } = await startedWith(DEFAULT_SETTINGS, vimOn());
    const skipped = [{ line: 2, text: "Plug 'x'", reason: 'pin-memo では使えないコマンドです' }];
    const on = vimOn({
      conflicts: [],
      result: { leader: '\\', mappings: [], options: [], skipped },
    });
    await backend.emit('vim-config-changed', on);
    expect(view.vims).toEqual([on]);
    expect(view.vimNotices?.[0]).toBeNull();
    expect(view.vimNotices?.[1]?.text).toBe('vimrc: 1 行を飛ばしました');
    await backend.emit('vim-config-changed', { ...on, enabled: false });
    expect(view.vims).toEqual([on, null]);
    expect(view.vimNotices).toEqual([null, null]);
    expect(c.vimOwns('hideMemo')).toBe(false);
    // 切ったままの知らせを重ねても、画面には渡さない
    await backend.emit('vim-config-changed', { ...on, enabled: false });
    expect(view.vims).toHaveLength(2);
  });

  it('本文を読み込む前に届いた状態は、読み込んでから渡す（読み込めなければ渡さない）', async () => {
    const view = recordedView();
    const backend = fakeBackend();
    let release: (v: { text: string; notice: null }) => void = () => {};
    backend.loadMemo = () => new Promise((r) => (release = r));
    const c = createMemoController({ view, backend, platform: 'windows', osDark: false });
    const starting = c.start();
    await flushMicrotasks();
    const cfg = vimOn();
    await backend.emit('vim-config-changed', cfg);
    expect(view.vims).toEqual([]);
    release({ text: '本文', notice: null });
    await starting;
    expect(view.vims).toEqual([cfg]);
    // 届いていたので、改めて取りには行かない
    expect(backend.vimCalls).toEqual([]);

    const v2 = recordedView();
    const b2 = fakeBackend();
    b2.memo = new Error('読めない');
    b2.settings = { ...DEFAULT_SETTINGS, vimMode: true };
    b2.vim = cfg;
    const c2 = createMemoController({ view: v2, backend: b2, platform: 'windows', osDark: false });
    await c2.start();
    await flushMicrotasks();
    expect(v2.vims).toEqual([]);
    expect(b2.vimCalls).toEqual([]);
  });

  it(':w は今の本文を必ず送ってその結果を返し、失敗のあとの :w はやり直しになる。終了のあとは何もしない', async () => {
    const { c, backend } = await started('前');
    c.input('あと');
    expect(await c.saveNow()).toBe(true);
    expect(backend.saved).toEqual(['あと']);
    // 送っていない入力が無くても送る（Vim の :w と同じ）
    expect(await c.saveNow()).toBe(true);
    expect(backend.saved).toEqual(['あと', 'あと']);
    // 保存できなかったら false（:wq は隠さない）
    backend.saveMemo = async () => {
      throw new Error('書けない');
    };
    c.input('だめ');
    expect(await c.saveNow()).toBe(false);
    // 書けるようになれば、次の :w は true（前の失敗に引きずられない）
    const ok = backend.saveMemo;
    backend.saveMemo = async (t) => {
      backend.saved.push(t);
    };
    expect(await c.saveNow()).toBe(true);
    expect(backend.saved.at(-1)).toBe('だめ');
    backend.saveMemo = ok;
    await backend.emit('flush-request', { reason: 'quit' });
    c.input('終了のあと');
    expect(await c.saveNow()).toBe(false);
    expect(backend.saved.at(-1)).not.toBe('終了のあと');
  });
});
