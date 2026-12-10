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
import { hotkeyFromEvent } from '../lib/hotkeyCapture';
import { detectPlatform, hotkeyLabel } from '../lib/hotkeyLabel';
import { tauriBackend } from '../lib/ipc';
import { MEMO_SHORTCUTS } from '../lib/memoShortcuts';
import type { Settings } from '../lib/settings';
import { type FormField, type FormValues, parseForm, toFormValues } from '../lib/settingsForm';
import { segmented, swatches, switchInput } from '../lib/settingsWidgets';
import {
  findTheme,
  hasBothSchemes,
  OPACITY_MAX,
  OPACITY_MIN,
  paletteFor,
  THEMES,
} from '../lib/themes';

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

// 付箋の色のうち、シンプルな 10 色は丸い色見本でも選べる（Q-024）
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

const hotkey = el('input', {
  id: 'hotkey',
  type: 'text',
  readOnly: true,
  placeholder: 'ここを選んでキーを押す',
});
const hotkeyNote = el('p', { className: 'field__note', id: 'hotkey-note', hidden: true });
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
const status = el('p', { className: 'status', id: 'status' });
status.setAttribute('role', 'status');

const fields: Record<FormField, ReturnType<typeof field>> = {
  theme: field('theme', '付箋の色', theme, [themeNote]),
  appearance: field('appearance', '表示モード', appearance.root, [], false),
  fontColor: field('font-color', '文字の色', fontColor, [fontColorPicker, fontColorNote]),
  hotkey: field('hotkey', '表示・非表示のキー', hotkey, [hotkeyNote]),
  fontSize: field('font-size', '大きさ', fontSize, [el('span', { className: 'unit' }, 'px')]),
  fontFamily: field('font-family', 'フォント', fontFamily),
  opacity: field('opacity', '透明度', opacity, [opacityOut]),
  autostart: field('autostart', 'Windows の起動時に起動する', autostart),
};
const dirField = field('save-dir', '保存先', saveDir, [chooseDir]);
dirField.row.classList.add('field--stack');
const swatchRow = el(
  'div',
  { className: 'field field--swatches' },
  el('span', { id: 'theme-swatches-label', className: 'visually-hidden' }, 'シンプルな色'),
  themeSwatches.root,
);

// ショートカットキー（Q-028）: メモの中だけで効くキー。固定なので一覧を見せるだけ
const shortcutRows = MEMO_SHORTCUTS.map((d) =>
  el(
    'div',
    { className: 'field' },
    el('span', { className: 'field__label' }, d.label),
    el(
      'div',
      { className: 'field__control' },
      el('kbd', { className: 'keys', id: `shortcut-${d.action}` }, hotkeyLabel(d.keys, platform)),
    ),
  ),
);
const shortcutNote = el(
  'div',
  { className: 'field' },
  el(
    'p',
    { className: 'field__note' },
    'メモを選んでいるときに効きます（キーは変えられません）。表示・非表示のキーは「操作・保存・起動」で変えられます',
  ),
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
  group('操作・保存・起動', fields.hotkey.row, dirField.row, fields.autostart.row),
  group('ショートカットキー', ...shortcutRows, shortcutNote),
  el('p', { className: 'hint' }, '変更はすぐに保存されます'),
  status,
);

// ---- 表示 ----
let current: Settings | null = null;
/** 利用者が「自由に選ぶ」を選んだまま（再描画で既定の色などに戻さない） */
let keepCustom = false;
/** 「自由に選ぶ」で、色の選択欄で色を決めた（決めるまでは保存しない） */
let pickerChosen = false;

const savedFontColor = () => current?.fontColor ?? FONT_COLOR_THEME;

function readFontColor(): string {
  return formFontColor(fontColor.value, fontColorPicker.value, pickerChosen, savedFontColor());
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
  };
}

/** 色見本の選択と色を、フォームの付箋の色・表示モードに合わせる */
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

function render(s: Settings) {
  current = s;
  const v = toFormValues(s);
  theme.value = v.theme;
  appearance.value = v.appearance;
  fontColor.value = fontColorSelection(v.fontColor, keepCustom);
  // 色の選択欄の出発点は、今メモに出ている文字の色
  pickerChosen = false;
  fontColorPicker.value = currentDisplayedFg(v.fontColor);
  hotkeyValue = v.hotkey;
  hotkey.value = hotkeyLabel(v.hotkey, platform);
  fontSize.value = v.fontSize;
  fontFamily.value = v.fontFamily === 'system' ? '' : v.fontFamily;
  opacity.value = v.opacity;
  opacityOut.value = `${v.opacity}%`;
  autostart.checked = v.autostart;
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
  if (!current) return;
  opacityOut.value = `${opacity.value}%`;
  showThemeNote();
  showSwatches();
  showFontColorNote();
  const r = parseForm(readValues(), current);
  if ('errors' in r) {
    showErrors(r.errors);
    return;
  }
  showErrors({});
  try {
    const res = await backend.updateSettings(r.ok);
    showHotkeyRegistered(res.hotkeyRegistered);
    status.textContent = res.errors.length > 0 ? res.errors.join(' / ') : '保存しました';
  } catch (e) {
    status.textContent = `保存できませんでした: ${String(e)}`;
  }
}

// ---- 入力 ----
for (const c of [theme, fontSize, fontFamily, autostart]) {
  c.addEventListener('change', () => void submit());
}
appearance.onChange(() => void submit());
themeSwatches.onChange((id) => {
  theme.value = id;
  void submit();
});
osDarkQuery.addEventListener('change', showSwatches);
fontColor.addEventListener('change', () => {
  const c = chooseFontColorOption(fontColor.value, currentDisplayedFg(savedFontColor()));
  keepCustom = c.keepCustom;
  pickerChosen = false;
  if (c.picker !== null) fontColorPicker.value = c.picker;
  // 「自由に選ぶ」を選んだだけでは保存しない（色の選択欄で色を決めたときに保存する）
  if (c.save !== null) void submit();
  else showFontColorNote();
});
const onPicker = () => {
  keepCustom = true;
  pickerChosen = true;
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

hotkey.addEventListener('keydown', (ev) => {
  if (ev.key === 'Tab') return;
  ev.preventDefault();
  const k = hotkeyFromEvent(ev);
  if (k === null) return;
  hotkeyValue = k;
  hotkey.value = hotkeyLabel(k, platform);
  void submit();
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

void (async () => {
  await backend.on('settings-changed', render);
  await backend.on('hotkey-status', (s) => showHotkeyRegistered(s.registered));
  render(await backend.getSettings());
  showHotkeyRegistered((await backend.hotkeyStatus()).registered);
})();
