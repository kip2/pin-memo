// メモウィンドウの組み立て。DOM とモジュールをつなぐだけ（動きは controller.ts）。
import { type BodyEditor, textareaEditor } from '../lib/bodyEditor';
import { detectPlatform } from '../lib/hotkeyLabel';
import { tauriBackend } from '../lib/ipc';
import { isRepeatable, memoShortcutFromEvent } from '../lib/memoShortcuts';
import { charCountLabel, saveStateLabel, versionLabel } from '../lib/status';
import type { VimConfig, VimNotice } from '../lib/vimConfig';
import { cornersFor, readPlatformVersion } from '../lib/windowCorners';
import { createMemoController, type MemoView } from './controller';
import type { VimEditor } from './vimEditor';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} がありません`);
  return el as T;
}

const text = byId<HTMLTextAreaElement>('memo-text');
const label = byId<HTMLSpanElement>('hotkey-label');
const notice = byId<HTMLSpanElement>('notice');
const gear = byId<HTMLButtonElement>('open-settings');
const pin = byId<HTMLButtonElement>('always-on-top');
const state = byId<HTMLSpanElement>('save-state');
const count = byId<HTMLSpanElement>('char-count');
const version = byId<HTMLSpanElement>('app-version');
const vimHost = byId<HTMLDivElement>('memo-vim');
const vimMode = byId<HTMLSpanElement>('vim-mode');
const vimConflict = byId<HTMLSpanElement>('vim-conflict');
const vimVimrc = byId<HTMLSpanElement>('vim-vimrc');
const statusBar = vimMode.closest('footer') as HTMLElement;
const root = document.documentElement;

// 本文の入れ物（Vim モードを切っているときは textarea。Q-036）
const plain = textareaEditor(text, document);
let editor: BodyEditor = plain;
let vimEditor: VimEditor | null = null;
let readOnly = true;
/** 最後に受けた Vim モードの状態（読み込みの途中で変わったら、新しい方を当てる） */
let wantedVim: VimConfig | null = null;
let vimLoading = false;
// 知らせ（保存・キーなど）か Vim の知らせがある間は、知らせを長く見せるため版を隠す（Q-027・Q-036）
let noticeShown = false;
let vimNoticeShown = false;
const syncVersion = () => {
  version.hidden = noticeShown || vimNoticeShown;
};

const view: MemoView = {
  setText(t) {
    editor.setText(t);
  },
  setHotkeyLabel(l) {
    label.textContent = l;
  },
  // 知らせは保存の状態の後ろに並べる。保存の状態を隠すかは controller が決める（Q-027）。
  // 知らせを長く見せるため、知らせがある間は版を隠す（文字数は残す）。
  // #notice は読み上げ（role="status"）のため、空でも描画したままにする（中の文字だけ替える）
  setNotice(n, replacesSaveState) {
    notice.textContent = n ?? '';
    notice.title = n ?? '';
    state.hidden = replacesSaveState;
    noticeShown = n !== null;
    syncVersion();
  },
  setSaveState(s) {
    state.textContent = saveStateLabel(s);
    state.dataset.state = s;
  },
  setCharCount(n) {
    count.textContent = charCountLabel(n);
  },
  setVersion(v) {
    version.textContent = versionLabel(v);
    version.title = v ? `pin-memo ${versionLabel(v)}` : '';
  },
  applyStyle(vars, size, family) {
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    root.style.setProperty('--font-size', `${size}px`);
    root.style.setProperty('--font-family', family);
  },
  setReadOnly(r) {
    readOnly = r;
    editor.setReadOnly(r);
  },
  insertText(s) {
    editor.insertText(s);
  },
  // ピンは最前面のときに塗りつぶし、そうでないときは薄い線だけにする（押せば切り替わる。Q-028）
  setAlwaysOnTop(on, keys) {
    pin.setAttribute('aria-pressed', String(on));
    const key = keys === '' ? '' : `（${keys}）`;
    pin.setAttribute('aria-label', `常に最前面に表示する${key}`);
    pin.title = `${on ? '常に最前面: オン' : '常に最前面: オフ'}。押すと切り替えます${key}`;
  },
  setVimConfig(cfg) {
    wantedVim = cfg;
    void applyVim();
  },
  setVimNotices(conflict, vimrc) {
    showVimNotice(vimConflict, conflict);
    showVimNotice(vimVimrc, vimrc);
    vimNoticeShown = conflict !== null || vimrc !== null;
    syncVersion();
  },
};

function showVimNotice(el: HTMLElement, n: VimNotice | null) {
  el.hidden = n === null;
  el.textContent = n?.text ?? '';
  el.title = n?.title ?? '';
}

/** 入れ物を替える。本文とカーソルの位置、フォーカスを引き継ぐ（本文は同じなので保存は起きない） */
function swapEditor(next: BodyEditor) {
  const t = editor.getText();
  const pos = editor.cursor();
  const focused = editor.hasFocus();
  editor.destroy();
  editor = next;
  editor.setText(t);
  editor.setCursor(pos);
  editor.setReadOnly(readOnly);
  if (focused) editor.focus();
}

/**
 * Vim モードを入れる・切る（Q-036）。入れるときだけ CodeMirror を読み込む（import()）。
 * 読み込んでいる間に状態が変わったら、読み終えてから新しい状態に合わせる。
 */
async function applyVim(): Promise<void> {
  if (vimLoading) return;
  const cfg = wantedVim;
  if (cfg === null) {
    if (vimEditor === null) return;
    vimEditor = null;
    text.hidden = false;
    vimHost.hidden = true;
    swapEditor(plain);
    vimMode.hidden = true;
    statusBar.classList.remove('status--vim');
    return;
  }
  if (vimEditor === null) {
    vimLoading = true;
    try {
      const { createVimEditor } = await import('./vimEditor');
      vimHost.hidden = false;
      const created = createVimEditor({
        parent: vimHost,
        text: editor.getText(),
        cursor: editor.cursor(),
        onInput: () => controller.input(readText),
        onMode(label) {
          vimMode.textContent = label;
          vimMode.hidden = false;
        },
        onWrite: () => void controller.saveNow(),
        onQuit: () => void controller.shortcut('hideMemo'),
        onWriteQuit: () =>
          void controller
            .saveNow()
            .then((ok) => (ok ? controller.shortcut('hideMemo') : undefined)),
      });
      const focused = editor.hasFocus();
      // textarea は消さずに隠す（切ったときにすぐ戻す）。中身は Vim の入れ物に移した
      text.hidden = true;
      editor = created;
      vimEditor = created;
      statusBar.classList.add('status--vim');
      created.setReadOnly(readOnly);
      if (focused) created.focus();
    } catch (e) {
      vimHost.hidden = true;
      // 読み込んでいる間に切られていれば、知らせは出さない
      if (wantedVim === null) return;
      showVimNotice(vimVimrc, {
        text: 'Vim モードを読み込めませんでした',
        title: `Vim モードを読み込めませんでした: ${String(e)}`,
      });
      vimNoticeShown = true;
      syncVersion();
      return;
    } finally {
      vimLoading = false;
    }
  }
  const latest = wantedVim;
  if (latest !== cfg) {
    // 読み込んでいる間に変わった
    void applyVim();
    return;
  }
  vimEditor?.applyConfig(cfg);
}

const platform = detectPlatform(navigator.userAgent);
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const controller = createMemoController({
  view,
  backend: tauriBackend(),
  platform,
  osDark: dark.matches,
});

// 本文全体はキーごとに読まず、保存するときだけ読む（詳細設計 8.1）
const readText = () => editor.getText();
text.addEventListener('input', () => controller.input(readText));
gear.addEventListener('click', () => void controller.openSettings());
pin.addEventListener('click', () => void controller.toggleAlwaysOnTop());
dark.addEventListener('change', (e) => controller.setOsDark(e.matches));
// メモの中だけで効くキー（Q-028・Q-030）。キーは設定の shortcuts（ショートカットキーのウィンドウで変える）。
// IME で変換している間（Esc で変換をやめるときなど）は見ない
document.addEventListener('keydown', (ev) => {
  if (ev.isComposing || ev.keyCode === 229) return;
  const action = memoShortcutFromEvent(ev, controller.shortcuts());
  if (action === null) return;
  // Vim モードで Vim のキーとぶつかっていれば、Vim に任せる（Q-036。知らせはステータスバー）。
  // 任せるのは Vim の本文が読み込まれていて、キーが本文で押されたときだけ（歯車などの上・
  // 読み込みの途中・読み込めなかったときは、今までどおりメモの操作をする）
  if (
    controller.vimOwns(action) &&
    vimEditor !== null &&
    ev.target instanceof Node &&
    vimHost.contains(ev.target)
  ) {
    return;
  }
  ev.preventDefault();
  if (ev.repeat && !isRepeatable(action)) return;
  void controller.shortcut(action);
});

void controller.start().then(() => editor.focus());

// Windows 10 では角丸を 0 にする（Q-024）。起動を待たせないよう、読み込みとは別に後から当てる
if (platform === 'windows') {
  void readPlatformVersion(navigator).then((v) => {
    root.dataset.corners = cornersFor(platform, v);
  });
}
