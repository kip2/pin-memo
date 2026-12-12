// ショートカットキーのウィンドウ（F-019。Q-030）。キーの一覧と、行ごとの「変更」「既定に戻す」。
// キーの検証・ぶつかりの判定・保存は接続層（core）。ここは押されたキーを送り、結果を出すだけ。
import { detectPlatform, hotkeyLabel } from '../lib/hotkeyLabel';
import { type ShortcutResult, tauriBackend } from '../lib/ipc';
import { MEMO_SHORTCUTS, VISIBILITY_ID, VISIBILITY_LABEL } from '../lib/memoShortcuts';
import { DEFAULT_HOTKEY, DEFAULT_SETTINGS, type Settings } from '../lib/settings';
import { CAPTURE_HINT, CAPTURE_PROMPT, captureStep } from '../lib/shortcutCapture';
import { type VimConfig, vimOwnedActions } from '../lib/vimConfig';
import { startHiddenWindow } from '../lib/windowStartup';

const backend = tauriBackend();
const platform = detectPlatform(navigator.userAgent);
const root = document.getElementById('shortcuts-root') as HTMLElement;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

interface Row {
  id: string;
  label: string;
  defaultKeys: string;
  row: HTMLDivElement;
  keys: HTMLElement;
  change: HTMLButtonElement;
  reset: HTMLButtonElement;
  hint: HTMLParagraphElement;
  error: HTMLParagraphElement;
  /** Vim モードで Vim のキーとぶつかっているときの印（Q-036） */
  vim: HTMLParagraphElement;
}

function makeRow(id: string, label: string, defaultKeys: string, extra: HTMLElement[] = []): Row {
  const keys = el('kbd', { className: 'keys keys--slot', id: `keys-${id}` });
  keys.setAttribute('aria-live', 'polite');
  const change = el(
    'button',
    { type: 'button', className: 'btn', id: `change-${id}` },
    '変更',
  ) as HTMLButtonElement;
  change.setAttribute('aria-label', `「${label}」のキーを変更`);
  // 読み上げ: 「変更」ボタンで今のキーも聞こえるようにする（ロールのない kbd の名前は読まれないことが多い）
  change.setAttribute('aria-describedby', `keys-${id}`);
  const reset = el(
    'button',
    { type: 'button', className: 'btn btn--quiet', id: `reset-${id}` },
    '既定に戻す',
  ) as HTMLButtonElement;
  reset.title = `既定: ${hotkeyLabel(defaultKeys, platform)}`;
  reset.setAttribute(
    'aria-label',
    `「${label}」を既定のキー（${hotkeyLabel(defaultKeys, platform)}）に戻す`,
  );
  const hint = el('p', { className: 'field__note', id: `hint-${id}`, hidden: true }, CAPTURE_HINT);
  const error = el('p', { className: 'field__error', id: `error-${id}`, hidden: true });
  error.setAttribute('role', 'alert');
  const vim = el(
    'p',
    { className: 'field__error shortcut__vim', id: `vim-${id}`, hidden: true },
    'Vim のキーと重なっています（Vim モードでは Vim が優先されます）',
  );
  const row = el(
    'div',
    { className: 'field shortcut' },
    el('span', { className: 'field__label', id: `label-${id}` }, label),
    el('div', { className: 'field__control' }, keys, change, reset),
    hint,
    ...extra,
    error,
    vim,
  );
  row.dataset.target = id;
  return { id, label, defaultKeys, row, keys, change, reset, hint, error, vim };
}

function group(title: string, ...rows: HTMLElement[]) {
  return el(
    'section',
    { className: 'group' },
    el('h2', { className: 'group__title' }, title),
    el('div', { className: 'group__list' }, ...rows),
  );
}

// ---- 部品 ----
const hotkeyNote = el('p', { className: 'field__note', id: 'hotkey-note', hidden: true });
const visibility = makeRow(VISIBILITY_ID, VISIBILITY_LABEL, DEFAULT_HOTKEY, [hotkeyNote]);
const memoRows = MEMO_SHORTCUTS.map((d) => makeRow(d.action, d.label, d.defaultKeys));
const rows: Row[] = [visibility, ...memoRows];
const resetAll = el(
  'button',
  { type: 'button', className: 'btn', id: 'reset-all' },
  'すべて既定に戻す',
) as HTMLButtonElement;
const status = el('p', { className: 'status', id: 'status' });
status.setAttribute('role', 'status');

root.append(
  el('h1', {}, 'ショートカットキー'),
  el(
    'p',
    { className: 'hint shortcuts__lead' },
    '「変更」を押してから、使いたいキーを押してください。変更はすぐに保存されます',
  ),
  group('どこからでも効くキー', visibility.row),
  group('メモを選んでいるときに効くキー', ...memoRows.map((r) => r.row)),
  el('div', { className: 'shortcuts__actions' }, resetAll),
  status,
);

// ---- 表示 ----
let current: Settings = DEFAULT_SETTINGS;
let capturing: Row | null = null;

function keysOf(s: Settings, id: string): string {
  if (id === VISIBILITY_ID) return s.hotkey;
  return s.shortcuts[id as keyof Settings['shortcuts']] ?? '';
}

function showKeys(r: Row, k = keysOf(current, r.id)) {
  r.keys.textContent = k === '' ? 'なし' : hotkeyLabel(k, platform);
  r.keys.classList.toggle('keys--none', k === '');
  r.reset.disabled = k === r.defaultKeys;
}

function render(s: Settings) {
  current = s;
  for (const r of rows) if (r !== capturing) showKeys(r);
}

/** vim-config-changed を受けたか（起動のときに取った古い状態で上書きしないため） */
let vimEventSeen = false;

