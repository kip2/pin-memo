// ステータスバー・キーの札の説明・長い本文のスクロール（Q-027）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AUTOSAVE_DELAY_MS, createAutosaver } from '../src/lib/autosave';
import {
  charCountLabel,
  countChars,
  type SaveState,
  saveStateLabel,
  versionLabel,
} from '../src/lib/status';
import {
  createMemoController,
  HOTKEY_FAILED_NOTICE,
  LOAD_FAILED_NOTICE,
  type MemoView,
} from '../src/memo/controller';
import { fakeBackend } from './helpers/fakeBackend';
import { fakeTimers } from './helpers/fakeTimers';

// テストはリポジトリの直下から流す
const css = readFileSync(resolve(process.cwd(), 'src/styles/memo.css'), 'utf8');
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

function rulesFor(selector: string): string {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] ?? '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(',')
      .map((s) => s.trim());
    if (selectors.includes(selector)) out.push(m[2] ?? '');
  }
  return out.join('\n');
}

function memoDom(): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

const flushMicrotasks = () => new Promise((r) => setTimeout(r, 0));

describe('ステータスバーの文字（Q-027）', () => {
  it('保存の状態ごとの文字', () => {
    const labels: Record<SaveState, string> = {
      loading: '読み込み中…',
      saved: '保存済み',
      saving: '保存中…',
      failed: '保存できませんでした',
      readonly: '編集できません',
    };
    for (const [s, l] of Object.entries(labels)) expect(saveStateLabel(s as SaveState)).toBe(l);
  });

  it('文字数はコードポイントで数え、3 桁ごとに区切る', () => {
    expect(countChars('')).toBe(0);
    expect(countChars('あいう\nえ')).toBe(5);
    expect(countChars('😀a')).toBe(2);
    expect(charCountLabel(0)).toBe('0 文字');
    expect(charCountLabel(12345)).toBe('12,345 文字');
    fc.assert(fc.property(fc.string({ unit: 'grapheme' }), (s) => countChars(s) === [...s].length));
  });

  it('版は v を付け、取れなければ空', () => {
    expect(versionLabel('0.1.0')).toBe('v0.1.0');
    expect(versionLabel(null)).toBe('');
  });
});

describe('メモの画面の組み立て（Q-027）', () => {
  it('歯車はステータスバーの左端にあり、上のバーにはない', () => {
    const doc = memoDom();
    const gear = doc.getElementById('open-settings');
    expect(gear?.closest('footer.status')).not.toBeNull();
    expect(gear?.closest('header.bar')).toBeNull();
    expect(doc.querySelector('footer.status')?.firstElementChild).toBe(gear);
    expect(gear?.getAttribute('aria-label')).toBe('設定を開く');
    expect(gear?.getAttribute('title')).toBeTruthy();
    // ボタンはドラッグの領域にしない（押せるように）
    expect(gear?.hasAttribute('data-tauri-drag-region')).toBe(false);
  });

  it('本文はバーとステータスバーの間にあり、ステータスバーの文字の上からもドラッグできる', () => {
    const doc = memoDom();
    const memo = doc.querySelector('.memo');
    const kids = [...(memo?.children ?? [])].map((e) => e.className);
    // Vim モードの本文（Q-036）は textarea の隣に置き、入れたときだけ出す
    expect(kids).toEqual(['bar', 'memo__text', 'memo__vim', 'status']);
    expect(doc.getElementById('memo-vim')?.hasAttribute('hidden')).toBe(true);
    for (const id of [
      'vim-mode',
      'save-state',
      'vim-conflict',
      'vim-vimrc',
      'notice',
      'char-count',
      'app-version',
    ]) {
      expect(doc.getElementById(id)?.closest('footer.status'), id).not.toBeNull();
      expect(doc.getElementById(id)?.hasAttribute('data-tauri-drag-region'), id).toBe(true);
    }
    expect(doc.querySelector('footer.status')?.hasAttribute('data-tauri-drag-region')).toBe(true);
    expect(doc.getElementById('notice')?.getAttribute('role')).toBe('status');
  });

  it('知らせ（role="status"）は空でも描画したままにし、保存の状態は縮めない', () => {
    const doc = memoDom();
    const notice = doc.getElementById('notice');
    expect(notice?.hasAttribute('hidden')).toBe(false);
    // （Vim のモード）→ 保存の状態 →（ぶつかり・vimrc の知らせ）→ 知らせ → 文字数 → 版 の順に並べる。
    // Vim の 3 つは Vim モードを切っているときは出さない（Q-036）
    const ids = [...(doc.querySelector('footer.status')?.children ?? [])].map((e) => e.id);
    for (const id of ['vim-mode', 'vim-conflict', 'vim-vimrc']) {
      expect(doc.getElementById(id)?.hasAttribute('hidden'), id).toBe(true);
    }
    expect(ids).toEqual([
      'open-settings',
      'always-on-top',
      'vim-mode',
      'save-state',
      'vim-conflict',
      'vim-vimrc',
      'notice',
      'char-count',
      'app-version',
    ]);
    expect(rulesFor('.status__notice')).toMatch(/flex:\s*1 1 auto/);
    expect(rulesFor('.status__notice')).toMatch(/text-overflow:\s*ellipsis/);
    expect(rulesFor('.status__state')).toMatch(/flex:\s*0 0 auto/);
    expect(rulesFor('.status__notice[hidden]')).toBe('');
  });

  it('キーの札の前に、何のキーかの説明がある', () => {
    const doc = memoDom();
    const key = doc.getElementById('hotkey-label')?.closest('.bar__key');
    expect(key?.querySelector('.bar__caption')?.textContent).toBe('表示/非表示キー');
    expect(key?.getAttribute('title')).toMatch(/ショートカットキー/);
    for (const el of [key, key?.querySelector('.bar__caption')]) {
      expect(el?.hasAttribute('data-tauri-drag-region')).toBe(true);
    }
  });
});

