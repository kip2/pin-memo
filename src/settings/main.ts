// 設定ウィンドウの組み立て（F-013）。検証は settingsForm.ts、最終的な検証と保存は接続層（core）。
// 値を変えるとすぐに保存して反映する（「保存」ボタンは置かない）。
import { type AppearanceMode, resolveScheme } from '../lib/appearance';
import {
  chooseFontColorOption,
  displayedFg,
  FONT_COLOR_CUSTOM,
  FONT_COLOR_PRESETS,
  FONT_COLOR_THEME,
  fontColorSelection,
  formFontColor,
  lowContrastBackgrounds,
  lowContrastMessage,
} from '../lib/fontColor';
import { detectPlatform, hotkeyLabel } from '../lib/hotkeyLabel';
import { tauriBackend } from '../lib/ipc';
import type { Settings } from '../lib/settings';
import {
  type FormField,
  type FormValues,
  parseForm,
  renderTextField,
  toFormValues,
} from '../lib/settingsForm';
import { startSettingsWindow } from '../lib/settingsStartup';
import { createSettingsSync } from '../lib/settingsSync';
import { segmented, swatches, switchInput } from '../lib/settingsWidgets';
import {
  findTheme,
  hasBothSchemes,
  OPACITY_MAX,
  OPACITY_MIN,
  paletteFor,
  THEMES,
} from '../lib/themes';
import {
  CONFLICT_HELP,
  conflictLabel,
  skippedLine,
  type VimConfig,
  vimrcNotice,
} from '../lib/vimConfig';

const backend = tauriBackend();
const platform = detectPlatform(navigator.userAgent);
const root = document.getElementById('settings-root') as HTMLElement;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

/**
 * 項目の 1 行（案 B のリストの 1 行。Q-024）。左に名前、右に部品。注意・エラーは下に出す。
 * labelFor が false のときは <label for> の代わりに id 付きの名前を置く（ラジオボタンの組など）。
 */
function field(
  id: string,
  labelText: string,
  control: HTMLElement,
  extra: HTMLElement[] = [],
  labelFor = true,
) {
  const error = el('p', { className: 'field__error', id: `${id}-error`, hidden: true });
  error.setAttribute('role', 'alert');
  const label = labelFor
    ? el('label', { htmlFor: id, className: 'field__label' }, labelText)
    : el('span', { id: `${id}-label`, className: 'field__label' }, labelText);
  const notes = extra.filter((e) => e.classList.contains('field__note'));
  const inline = extra.filter((e) => !e.classList.contains('field__note'));
  const row = el(
    'div',
    { className: 'field' },
    label,
    el('div', { className: 'field__control' }, control, ...inline),
    ...notes,
    error,
  );
  return { row, error };
}

/** まとまり（「見た目」など）。見出しと、区切り線の並ぶリスト。 */
function group(title: string, ...rows: HTMLElement[]) {
  const id = `group-${title}`;
  return el(
    'section',
    { className: 'group' },
    el('h2', { className: 'group__title', id }, title),
    el('div', { className: 'group__list' }, ...rows),
  );
}

// ---- 部品 ----
const theme = el('select', { id: 'theme' });
for (const group of ['simple', 'popular'] as const) {
  const og = el('optgroup', { label: group === 'simple' ? 'シンプルな色' : '人気のテーマ' });
  for (const t of THEMES.filter((x) => x.group === group)) {
    og.append(el('option', { value: t.id }, t.name));
  }
  theme.append(og);
}
const themeNote = el('p', { className: 'field__note', id: 'theme-note', hidden: true });

const osDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

// メモの色のうち、シンプルな 10 色は丸い色見本でも選べる（Q-024）
const SIMPLE_THEMES = THEMES.filter((t) => t.group === 'simple');
/** 色見本の色: 今の表示モード（「システム」なら OS）での、各テーマの背景の色 */
function swatchColors(mode: AppearanceMode): Record<string, string> {
  return Object.fromEntries(
    SIMPLE_THEMES.map((t) => [
      t.id,
      paletteFor(t, resolveScheme(mode, osDarkQuery.matches, t).scheme).bg,
    ]),
  );
}
const themeSwatches = swatches(
  'theme-swatches',
  'theme-swatches-label',
  SIMPLE_THEMES.map((t) => ({ value: t.id, name: t.name, color: '#ffffff' })),
);

