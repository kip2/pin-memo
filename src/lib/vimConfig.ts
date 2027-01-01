// Vim モード（実験。F-020〜F-023。Q-036、詳細設計 9 章）の、画面の決めごと。
// vimrc の解釈とぶつかりの判定は core（vimrc.rs・vim_keys.rs）。ここは結果の形と、
// 知らせの文・Vim の API の呼び出し・CodeMirror の設定に直すところだけ（DOM にも CodeMirror にも触らない）。
import { hotkeyLabel, type Platform } from './hotkeyLabel';
import { type MemoShortcut, memoShortcutLabel } from './memoShortcuts';

/** 割り当てを効かせるモード。null は map と同じ（ノーマル・ビジュアル・オペレーター待ち） */
export type VimContext = 'normal' | 'visual' | 'insert' | 'operatorPending';

export interface VimMapping {
  line: number;
  kind: 'map' | 'unmap' | 'mapclear';
  context: VimContext | null;
  lhs: string;
  rhs: string;
  noremap: boolean;
}

export interface VimOption {
  line: number;
  name: string;
  value: boolean | number | string;
}

export interface VimSkipped {
  line: number;
  text: string;
  reason: string;
}

/** vimrc を読んだ結果（core の VimrcResult と同じ形） */
export interface VimrcResult {
  leader: string;
  mappings: VimMapping[];
  options: VimOption[];
  skipped: VimSkipped[];
}

/** メモのキーと Vim のキーのぶつかり */
export interface VimConflict {
  /** メモの操作の ID */
  action: string;
  /** メモのキー（設定に保存してある形） */
  keys: string;
}

/** Vim モードの状態（コマンド vim_config・知らせ vim-config-changed） */
export interface VimConfig {
  enabled: boolean;
  path: string;
  /** 既定の場所（設定フォルダの vimrc）か */
  defaultPath: boolean;
  result: VimrcResult | null;
  /** 読めなかった理由（ファイルが無いときは null） */
  error: string | null;
  conflicts: VimConflict[];
}

/** ステータスバー・設定画面に出す知らせ（text は短く、title に全部） */
export interface VimNotice {
  text: string;
  title: string;
}

/** ステータスバーのモードの表示（@replit/codemirror-vim の vim-mode-change の mode・subMode から） */
export function vimModeLabel(mode: string, subMode?: string): string {
  switch (mode) {
    case 'insert':
      return 'INSERT';
    case 'replace':
      return 'REPLACE';
    case 'visual':
      if (subMode === 'linewise') return 'V-LINE';
      if (subMode === 'blockwise') return 'V-BLOCK';
      return 'VISUAL';
    default:
      return 'NORMAL';
  }
}

/** 「Esc（メモを隠す）」の形 */
export function conflictLabel(c: VimConflict, platform: Platform): string {
  const label = memoShortcutLabel(c.action) ?? c.action;
  return `${hotkeyLabel(c.keys, platform)}（${label}）`;
}

export const CONFLICT_HELP =
  'Vim が優先されます。ショートカットキーのウィンドウでメモのキーを変えるか、vimrc で Vim の側を外してください';

/**
 * ぶつかりの知らせ（ステータスバーに赤く出す。F-023）。ぶつかりが無ければ null。
 * 2 件以上なら「ほか N 件」を付け、説明（title）に全部を 1 行ずつ並べる。
 */
export function conflictNotice(
  conflicts: readonly VimConflict[],
  platform: Platform,
): VimNotice | null {
  const [first, ...rest] = conflicts;
  if (first === undefined) return null;
  const more = rest.length > 0 ? ` ほか ${rest.length} 件` : '';
  return {
    text: `ぶつかり: ${conflictLabel(first, platform)}${more}`,
    title: [
      'メモのキーと Vim のキーがぶつかっています',
      ...conflicts.map((c) => conflictLabel(c, platform)),
      CONFLICT_HELP,
    ].join('\n'),
  };
}

/** ステータスバーの説明（title）に並べる、飛ばした行の数 */
export const SKIPPED_TITLE_MAX = 5;

/** 飛ばした行の 1 行の説明（「3 行目: Plug 'x' — 理由」） */
export function skippedLine(s: VimSkipped): string {
  return `${s.line} 行目: ${s.text} — ${s.reason}`;
}

/**
 * vimrc の知らせ（F-021）。読めなかったときはその理由、飛ばした行があれば「vimrc: N 行を飛ばしました」。
 * どちらも無ければ null。Vim モードを切っているときも null。
 */
export function vimrcNotice(cfg: VimConfig | null): VimNotice | null {
  if (cfg === null || !cfg.enabled) return null;
  if (cfg.error !== null) return { text: cfg.error, title: `${cfg.error}\n${cfg.path}` };
  const skipped = cfg.result?.skipped ?? [];
  if (skipped.length === 0) return null;
  const shown = skipped.slice(0, SKIPPED_TITLE_MAX).map(skippedLine);
  const rest = skipped.length - shown.length;
  return {
    text: `vimrc: ${skipped.length} 行を飛ばしました`,
    title: [...shown, ...(rest > 0 ? [`ほか ${rest} 行（設定画面で全部を見られます）`] : [])].join(
      '\n',
    ),
  };
}

