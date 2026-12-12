// vim_keys.json（core がぶつかりを調べる Vim の既定のキー。Q-036）が、入れている
// @replit/codemirror-vim-core の既定の割り当てと食い違わないことを確かめる。版を上げて落ちたら作り直す。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import table from '../vim_keys.json';

/** vim.js の defaultKeymap から、< で始まるキー（< だけのものを除く）とモードを取り出す */
function keymapFromSource(): { keys: string; context: string | null }[] {
  // @replit/codemirror-vim の依存として入っているもの（pnpm なので、その場所から探す）
  const req = createRequire(require.resolve('@replit/codemirror-vim'));
  const core = req.resolve('@replit/codemirror-vim-core');
  const src = readFileSync(join(dirname(core), 'vim.js'), 'utf8');
  const start = src.indexOf('var defaultKeymap = [');
  const end = src.indexOf('];', start);
  expect(start).toBeGreaterThan(0);
  const body = src.slice(start, end);
  const out: { keys: string; context: string | null }[] = [];
  for (const m of body.matchAll(/\{\s*keys:\s*'(<[^']*)'([^\n]*)/g)) {
    const keys = m[1] as string;
    if (keys === '<') continue;
    const ctx = /context:\s*'(\w+)'/.exec(m[2] ?? '');
    out.push({ keys, context: ctx?.[1] ?? null });
  }
  return out;
}

describe('vim_keys.json', () => {
  it('keymap は @replit/codemirror-vim-core の既定の割り当てと同じ（順も同じ）', () => {
    expect(table.keymap).toEqual(keymapFromSource());
  });

  it('Esc はどのモードでも Vim が使う（keymap の外）', () => {
    expect(table.fixed).toEqual([
      { keys: '<Esc>', context: null },
      { keys: '<Esc>', context: 'insert' },
    ]);
  });
});
