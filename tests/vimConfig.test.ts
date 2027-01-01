// Vim モード（実験。Q-036）の画面の決めごと: 知らせの文、Vim の API の呼び出し、set の反映、
// 挿入以外のモードで入力を捨てるかの判定。
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  blocksChange,
  CONFLICT_HELP,
  conflictNotice,
  editorSettings,
  SKIPPED_TITLE_MAX,
  type VimConfig,
  type VimrcResult,
  vimCalls,
  vimModeLabel,
  vimOwnedActions,
  vimrcNotice,
} from '../src/lib/vimConfig';

const result = (over: Partial<VimrcResult> = {}): VimrcResult => ({
  leader: '\\',
  mappings: [],
  options: [],
  skipped: [],
  ...over,
});

const config = (over: Partial<VimConfig> = {}): VimConfig => ({
  enabled: true,
  path: '/config/vimrc',
  defaultPath: true,
  result: result(),
  error: null,
  conflicts: [],
  ...over,
});

describe('モードの表示', () => {
  it('Vim のモードを大文字の札にする', () => {
    expect(vimModeLabel('normal')).toBe('NORMAL');
    expect(vimModeLabel('insert')).toBe('INSERT');
    expect(vimModeLabel('replace')).toBe('REPLACE');
    expect(vimModeLabel('visual')).toBe('VISUAL');
    expect(vimModeLabel('visual', 'linewise')).toBe('V-LINE');
    expect(vimModeLabel('visual', 'blockwise')).toBe('V-BLOCK');
    expect(vimModeLabel('unknown')).toBe('NORMAL');
  });
});

describe('キーのぶつかりの知らせ（F-023）', () => {
  it('ぶつかりが無ければ出さない', () => {
    expect(conflictNotice([], 'windows')).toBeNull();
  });

  it('1 件ならキーと操作を出す', () => {
    const n = conflictNotice([{ action: 'hideMemo', keys: 'Esc' }], 'windows');
    expect(n?.text).toBe('ぶつかり: Esc（メモを隠す）');
    expect(n?.title).toBe(
      `メモのキーと Vim のキーがぶつかっています\nEsc（メモを隠す）\n${CONFLICT_HELP}`,
    );
  });

  it('2 件以上なら「ほか N 件」を付け、説明に全部を並べる', () => {
    const n = conflictNotice(
      [
        { action: 'fontLarger', keys: 'Ctrl+R' },
        { action: 'hideMemo', keys: 'Esc' },
        { action: 'unknownAction', keys: 'Ctrl+Alt+Q' },
      ],
      'windows',
    );
    expect(n?.text).toBe('ぶつかり: Ctrl+R（文字を大きく） ほか 2 件');
    expect(n?.title.split('\n')).toEqual([
      'メモのキーと Vim のキーがぶつかっています',
      'Ctrl+R（文字を大きく）',
      'Esc（メモを隠す）',
      'Ctrl+Alt+Q（unknownAction）',
      CONFLICT_HELP,
    ]);
  });

  it('Vim モードのときだけ、ぶつかった操作を Vim に任せる', () => {
    const conflicts = [{ action: 'hideMemo', keys: 'Esc' }];
    expect([...vimOwnedActions(config({ conflicts }))]).toEqual(['hideMemo']);
    expect(vimOwnedActions(config({ enabled: false, conflicts })).size).toBe(0);
    expect(vimOwnedActions(null).size).toBe(0);
  });
});

describe('vimrc の知らせ（F-021）', () => {
  it('切っているとき・飛ばした行が無いときは出さない', () => {
    expect(vimrcNotice(null)).toBeNull();
    expect(vimrcNotice(config({ enabled: false, error: 'x' }))).toBeNull();
    expect(vimrcNotice(config())).toBeNull();
    // ファイルが無い（結果なし・理由なし）ときも出さない
    expect(vimrcNotice(config({ result: null }))).toBeNull();
  });

  it('読めなかったときは理由を出す', () => {
    const n = vimrcNotice(config({ result: null, error: 'vimrc が大きすぎます（256 KB まで）' }));
    expect(n?.text).toBe('vimrc が大きすぎます（256 KB まで）');
    expect(n?.title).toContain('/config/vimrc');
  });

  it('飛ばした行の数を出し、説明に最初の数行と残りの数を並べる', () => {
    const skipped = Array.from({ length: 7 }, (_, i) => ({
      line: i + 1,
      text: `Plug '${i}'`,
      reason: 'pin-memo では使えないコマンドです',
    }));
    const n = vimrcNotice(config({ result: result({ skipped }) }));
    expect(n?.text).toBe('vimrc: 7 行を飛ばしました');
    const lines = n?.title.split('\n') ?? [];
    expect(lines).toHaveLength(SKIPPED_TITLE_MAX + 1);
    expect(lines[0]).toBe("1 行目: Plug '0' — pin-memo では使えないコマンドです");
    expect(lines.at(-1)).toBe('ほか 2 行（設定画面で全部を見られます）');
    const one = vimrcNotice(config({ result: result({ skipped: skipped.slice(0, 1) }) }));
    expect(one?.title.split('\n')).toHaveLength(1);
  });
});

