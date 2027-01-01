// スクリーンショット用のプレビュー（開発用。配るアプリには入れない。Q-026）。
// URL の引数から「場面」を読む。偽の Tauri API（fakeCore.ts・fakeEvent.ts）と sceneHooks.ts が使う。
import { DEFAULT_SETTINGS, type Settings } from '../../src/lib/settings';

export const SAMPLE_TEXT = [
  '買い物: 牛乳、卵、パン',
  '15:00 打ち合わせ（資料を印刷）',
  '',
  'TODO',
  '- 請求書を送る',
  '- pin-memo のスクショを確かめる',
].join('\n');

export type NoticeKind = 'none' | 'hotkey' | 'load' | 'save';

/** 長い本文の見本（Q-027）。n 行 */
export function longText(lines: number): string {
  return Array.from(
    { length: lines },
    (_, i) => `${i + 1} 行目: 長いメモのスクロールを確かめるための行です。`,
  ).join('\n');
}

export interface Scene {
  settings: Settings;
  text: string;
  /** 本文にフォーカスを残すか（false なら起動のあとで外す） */
  focus: boolean;
  notice: NoticeKind;
  /** ショートカットキーのウィンドウ: 入力モードにする行の ID（Q-030） */
  capture: string | null;
  /** 入力モードで押すキー（`Ctrl+Alt+T` の形。修飾キーだけなら `Ctrl+` のように + で終える） */
  press: string | null;
  /**
   * 起動のあとで設定画面で行う操作（sceneHooks.ts）。`font:<値>`（文字の色の選択欄）・
   * `theme:<ID>`（メモの色）・`mode:<system|light|dark>`（表示モード）を順に行う。
   */
  steps: string[];
  /** 起動のあと本文を打ったことにする（「保存中…」などの場面） */
  type: boolean;
  /** hang なら保存の要求に返事をしない（「保存中…」のまま） */
  save: 'ok' | 'hang';
  /** 本文のスクロールの位置（top / end） */
  scroll: 'top' | 'end';
  /** Vim モードの vimrc の見本（none: ファイルなし / sample: 読めない行あり / error: 読めない。Q-036） */
  vimrc: 'none' | 'sample' | 'error';
  /** Vim モードで起動のあとに送るキー（i なら挿入モード） */
  vimKeys: string;
}

const APPEARANCES = ['system', 'light', 'dark'] as const;
const NOTICES: readonly NoticeKind[] = ['none', 'hotkey', 'load', 'save'];

/**
 * 引数: theme（テーマの ID）・appearance（system / light / dark）・fontColor（theme か #rrggbb）・
 * fontSize・text（本文）・lines（本文を n 行の見本にする）・focus（1 / 0）・
 * notice（none / hotkey / load / save）・type（1 なら起動のあと打ったことにする）・
 * save（ok / hang）・scroll（top / end）・steps（設定画面での操作。カンマ区切り）・
 * onTop（1 / 0。常に最前面か。既定は 1。Q-028）・
 * capture（ショートカットキーのウィンドウで入力モードにする行の ID）・press（そのとき押すキー）・
 * vim（1 なら Vim モード。Q-036）・vimrc（none / sample / error）・vimKeys（起動のあと Vim に送るキー）・
 * conflicts（many なら「文字を大きく」を Ctrl+R にして、ぶつかりを 2 件にする）。
 */
export function readScene(search: string): Scene {
  const p = new URLSearchParams(search);
  const appearance = APPEARANCES.find((a) => a === p.get('appearance')) ?? 'light';
  const fontSize = Number(p.get('fontSize') ?? DEFAULT_SETTINGS.fontSize);
  const lines = Math.max(0, Math.min(10_000, Number(p.get('lines') ?? 0) || 0));
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    theme: p.get('theme') ?? DEFAULT_SETTINGS.theme,
    appearance,
    fontColor: p.get('fontColor') ?? DEFAULT_SETTINGS.fontColor,
    fontSize: Number.isFinite(fontSize) ? fontSize : DEFAULT_SETTINGS.fontSize,
    alwaysOnTop: p.get('onTop') !== '0',
    vimMode: p.get('vim') === '1',
    shortcuts:
      p.get('conflicts') === 'many'
        ? { ...DEFAULT_SETTINGS.shortcuts, fontLarger: 'Ctrl+R' }
        : DEFAULT_SETTINGS.shortcuts,
  };
  return {
    settings,
    text: p.get('text') ?? (lines > 0 ? longText(lines) : SAMPLE_TEXT),
    focus: p.get('focus') !== '0',
    notice: NOTICES.find((n) => n === p.get('notice')) ?? 'none',
    capture: p.get('capture'),
    press: p.get('press'),
    steps: (p.get('steps') ?? '').split(',').filter((x) => x !== ''),
    type: p.get('type') === '1',
    save: p.get('save') === 'hang' ? 'hang' : 'ok',
    scroll: p.get('scroll') === 'end' ? 'end' : 'top',
    vimrc: p.get('vimrc') === 'sample' ? 'sample' : p.get('vimrc') === 'error' ? 'error' : 'none',
    vimKeys: p.get('vimKeys') ?? '',
  };
}

export const scene: Scene = readScene(window.location.search);