// 表示モード（F-014）: 3 つの切り替えボタン
const appearance = segmented('appearance', 'appearance-label', [
  { value: 'system', label: 'システム' },
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
]);

// 文字の色（F-016）: テーマに合わせる・既定の色・自由に選ぶ
const fontColor = el('select', { id: 'font-color' });
fontColor.append(el('option', { value: FONT_COLOR_THEME }, 'テーマに合わせる'));
const presetGroup = el('optgroup', { label: '既定の色' });
for (const p of FONT_COLOR_PRESETS) presetGroup.append(el('option', { value: p.hex }, p.name));
fontColor.append(presetGroup, el('option', { value: FONT_COLOR_CUSTOM }, '自由に選ぶ'));
const fontColorPicker = el('input', { id: 'font-color-custom', type: 'color', title: '色を選ぶ' });
fontColorPicker.setAttribute('aria-label', '文字の色を自由に選ぶ');
const fontColorNote = el('p', { className: 'field__note', id: 'font-color-note', hidden: true });

// ショートカットキー（Q-030）: 今の表示・非表示のキーを見せるだけ。変えるのは別のウィンドウ
const hotkey = el('kbd', { className: 'keys', id: 'hotkey' });
hotkey.title = 'メモの表示・非表示のキー（どこからでも効く）';
const openShortcuts = el(
  'button',
  { type: 'button', id: 'open-shortcuts', className: 'btn' },
  '変更…',
);
const hotkeyNote = el('p', { className: 'field__note', id: 'hotkey-note', hidden: true });
const shortcutsNote = el(
  'p',
  { className: 'field__note', id: 'shortcuts-note' },
  'メモの表示・非表示のキーと、メモの中で効くキー（文字の大きさ・透明度・日付の入力など）を変えられます',
);
let hotkeyValue = '';

const saveDir = el('output', { id: 'save-dir', className: 'path' });
const chooseDir = el('button', { type: 'button', id: 'choose-dir', className: 'btn' }, '変更…');

const fontSize = el('input', { id: 'font-size', type: 'number', min: '10', max: '32', step: '1' });
const fontFamily = el('input', { id: 'font-family', type: 'text', placeholder: 'system' });
const opacity = el('input', {
  id: 'opacity',
  type: 'range',
  min: String(OPACITY_MIN),
  max: String(OPACITY_MAX),
  step: '1',
});
const opacityOut = el('output', { id: 'opacity-value' });
opacityOut.htmlFor.add('opacity');
const autostart = switchInput('autostart');

// Vim モード（実験。Q-036）: スイッチ、vimrc の場所と「ファイルを選ぶ…」「既定に戻す」「読み直す」、
// キーのぶつかり（赤）と飛ばした行の一覧
const vimModeInput = switchInput('vim-mode');
const vimNote = el(
  'p',
  { className: 'field__note', id: 'vim-note' },
  '実験中の機能です。本文を Vim のキーで編集します。挿入以外のモードでは文字を入力できません（日本語入力が入っていても入りません）',
);
const vimrcPath = el('output', { id: 'vimrc-path', className: 'path' });
const chooseVimrc = el(
  'button',
  { type: 'button', id: 'choose-vimrc', className: 'btn' },
  'ファイルを選ぶ…',
);
const resetVimrc = el(
  'button',
  { type: 'button', id: 'reset-vimrc', className: 'btn' },
  '既定に戻す',
);
const reloadVimrc = el(
  'button',
  { type: 'button', id: 'reload-vimrc', className: 'btn' },
  '読み直す',
);
const vimrcNote = el('p', { className: 'field__note', id: 'vimrc-note' });
const vimConflicts = el('div', {
  className: 'field__note vim-list vim-list--danger',
  id: 'vim-conflicts',
  hidden: true,
});
vimConflicts.setAttribute('role', 'alert');
const vimSkipped = el('div', {
  className: 'field__note vim-list',
  id: 'vim-skipped',
  hidden: true,
});
const status = el('p', { className: 'status', id: 'status' });
status.setAttribute('role', 'status');