/** Vim モードのとき、メモの操作をせず Vim に任せるキー（ぶつかっている操作）。切っていれば空 */
export function vimOwnedActions(cfg: VimConfig | null): ReadonlySet<MemoShortcut> {
  if (cfg === null || !cfg.enabled) return new Set();
  return new Set(cfg.conflicts.map((c) => c.action as MemoShortcut));
}

/** Vim の API の呼び出し（@replit/codemirror-vim の Vim.map・noremap・unmap・mapclear） */
export type VimCall =
  | { fn: 'map' | 'noremap'; lhs: string; rhs: string; ctx: VimContext | undefined }
  | { fn: 'unmap'; lhs: string; ctx: VimContext | undefined }
  | { fn: 'mapclear'; ctx: VimContext | undefined };

/** 読んだ割り当てを、書いた順に Vim の API の呼び出しにする */
export function vimCalls(result: VimrcResult | null): VimCall[] {
  return (result?.mappings ?? []).map((m): VimCall => {
    const ctx = m.context ?? undefined;
    if (m.kind === 'unmap') return { fn: 'unmap', lhs: m.lhs, ctx };
    if (m.kind === 'mapclear') return { fn: 'mapclear', ctx };
    return { fn: m.noremap ? 'noremap' : 'map', lhs: m.lhs, rhs: m.rhs, ctx };
  });
}

/** set から決まる CodeMirror と Vim の設定（書かれていない項目は null。後の行が勝つ） */
export interface VimEditorSettings {
  /** タブの幅（tabstop） */
  tabSize: number | null;
  /** 字下げの単位（shiftwidth・expandtab から。"\t" か空白） */
  indentUnit: string | null;
  /** gq で折り返す幅（textwidth） */
  textwidth: number | null;
  /** ヤンク・削除・貼り付けを OS のクリップボードとつなぐか（clipboard=unnamed / unnamedplus） */
  clipboard: boolean;
}

function lastValue(options: readonly VimOption[], name: string): VimOption['value'] | undefined {
  let v: VimOption['value'] | undefined;
  for (const o of options) if (o.name === name) v = o.value;
  return v;
}

/** set clipboard を順に当てる（"unnamed" はつなぐ、"" はつながない、"keep" は前のまま。core の vimrc.rs） */
function clipboardOn(options: readonly VimOption[]): boolean {
  let on = false;
  for (const o of options) {
    if (o.name !== 'clipboard' || o.value === 'keep') continue;
    on = o.value === 'unnamed';
  }
  return on;
}

export function editorSettings(result: VimrcResult | null): VimEditorSettings {
  const options = result?.options ?? [];
  const num = (name: string) => {
    const v = lastValue(options, name);
    return typeof v === 'number' ? v : null;
  };
  const ts = num('tabstop');
  const sw = num('shiftwidth');
  const et = lastValue(options, 'expandtab');
  let indentUnit: string | null = null;
  if (ts !== null || sw !== null || typeof et === 'boolean') {
    // shiftwidth=0 は tabstop と同じ幅（Vim と同じ）。どちらも無ければ CodeMirror の既定の 2
    const width = sw !== null && sw > 0 ? sw : (ts ?? 2);
    indentUnit = et === false ? '\t' : ' '.repeat(width);
  }
  return {
    tabSize: ts,
    indentUnit,
    textwidth: num('textwidth'),
    clipboard: clipboardOn(options),
  };
}

/**
 * 挿入以外のモードで、本文の変更を捨てるか（F-022。IME の文字・貼り付け・ドロップを含む）。
 * 挿入以外のモードでは本文を contenteditable にしないので、ふつうは文字が入ってこない。これは
 * その外から来る変更（切り替えの間に届いた入力など）を止める関所（詳細設計 9.5）。
 * - 捨てるのは、ブラウザの入力から来た変更だけ: 打った文字（input.type）、貼り付け（input.paste）、
 *   ドロップ（input.drop・本文の中での移動 move.drop）、削除・切り取り（delete.*）、IME の変換中の文字（composing の間の input.type.compose）。
 * - Vim のコマンドの変更（x・p など。@replit/codemirror-vim は input.type.compose を付ける）、
 *   元に戻す・やり直し、pin-memo が入れる文字（日付など。allowed）は通す。
 */
export function blocksChange(state: {
  insertMode: boolean;
  /** IME の変換の途中か（compositionstart から compositionend まで） */
  composing: boolean;
  allowed: boolean;
  userEvents: readonly string[];
}): boolean {
  if (state.insertMode || state.allowed) return false;
  return state.userEvents.some(
    (e) =>
      e === 'input.type' ||
      e.startsWith('input.paste') ||
      e.startsWith('input.drop') ||
      e.startsWith('move') ||
      e.startsWith('delete') ||
      (state.composing && e.startsWith('input.type.compose')),
  );
}