describe('長い本文のスクロール（Q-027）', () => {
  it('本文だけがスクロールし、バーとステータスバーは縮まない', () => {
    const text = rulesFor('.memo__text');
    expect(text).toMatch(/flex:\s*1 1 auto/);
    expect(text).toMatch(/min-height:\s*0/);
    expect(text).toMatch(/overflow-y:\s*auto/);
    expect(rulesFor('.bar')).toMatch(/flex:\s*0 0 var\(--bar-height\)/);
    expect(rulesFor('.status')).toMatch(/flex:\s*0 0 var\(--status-height\)/);
    // ウィンドウ全体はスクロールさせない
    expect(rulesFor('.memo')).toMatch(/overflow:\s*hidden/);
  });

  it('スクロールバーの色はテーマの文字色から作る', () => {
    expect(rulesFor('.memo__text')).toMatch(/scrollbar-color:\s*color-mix\([^)]*var\(--fg\)/);
  });
});

interface StatusView extends MemoView {
  states: SaveState[];
  count: number | null;
  version: string | null | undefined;
  notice: string | null;
  /** 知らせが保存の状態を隠すか */
  stateHidden: boolean;
  /** 最前面のピンに渡した状態（渡した順） */
  pins: { on: boolean; keys: string }[];
}

function statusView(): StatusView {
  const v: StatusView = {
    states: [],
    count: null,
    version: undefined,
    notice: null,
    stateHidden: false,
    pins: [],
    setAlwaysOnTop: (on, keys) => void v.pins.push({ on, keys }),
    setText: () => {},
    setHotkeyLabel: () => {},
    setNotice: (n, hide) => {
      v.notice = n;
      v.stateHidden = hide;
    },
    applyStyle: () => {},
    setReadOnly: () => {},
    insertText: () => {},
    setVimConfig: () => {},
    setVimNotices: () => {},
    setSaveState: (s) => void v.states.push(s),
    setCharCount: (n) => {
      v.count = n;
    },
    setVersion: (ver) => {
      v.version = ver;
    },
  };
  return v;
}

async function startedStatus(
  memo: string | Error = 'あいう',
  setup: (b: ReturnType<typeof fakeBackend>) => void = () => {},
) {
  const view = statusView();
  const backend = fakeBackend();
  backend.memo = memo;
  setup(backend);
  const timers = fakeTimers();
  const c = createMemoController({ view, backend, platform: 'windows', osDark: false, timers });
  await c.start();
  await flushMicrotasks();
  return { c, view, backend, timers };
}