const fields: Record<FormField, ReturnType<typeof field>> = {
  theme: field('theme', 'メモの色', theme, [themeNote]),
  appearance: field('appearance', '表示モード', appearance.root, [], false),
  fontColor: field('font-color', '文字の色', fontColor, [fontColorPicker, fontColorNote]),
  hotkey: field(
    'hotkey',
    'ショートカットキー',
    hotkey,
    [openShortcuts, shortcutsNote, hotkeyNote],
    false,
  ),
  fontSize: field('font-size', '大きさ', fontSize, [el('span', { className: 'unit' }, 'px')]),
  fontFamily: field('font-family', 'フォント', fontFamily),
  opacity: field('opacity', '透明度', opacity, [opacityOut]),
  autostart: field('autostart', 'Windows の起動時に起動する', autostart),
  vimMode: field('vim-mode', 'Vim モード', vimModeInput, [vimNote]),
};
const vimrcField = field('vimrc-path', 'vimrc', vimrcPath, [
  chooseVimrc,
  resetVimrc,
  reloadVimrc,
  vimrcNote,
  vimConflicts,
  vimSkipped,
]);
vimrcField.row.classList.add('field--stack');
const dirField = field('save-dir', '保存先', saveDir, [chooseDir]);
dirField.row.classList.add('field--stack');
const swatchRow = el(
  'div',
  { className: 'field field--swatches' },
  el('span', { id: 'theme-swatches-label', className: 'visually-hidden' }, 'シンプルな色'),
  themeSwatches.root,
);

root.append(
  el('h1', {}, '設定'),
  group(
    '見た目',
    fields.theme.row,
    swatchRow,
    fields.appearance.row,
    fields.fontColor.row,
    fields.opacity.row,
  ),
  group('文字', fields.fontSize.row, fields.fontFamily.row),
  group('ショートカットキー', fields.hotkey.row),
  group('保存・起動', dirField.row, fields.autostart.row),
  group('Vim モード（実験）', fields.vimMode.row, vimrcField.row),
  el('p', { className: 'hint' }, '変更はすぐに保存されます'),
  status,
);

// ---- 表示 ----
/** 接続層の設定と、送ったがまだ知らせで確かめていない値（古い知らせで欄を巻き戻さない。Q-029） */
const sync = createSettingsSync();
/** 利用者が「自由に選ぶ」を選んだまま（再描画で既定の色などに戻さない） */
let keepCustom = false;
/** 文字の欄に最後に描いた値（編集したかどうかを見分ける。Q-029） */
const lastRendered = { fontSize: '', fontFamily: '' };

const savedFontColor = () => sync.view()?.fontColor ?? FONT_COLOR_THEME;

function readFontColor(): string {
  return formFontColor(fontColor.value, fontColorPicker.value);
}

/** 今メモに出ている文字の色（フォームのテーマ・表示モードと OS の状態から） */
function currentDisplayedFg(fc: string): string {
  return displayedFg(
    findTheme(theme.value),
    appearance.value as AppearanceMode,
    osDarkQuery.matches,
    fc,
  );
}

function showFontColorNote() {
  const msg = lowContrastMessage(
    lowContrastBackgrounds(
      readFontColor(),
      findTheme(theme.value),
      appearance.value as AppearanceMode,
    ),
  );
  fontColorNote.hidden = msg === null;
  fontColorNote.textContent = msg ?? '';
}

function readValues(): FormValues {
  return {
    theme: theme.value,
    appearance: appearance.value,
    hotkey: hotkeyValue,
    fontSize: fontSize.value,
    fontFamily: fontFamily.value,
    fontColor: readFontColor(),
    opacity: opacity.value,
    autostart: autostart.checked,
    vimMode: vimModeInput.checked,
  };
}

/** 色見本の選択と色を、フォームのメモの色・表示モードに合わせる */
function showSwatches() {
  themeSwatches.value = theme.value;
  themeSwatches.setColors(swatchColors(appearance.value as AppearanceMode));
}

function showThemeNote() {
  const t = findTheme(theme.value);
  const only = t.variants.dark ? 'ダーク' : 'ライト';
  themeNote.hidden = hasBothSchemes(t);
  themeNote.textContent = `このテーマは${only}だけです（表示モードにかかわらず${only}で表示します）`;
}

/** 文字の欄を描き直す。編集中（フォーカスがあり、最後に描いた値から変えた）なら入力を残す */
function renderText(input: HTMLInputElement, key: keyof typeof lastRendered, next: string) {
  const r = renderTextField(next, input.value, lastRendered[key], document.activeElement === input);
  input.value = r.value;
  lastRendered[key] = r.rendered;
}