/** Vim モードで Vim のキーとぶつかっている行に印を付ける（F-023。切っていれば外す） */
function renderVim(cfg: VimConfig) {
  const owned = vimOwnedActions(cfg) as ReadonlySet<string>;
  for (const r of rows) {
    const on = owned.has(r.id);
    r.vim.hidden = !on;
    r.row.classList.toggle('shortcut--vim', on);
  }
}

function clearMarks() {
  for (const r of rows) {
    r.error.hidden = true;
    r.error.textContent = '';
    r.row.classList.remove('shortcut--conflict');
  }
}

function showHotkeyRegistered(registered: boolean) {
  hotkeyNote.hidden = registered;
  hotkeyNote.textContent =
    'キーを登録できませんでした。ほかのアプリが使っているかもしれません。別のキーを選んでください';
}

function showResult(r: Row, res: ShortcutResult) {
  showHotkeyRegistered(res.hotkeyRegistered);
  if (res.error === null) {
    status.textContent = '保存しました';
    return;
  }
  r.error.hidden = false;
  r.error.textContent = res.error;
  status.textContent = '';
  const other = rows.find((x) => x.id === res.conflictWith);
  other?.row.classList.add('shortcut--conflict');
}

// ---- 入力モード ----
function startCapture(r: Row) {
  stopCapture();
  clearMarks();
  capturing = r;
  r.row.classList.add('shortcut--capturing');
  r.keys.textContent = CAPTURE_PROMPT;
  r.change.textContent = 'やめる';
  r.change.setAttribute('aria-label', `「${r.label}」のキーの変更をやめる`);
  r.change.setAttribute('aria-pressed', 'true');
  r.hint.hidden = false;
  r.change.focus();
}

function stopCapture() {
  const r = capturing;
  if (!r) return;
  capturing = null;
  r.row.classList.remove('shortcut--capturing');
  r.change.textContent = '変更';
  r.change.setAttribute('aria-label', `「${r.label}」のキーを変更`);
  r.change.removeAttribute('aria-pressed');
  r.hint.hidden = true;
  showKeys(r);
}

async function decide(r: Row, keys: string) {
  // 先に入力モードを抜けてから押したキーを出す（逆だと、抜けるときに前のキーで書き戻してしまう）
  stopCapture();
  r.keys.textContent = hotkeyLabel(keys, platform);
  r.keys.classList.remove('keys--none');
  let res: ShortcutResult;
  try {
    res = await backend.setShortcut(r.id, keys);
  } catch (e) {
    res = {
      keys: null,
      error: `保存できませんでした: ${String(e)}`,
      conflictWith: null,
      hotkeyRegistered: true,
    };
  }
  // 結果に合わせる（変えられなかったときは今のキーに戻す）。もう一度入力モードに入っていれば触らない。
  // 決めたキーは結果から出す（settings-changed が結果より後に届いても、前のキーに戻さない）
  if (capturing !== r) showKeys(r, res.keys ?? undefined);
  showResult(r, res);
}

document.addEventListener(
  'keydown',
  (ev) => {
    const r = capturing;
    if (!r || ev.isComposing) return;
    const step = captureStep(ev, platform);
    if (step.kind === 'pass') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (step.kind === 'cancel') stopCapture();
    else if (step.kind === 'pending') r.keys.textContent = step.label;
    else if (!ev.repeat) void decide(r, step.keys);
  },
  true,
);

// 入力モードの行の外を押す・ほかのウィンドウに移る、でもやめる
document.addEventListener('pointerdown', (ev) => {
  if (capturing && !capturing.row.contains(ev.target as Node)) stopCapture();
});
window.addEventListener('blur', stopCapture);

for (const r of rows) {
  r.change.addEventListener('click', () => {
    if (capturing === r) stopCapture();
    else startCapture(r);
  });
  // 入力モードでフォーカスが行の外へ出たら（Tab など）やめる
  r.row.addEventListener('focusout', (ev) => {
    if (capturing === r && !r.row.contains(ev.relatedTarget as Node | null)) stopCapture();
  });
  r.reset.addEventListener('click', async () => {
    stopCapture();
    clearMarks();
    try {
      showResult(r, await backend.resetShortcuts(r.id));
    } catch (e) {
      status.textContent = `保存できませんでした: ${String(e)}`;
    }
  });
}

resetAll.addEventListener('click', async () => {
  stopCapture();
  clearMarks();
  try {
    const res = await backend.resetShortcuts(null);
    showHotkeyRegistered(res.hotkeyRegistered);
    status.textContent = res.error ?? 'すべて既定に戻しました';
  } catch (e) {
    status.textContent = `保存できませんでした: ${String(e)}`;
  }
});

// 読み上げ: キーの欄がどの操作のものか
for (const r of rows) r.keys.setAttribute('aria-labelledby', `label-${r.id}`);

// ウィンドウは隠したまま作られる。最初の描画が終わってから見せる（ちらつき対策）
void startHiddenWindow({
  async load() {
    await Promise.all([
      backend.on('settings-changed', render),
      backend.on('hotkey-status', (s) => showHotkeyRegistered(s.registered)),
      backend.on('vim-config-changed', (cfg) => {
        vimEventSeen = true;
        renderVim(cfg);
      }),
    ]);
    const [settings, hk, vim] = await Promise.all([
      backend.getSettings(),
      backend.hotkeyStatus(),
      backend.vimConfig(),
    ]);
    render(settings);
    showHotkeyRegistered(hk.registered);
    // 取っている間に知らせが届いていれば、そちらが新しい
    if (!vimEventSeen) renderVim(vim);
  },
  reveal() {
    void document.body.offsetHeight;
    delete document.documentElement.dataset.loading;
  },
  ready: () => backend.shortcutsReady(),
  onError(e) {
    status.textContent = `設定を読み込めませんでした: ${String(e)}`;
  },
});