describe('ステータスバーの動き（Q-027）', () => {
  it('起動: 読み込み中 → 保存済み。文字数と版を出す', async () => {
    const { view } = await startedStatus('あいう');
    expect(view.states).toEqual(['loading', 'saved']);
    expect(view.count).toBe(3);
    expect(view.version).toBe('0.1.0');
  });

  it('版が取れなければ null（空）にする', async () => {
    const view = statusView();
    const backend = fakeBackend();
    backend.version = new Error('no');
    const c = createMemoController({ view, backend, platform: 'windows', osDark: false });
    await c.start();
    await flushMicrotasks();
    expect(view.version).toBeNull();
    c.dispose();
  });

  it('入力すると保存中、保存の要求が届くと保存済みになり、文字数は送るときに数える', async () => {
    const { c, view, timers } = await startedStatus('あいう');
    c.input('あいうえお');
    c.input('あいうえおか');
    expect(view.states.at(-1)).toBe('saving');
    // 打っている間は状態を書き換え直さない
    expect(view.states).toEqual(['loading', 'saved', 'saving']);
    expect(view.count).toBe(3);
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(view.states.at(-1)).toBe('saved');
    expect(view.count).toBe(6);
  });

  it('元の中身に戻して送らなかったときも、保存済みに戻る', async () => {
    const { c, view, backend, timers } = await startedStatus('あ');
    c.input('あい');
    c.input('あ');
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(backend.saved).toEqual([]);
    expect(view.states.at(-1)).toBe('saved');
  });

  it('保存の失敗で「保存できませんでした」、失敗が解けたら保存済みに戻る', async () => {
    const { view, backend } = await startedStatus();
    await backend.emit('save-error', { message: 'disk full' });
    expect(view.states.at(-1)).toBe('failed');
    expect(view.notice).toMatch(/disk full/);
    await backend.emit('save-error', { message: null });
    expect(view.states.at(-1)).toBe('saved');
  });

  it('失敗が解けても、送っていない入力があれば保存中のまま', async () => {
    const { c, view, backend } = await startedStatus();
    await backend.emit('save-error', { message: 'disk full' });
    c.input('新しい');
    expect(view.states.at(-1)).toBe('failed');
    await backend.emit('save-error', { message: null });
    expect(view.states.at(-1)).toBe('saving');
  });

  it('保存の要求そのものが失敗したら「保存できませんでした」', async () => {
    const { c, view, backend, timers } = await startedStatus();
    backend.saveMemo = () => Promise.reject(new Error('ipc'));
    c.input('x');
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(view.states.at(-1)).toBe('failed');
  });

  it('読み込めなかったら「編集できません」', async () => {
    const { view } = await startedStatus(new Error('broken'));
    expect(view.states).toEqual(['loading', 'readonly']);
    expect(view.count).toBeNull();
  });

  it('読み込めなかったら知らせが状態の代わりに出る。キーの知らせが上なら「編集できません」を並べる', async () => {
    const { view } = await startedStatus(new Error('broken'));
    expect(view.notice).toBe(LOAD_FAILED_NOTICE);
    expect(view.stateHidden).toBe(true);
    const both = await startedStatus(new Error('broken'), (b) => {
      b.hotkey = { ...b.hotkey, registered: false };
    });
    expect(both.view.notice).toBe(HOTKEY_FAILED_NOTICE);
    expect(both.view.stateHidden).toBe(false);
    expect(both.view.states.at(-1)).toBe('readonly');
  });

  it('保存の失敗の知らせは状態の代わりに出る（知らせの先頭が「保存できませんでした」）', async () => {
    const { view, backend } = await startedStatus();
    await backend.emit('save-error', { message: 'disk full' });
    expect(view.stateHidden).toBe(true);
    expect(view.notice?.startsWith(saveStateLabel('failed'))).toBe(true);
    await backend.emit('save-error', { message: null });
    expect(view.notice).toBeNull();
    expect(view.stateHidden).toBe(false);
  });

  it('キーを登録できない知らせのときは、保存の状態を隠さず並べ、入力で保存中・保存済みが出る', async () => {
    const { c, view, timers } = await startedStatus('あ', (b) => {
      b.hotkey = { ...b.hotkey, registered: false };
    });
    expect(view.notice).toBe(HOTKEY_FAILED_NOTICE);
    expect(view.stateHidden).toBe(false);
    c.input('あい');
    expect(view.states.at(-1)).toBe('saving');
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(view.states.at(-1)).toBe('saved');
    expect(view.stateHidden).toBe(false);
  });

  it('退避の知らせのときも、保存の状態を隠さない', async () => {
    const { view } = await startedStatus('あ', (b) => {
      b.loadNotice = 'メモを読めなかったので退避しました';
    });
    expect(view.notice).toBe('メモを読めなかったので退避しました');
    expect(view.stateHidden).toBe(false);
    expect(view.states.at(-1)).toBe('saved');
  });

  it('保存の失敗が解けたあとにキーの知らせへ戻ると、保存の状態をまた出す', async () => {
    const { view, backend } = await startedStatus('あ', (b) => {
      b.hotkey = { ...b.hotkey, registered: false };
    });
    await backend.emit('save-error', { message: 'disk full' });
    expect(view.stateHidden).toBe(true);
    await backend.emit('save-error', { message: null });
    expect(view.notice).toBe(HOTKEY_FAILED_NOTICE);
    expect(view.stateHidden).toBe(false);
  });

  it('autosaver: 前に送った中身と同じで送らなかったら onUnchanged を呼ぶ', async () => {
    const timers = fakeTimers();
    let unchanged = 0;
    const sent: string[] = [];
    const a = createAutosaver({
      save: (t) => void sent.push(t),
      initial: 'a',
      timers,
      onUnchanged: () => void unchanged++,
    });
    a.input('a');
    timers.advance(AUTOSAVE_DELAY_MS);
    expect(unchanged).toBe(1);
    a.input('b');
    timers.advance(AUTOSAVE_DELAY_MS);
    await flushMicrotasks();
    expect(unchanged).toBe(1);
    expect(sent).toEqual(['b']);
  });
});