/** s は画面に出す設定（sync.receive / sync.view の値） */
function render(s: Settings) {
  const v = toFormValues(s);
  theme.value = v.theme;
  appearance.value = v.appearance;
  fontColor.value = fontColorSelection(v.fontColor, keepCustom);
  // 色の選択欄は、今メモに出ている文字の色
  fontColorPicker.value = currentDisplayedFg(v.fontColor);
  hotkeyValue = v.hotkey;
  hotkey.textContent = hotkeyLabel(v.hotkey, platform);
  // 編集中の文字の欄は描き直さない（前の保存の知らせが入力のあとに届くと、入力が消えるため）。
  // フォーカスがあっても編集していなければ、外からの変更（メモの側のキーなど）を入れる
  renderText(fontSize, 'fontSize', v.fontSize);
  renderText(fontFamily, 'fontFamily', v.fontFamily === 'system' ? '' : v.fontFamily);
  opacity.value = v.opacity;
  opacityOut.value = `${v.opacity}%`;
  autostart.checked = v.autostart;
  vimModeInput.checked = v.vimMode;
  saveDir.value = s.saveDir ?? '既定（アプリのデータフォルダ）';
  showThemeNote();
  showSwatches();
  showFontColorNote();
}

function showErrors(errors: Partial<Record<FormField, string>>) {
  for (const [k, f] of Object.entries(fields) as [FormField, ReturnType<typeof field>][]) {
    const msg = errors[k];
    f.error.hidden = msg === undefined;
    f.error.textContent = msg ?? '';
  }
}

function showHotkeyRegistered(registered: boolean) {
  hotkeyNote.hidden = registered;
  hotkeyNote.textContent =
    'キーを登録できませんでした。ほかのアプリが使っているかもしれません。別のキーを選んでください';
}

async function submit() {
  const shown = sync.view();
  if (!shown) return;
  opacityOut.value = `${opacity.value}%`;
  showThemeNote();
  showSwatches();
  showFontColorNote();
  const r = parseForm(readValues(), shown);
  if ('errors' in r) {
    showErrors(r.errors);
    return;
  }
  showErrors({});
  // 変えた項目だけを変えてもらう（ほかの項目を、画面の古い値で上書きしない）
  const sent = sync.send(r.ok);
  if (sent === null) return;
  try {
    const res = await backend.updateSettings(sent.payload, sent.changed);
    sync.settled(sent.seq, res.settings);
    showHotkeyRegistered(res.hotkeyRegistered);
    status.textContent = res.errors.length > 0 ? res.errors.join(' / ') : '保存しました';
  } catch (e) {
    sync.failed(sent.seq);
    const v = sync.view();
    if (v) render(v);
    status.textContent = `保存できませんでした: ${String(e)}`;
  }
}

/** Vim モードの状態を出す（vimrc の場所・読めなかった理由・ぶつかり・飛ばした行。Q-036） */
function renderVim(cfg: VimConfig) {
  vimrcPath.value = cfg.defaultPath ? `${cfg.path}（既定）` : cfg.path;
  resetVimrc.disabled = cfg.defaultPath;
  reloadVimrc.disabled = !cfg.enabled;
  const notice = vimrcNotice(cfg);
  if (!cfg.enabled) {
    vimrcNote.textContent =
      'Vim モードを入れると読みます。map 系・let mapleader・一部の set を読み、読めない行は飛ばしてここに出します';
  } else if (cfg.error !== null) {
    vimrcNote.textContent = cfg.error;
  } else if (cfg.result === null) {
    vimrcNote.textContent =
      'ファイルがありません（割り当てはありません）。作ってから「読み直す」を押してください';
  } else {
    const n = cfg.result.mappings.length + cfg.result.options.length;
    vimrcNote.textContent = notice?.text ?? `読みました（${n} 件）`;
  }
  vimrcNote.classList.toggle('field__error', cfg.enabled && cfg.error !== null);
  vimConflicts.hidden = !cfg.enabled || cfg.conflicts.length === 0;
  vimConflicts.replaceChildren(
    el('p', { className: 'vim-list__title' }, 'メモのキーと Vim のキーがぶつかっています'),
    el('ul', {}, ...cfg.conflicts.map((c) => el('li', {}, conflictLabel(c, platform)))),
    el('p', { className: 'vim-list__help' }, CONFLICT_HELP),
  );
  const skipped = cfg.enabled ? (cfg.result?.skipped ?? []) : [];
  vimSkipped.hidden = skipped.length === 0;
  vimSkipped.replaceChildren(
    el('p', { className: 'vim-list__title' }, `読めずに飛ばした行（${skipped.length} 行）`),
    el('ul', {}, ...skipped.map((x) => el('li', {}, skippedLine(x)))),
  );
}

