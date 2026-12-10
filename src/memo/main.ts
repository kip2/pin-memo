// メモウィンドウの組み立て。DOM とモジュールをつなぐだけ（動きは controller.ts）。
import { detectPlatform } from '../lib/hotkeyLabel';
import { tauriBackend } from '../lib/ipc';
import { isRepeatable, memoShortcutFromEvent } from '../lib/memoShortcuts';
import { insertAtCursor } from '../lib/textInsert';
import { cornersFor, readPlatformVersion } from '../lib/windowCorners';
import { createMemoController, type MemoView } from './controller';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} がありません`);
  return el as T;
}

const text = byId<HTMLTextAreaElement>('memo-text');
const label = byId<HTMLSpanElement>('hotkey-label');
const notice = byId<HTMLSpanElement>('notice');
const gear = byId<HTMLButtonElement>('open-settings');
const root = document.documentElement;

const view: MemoView = {
  setText(t) {
    text.value = t;
  },
  setHotkeyLabel(l) {
    label.textContent = l;
  },
  setNotice(n) {
    notice.textContent = n ?? '';
    notice.hidden = n === null;
    notice.title = n ?? '';
  },
  applyStyle(vars, size, family) {
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    root.style.setProperty('--font-size', `${size}px`);
    root.style.setProperty('--font-family', family);
  },
  setReadOnly(r) {
    text.readOnly = r;
  },
  insertText(s) {
    text.focus();
    insertAtCursor(text, s, document);
  },
};

const platform = detectPlatform(navigator.userAgent);
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const controller = createMemoController({
  view,
  backend: tauriBackend(),
  platform,
  osDark: dark.matches,
});

// 本文全体（text.value）はキーごとに読まず、保存するときだけ読む（詳細設計 8.1）
const readText = () => text.value;
text.addEventListener('input', () => controller.input(readText));
gear.addEventListener('click', () => void controller.openSettings());
dark.addEventListener('change', (e) => controller.setOsDark(e.matches));
// メモの中だけで効くキー（Q-028・Q-030）。キーは設定の shortcuts（ショートカットキーのウィンドウで変える）。
// IME で変換している間（Esc で変換をやめるときなど）は見ない
document.addEventListener('keydown', (ev) => {
  if (ev.isComposing || ev.keyCode === 229) return;
  const action = memoShortcutFromEvent(ev, controller.shortcuts());
  if (action === null) return;
  ev.preventDefault();
  if (ev.repeat && !isRepeatable(action)) return;
  void controller.shortcut(action);
});

void controller.start().then(() => text.focus());

// Windows 10 では角丸を 0 にする（Q-024）。起動を待たせないよう、読み込みとは別に後から当てる
if (platform === 'windows') {
  void readPlatformVersion(navigator).then((v) => {
    root.dataset.corners = cornersFor(platform, v);
  });
}