describe('vimrc の割り当てを Vim の API に流す', () => {
  it('書いた順に、種類とモードのとおりに呼ぶ', () => {
    const calls = vimCalls(
      result({
        mappings: [
          { line: 1, kind: 'map', context: 'normal', lhs: 'j', rhs: 'gj', noremap: true },
          { line: 2, kind: 'map', context: null, lhs: 'H', rhs: '^', noremap: false },
          { line: 3, kind: 'unmap', context: 'insert', lhs: 'jk', rhs: '', noremap: false },
          { line: 4, kind: 'mapclear', context: null, lhs: '', rhs: '', noremap: false },
        ],
      }),
    );
    expect(calls).toEqual([
      { fn: 'noremap', lhs: 'j', rhs: 'gj', ctx: 'normal' },
      { fn: 'map', lhs: 'H', rhs: '^', ctx: undefined },
      { fn: 'unmap', lhs: 'jk', ctx: 'insert' },
      { fn: 'mapclear', ctx: undefined },
    ]);
    expect(vimCalls(null)).toEqual([]);
  });
});

describe('set の反映', () => {
  const opt = (line: number, name: string, value: boolean | number | string) => ({
    line,
    name,
    value,
  });

  it('何も書かなければ CodeMirror の既定のまま、クリップボードはつながない', () => {
    expect(editorSettings(null)).toEqual({
      tabSize: null,
      indentUnit: null,
      textwidth: null,
      clipboard: false,
    });
  });

  it('tabstop・shiftwidth・expandtab から字下げを決める（後の行が勝つ）', () => {
    const s = (options: ReturnType<typeof opt>[]) => editorSettings(result({ options }));
    expect(s([opt(1, 'tabstop', 8), opt(2, 'tabstop', 4)])).toMatchObject({
      tabSize: 4,
      indentUnit: '    ',
    });
    expect(s([opt(1, 'shiftwidth', 2), opt(1, 'expandtab', true)]).indentUnit).toBe('  ');
    expect(s([opt(1, 'tabstop', 4), opt(1, 'shiftwidth', 0)]).indentUnit).toBe('    ');
    expect(s([opt(1, 'expandtab', false)]).indentUnit).toBe('\t');
    expect(s([opt(1, 'expandtab', true)]).indentUnit).toBe('  ');
    expect(s([opt(1, 'textwidth', 80)]).textwidth).toBe(80);
  });

  it('clipboard=unnamed（unnamedplus を含む。core が unnamed にそろえる）のときだけつなぐ', () => {
    const s = (v: string[]) =>
      editorSettings(result({ options: v.map((x, i) => opt(i + 1, 'clipboard', x)) })).clipboard;
    expect(s(['unnamed'])).toBe(true);
    expect(s(['unnamed', ''])).toBe(false);
    expect(s([''])).toBe(false);
    expect(s([])).toBe(false);
    // += で unnamed を含まない（keep）は前のまま。-= unnamed（""）は切る
    expect(s(['unnamed', 'keep'])).toBe(true);
    expect(s(['keep'])).toBe(false);
  });
});

describe('挿入以外のモードで入力を捨てる（F-022）', () => {
  const block = (insertMode: boolean, userEvents: string[], composing = false, allowed = false) =>
    blocksChange({ insertMode, composing, allowed, userEvents });

  it('ノーマルモードでは、打った文字・貼り付け・ドロップ・削除・IME の変換中の文字を捨てる', () => {
    expect(block(false, ['input.type'])).toBe(true);
    expect(block(false, ['input.paste'])).toBe(true);
    expect(block(false, ['input.drop'])).toBe(true);
    expect(block(false, ['move.drop'])).toBe(true);
    expect(block(false, ['delete.backward'])).toBe(true);
    expect(block(false, ['delete.cut'])).toBe(true);
    expect(block(false, ['input.type.compose'], true)).toBe(true);
  });

  it('Vim のコマンドの変更（input.type.compose。変換中でない）・元に戻す・印のない変更は通す', () => {
    expect(block(false, ['input.type.compose'])).toBe(false);
    expect(block(false, ['input.type.compose.start'])).toBe(false);
    expect(block(false, ['undo'])).toBe(false);
    expect(block(false, ['redo'])).toBe(false);
    expect(block(false, [])).toBe(false);
  });

  it('pin-memo が入れる文字（日付など）はどのモードでも通す', () => {
    expect(block(false, ['input.type'], false, true)).toBe(false);
  });

  it('挿入モードでは何も捨てない', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom(
            'input.type',
            'input.paste',
            'input.drop',
            'delete.backward',
            'input.type.compose',
            'undo',
          ),
        ),
        fc.boolean(),
        fc.boolean(),
        (events, composing, allowed) =>
          blocksChange({ insertMode: true, composing, allowed, userEvents: events }) === false,
      ),
    );
  });
});