/** vim-config-changed を受けたか（起動のときに取った古い状態で上書きしないため） */
let vimEventSeen = false;

async function vimAction(run: () => Promise<VimConfig | null>, done: string) {
  try {
    // 描き直しは vim-config-changed で行う（ほかの変更と前後しても、新しい方が残る）
    const cfg = await run();
    if (cfg !== null) status.textContent = done;
  } catch (e) {
    status.textContent = `vimrc を変えられませんでした: ${String(e)}`;
  }
}

chooseVimrc.addEventListener('click', () =>
  vimAction(() => backend.chooseVimrc(), 'vimrc の場所を変えました'),
);
resetVimrc.addEventListener('click', () =>
  vimAction(() => backend.resetVimrcPath(), 'vimrc の場所を既定に戻しました'),
);
reloadVimrc.addEventListener('click', () =>
  vimAction(() => backend.reloadVimrc(), 'vimrc を読み直しました'),
);

// ---- 入力 ----
for (const c of [theme, fontSize, fontFamily, autostart, vimModeInput]) {
  c.addEventListener('change', () => void submit());
}
appearance.onChange(() => void submit());
themeSwatches.onChange((id) => {
  theme.value = id;
  void submit();
});
osDarkQuery.addEventListener('change', showSwatches);
// 次の文字の色の欄の手順（change と render）は、tests/fontColor.test.ts の settingsWindow と
// 同じ手順。片方を変えたら、もう片方も合わせる（性質テストが本物の手順を確かめられなくなるため）
fontColor.addEventListener('change', () => {
  const c = chooseFontColorOption(fontColor.value, currentDisplayedFg(savedFontColor()));
  keepCustom = c.keepCustom;
  if (c.picker !== null) fontColorPicker.value = c.picker;
  // 「自由に選ぶ」は今の文字の色をすぐ保存する（テーマ・表示モードに追随させない。Q-029）
  if (c.save !== null) void submit();
});
const onPicker = () => {
  keepCustom = true;
  fontColor.value = FONT_COLOR_CUSTOM;
};
fontColorPicker.addEventListener('input', () => {
  onPicker();
  showFontColorNote();
});
fontColorPicker.addEventListener('change', () => {
  onPicker();
  void submit();
});
opacity.addEventListener('input', () => {
  opacityOut.value = `${opacity.value}%`;
});
opacity.addEventListener('change', () => void submit());

openShortcuts.addEventListener('click', async () => {
  try {
    await backend.openShortcuts();
  } catch (e) {
    status.textContent = `ショートカットキーのウィンドウを開けませんでした: ${String(e)}`;
  }
});

chooseDir.addEventListener('click', async () => {
  try {
    const dir = await backend.chooseSaveDir();
    if (dir !== null) {
      saveDir.value = dir;
      status.textContent = '保存先を変えました';
    }
  } catch (e) {
    status.textContent = `保存先を変えられませんでした: ${String(e)}`;
  }
});

// ウィンドウは隠したまま作られる。最初の描画が終わってから見せる（ちらつき対策。Q-029）
void startSettingsWindow({
  async load() {
    await Promise.all([
      backend.on('settings-changed', (s) => render(sync.receive(s))),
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
    render(sync.receive(settings));
    showHotkeyRegistered(hk.registered);
    if (!vimEventSeen) renderVim(vim);
  },
  reveal() {
    // 描画後の値でスタイルを計算させてから、アニメーションを止める印を外す
    void document.body.offsetHeight;
    delete document.documentElement.dataset.loading;
  },
  ready: () => backend.settingsReady(),
  onError(e) {
    status.textContent = `設定を読み込めませんでした: ${String(e)}`;
  },
});
