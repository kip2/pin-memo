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

export interface Scene {
  settings: Settings;
  text: string;
  /** 本文にフォーカスを残すか（false なら起動のあとで外す） */
  focus: boolean;
  notice: NoticeKind;
  /**
   * 起動のあとで設定画面で行う操作（sceneHooks.ts）。`font:<値>`（文字の色の選択欄）・
   * `theme:<ID>`（メモの色）・`mode:<system|light|dark>`（表示モード）を順に行う。
   */
  steps: string[];
}

const APPEARANCES = ['system', 'light', 'dark'] as const;
const NOTICES: readonly NoticeKind[] = ['none', 'hotkey', 'load', 'save'];

/**
 * 引数: theme（テーマの ID）・appearance（system / light / dark）・fontColor（theme か #rrggbb）・
 * fontSize・text（本文）・focus（1 / 0）・notice（none / hotkey / load / save）・
 * steps（設定画面での操作。カンマ区切り）。
 */
export function readScene(search: string): Scene {
  const p = new URLSearchParams(search);
  const appearance = APPEARANCES.find((a) => a === p.get('appearance')) ?? 'light';
  const fontSize = Number(p.get('fontSize') ?? DEFAULT_SETTINGS.fontSize);
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    theme: p.get('theme') ?? DEFAULT_SETTINGS.theme,
    appearance,
    fontColor: p.get('fontColor') ?? DEFAULT_SETTINGS.fontColor,
    fontSize: Number.isFinite(fontSize) ? fontSize : DEFAULT_SETTINGS.fontSize,
  };
  return {
    settings,
    text: p.get('text') ?? SAMPLE_TEXT,
    focus: p.get('focus') !== '0',
    notice: NOTICES.find((n) => n === p.get('notice')) ?? 'none',
    steps: (p.get('steps') ?? '').split(',').filter((x) => x !== ''),
  };
}

export const scene: Scene = readScene(window.location.search);