describe('最前面のピン（Q-028）', () => {
  it('ピンは歯車のすぐ右のボタンで、ドラッグの領域にせず、説明（title・aria-label）と押した状態を持つ', () => {
    const doc = memoDom();
    const pin = doc.getElementById('always-on-top');
    expect(pin?.tagName).toBe('BUTTON');
    expect(pin?.closest('footer.status')).not.toBeNull();
    expect(pin?.previousElementSibling?.id).toBe('open-settings');
    expect(pin?.hasAttribute('data-tauri-drag-region')).toBe(false);
    expect(pin?.getAttribute('aria-label')).toMatch(/常に最前面/);
    expect(pin?.getAttribute('title')).toMatch(/常に最前面/);
    expect(pin?.getAttribute('aria-pressed')).toBe('false');
    expect(pin?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    // ステータスバーそのものはドラッグできるまま
    expect(doc.querySelector('footer.status')?.hasAttribute('data-tauri-drag-region')).toBe(true);
  });

  it('最前面のときは塗りつぶし、そうでないときは薄くする', () => {
    expect(rulesFor('.status__pin[aria-pressed="true"] svg')).toMatch(/fill:\s*currentColor/);
    expect(rulesFor('.status__pin svg')).toMatch(/fill:\s*none/);
    expect(rulesFor('.status__pin[aria-pressed="false"]')).toMatch(/opacity:\s*0\.4/);
  });

  it('起動: 設定の「常に最前面」と切り替えのキーを出す', async () => {
    const { view } = await startedStatus('あ', (b) => {
      b.settings = { ...b.settings, alwaysOnTop: false };
    });
    expect(view.pins.at(-1)).toEqual({ on: false, keys: 'Ctrl+Alt+T' });
  });

  it('always-on-top-changed に追随し、同じ状態の知らせでは描き直さない', async () => {
    const { view, backend } = await startedStatus();
    expect(view.pins.at(-1)?.on).toBe(true);
    const n = view.pins.length;
    await backend.emit('always-on-top-changed', false);
    expect(view.pins.at(-1)?.on).toBe(false);
    expect(view.pins.length).toBe(n + 1);
    // 同じ値の settings-changed が後から届いても描き直さない
    await backend.emit('settings-changed', { ...backend.settings, alwaysOnTop: false });
    expect(view.pins.length).toBe(n + 1);
    await backend.emit('always-on-top-changed', true);
    expect(view.pins.at(-1)?.on).toBe(true);
  });

  it('ピンを押すと切り替えを頼む。失敗しても投げない', async () => {
    const { c, backend } = await startedStatus();
    await c.toggleAlwaysOnTop();
    expect(backend.toggles).toEqual(['alwaysOnTop']);
    backend.toggleAlwaysOnTop = () => Promise.reject(new Error('だめ'));
    await expect(c.toggleAlwaysOnTop()).resolves.toBeUndefined();
  });

  it('切り替えのキーを変えると、ピンの説明のキーも変わる', async () => {
    const { view, backend } = await startedStatus();
    await backend.emit('settings-changed', {
      ...backend.settings,
      shortcuts: { ...backend.settings.shortcuts, alwaysOnTop: 'Ctrl+Alt+P' },
    });
    expect(view.pins.at(-1)).toEqual({ on: true, keys: 'Ctrl+Alt+P' });
  });
});
