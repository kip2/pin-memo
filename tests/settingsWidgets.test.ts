// 設定画面の部品（Q-024、案 B）: 切り替えボタン・色見本・スイッチ。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { segmented, swatches, switchInput } from '../src/lib/settingsWidgets';
import { contrastRatio } from '../src/lib/themes';

const css = readFileSync(resolve(process.cwd(), 'src/styles/settings.css'), 'utf8');

function choose(input: HTMLInputElement) {
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('切り替えボタン（表示モード）', () => {
  const make = () =>
    segmented('appearance', 'appearance-label', [
      { value: 'system', label: 'システム' },
      { value: 'light', label: 'ライト' },
      { value: 'dark', label: 'ダーク' },
    ]);

  it('ラジオボタンの組で、名前で読み上げられ、id で選べる', () => {
    const g = make();
    expect(g.root.id).toBe('appearance');
    expect(g.root.getAttribute('role')).toBe('radiogroup');
    expect(g.root.getAttribute('aria-labelledby')).toBe('appearance-label');
    expect(g.inputs.map((i) => [i.type, i.name, i.id, i.value])).toEqual([
      ['radio', 'appearance', 'appearance-system', 'system'],
      ['radio', 'appearance', 'appearance-light', 'light'],
      ['radio', 'appearance', 'appearance-dark', 'dark'],
    ]);
    expect(g.root.textContent).toBe('システムライトダーク');
    // ラベルを押すとそのボタンが選ばれる
    const label = g.root.querySelector('label[for="appearance-dark"]');
    expect(label).not.toBeNull();
  });

  it('値を入れると 1 つだけ選ばれ、知らない値ならどれも選ばない', () => {
    const g = make();
    expect(g.value).toBe('');
    g.value = 'light';
    expect(g.value).toBe('light');
    expect(g.inputs.filter((i) => i.checked)).toHaveLength(1);
    g.value = 'sepia';
    expect(g.value).toBe('');
  });

  it('利用者が選び直すと、選んだ値で知らせる（値を入れただけでは知らせない）', () => {
    const g = make();
    const fn = vi.fn();
    g.onChange(fn);
    g.value = 'dark';
    expect(fn).not.toHaveBeenCalled();
    document.body.append(g.root);
    choose(g.inputs[1] as HTMLInputElement);
    expect(fn).toHaveBeenCalledWith('light');
    expect(g.value).toBe('light');
    g.root.remove();
  });
});

describe('色見本（付箋の色のシンプルな 10 色）', () => {
  const make = () =>
    swatches('theme-swatches', 'theme-swatches-label', [
      { value: 'mono', name: '白黒', color: '#ffffff' },
      { value: 'teal', name: 'ティール', color: '#e8f8f6' },
    ]);

  it('見本ごとに名前（読み上げ・ツールチップ）と色を持つ', () => {
    const g = make();
    expect(g.root.className).toBe('swatches');
    const dots = [...g.root.querySelectorAll<HTMLElement>('.swatch')];
    expect(dots.map((d) => d.title)).toEqual(['白黒', 'ティール']);
    expect(g.inputs.map((i) => i.getAttribute('aria-label'))).toEqual(['白黒', 'ティール']);
    expect(dots[1]?.style.backgroundColor).toBe('rgb(232, 248, 246)');
  });

  it('人気のテーマのように見本にない値なら、どれも選ばない', () => {
    const g = make();
    g.value = 'teal';
    expect(g.value).toBe('teal');
    g.value = 'nord';
    expect(g.inputs.some((i) => i.checked)).toBe(false);
  });

  it('色を塗り直せる（表示モードが変わったとき）。知らない値は無視する', () => {
    const g = make();
    g.setColors({ mono: '#000000', teal: '#0f2f2c', nord: '#2e3440' });
    const dots = [...g.root.querySelectorAll<HTMLElement>('.swatch')];
    expect(dots.map((d) => d.style.backgroundColor)).toEqual(['rgb(0, 0, 0)', 'rgb(15, 47, 44)']);
  });

  it('見本を選ぶと、その付箋の色で知らせる', () => {
    const g = make();
    const fn = vi.fn();
    g.onChange(fn);
    choose(g.inputs[1] as HTMLInputElement);
    expect(fn).toHaveBeenCalledWith('teal');
  });
});

describe('スイッチ（自動起動）', () => {
  it('role="switch" のチェックボックスで、checked で読み書きできる', () => {
    const s = switchInput('autostart');
    expect(s.type).toBe('checkbox');
    expect(s.id).toBe('autostart');
    expect(s.getAttribute('role')).toBe('switch');
    expect(s.className).toBe('switch');
    s.checked = true;
    expect(s.checked).toBe(true);
  });
});

describe('設定画面のフォーカスの表示（キーボードで操作する部品）', () => {
  it('入力・ボタン・切り替えボタン・色見本のフォーカスの表示を残している', () => {
    expect(css).toMatch(/input:focus-visible[\s\S]*?\{[^}]*outline:\s*2px solid/);
    expect(css).toMatch(/\.seg input:focus-visible \+ \.seg__label\s*\{[^}]*outline:\s*2px solid/);
    expect(css).toMatch(/\.swatches input:focus-visible \+ \.swatch\s*\{[^}]*outline:\s*2px solid/);
    expect(css).not.toMatch(/outline:\s*(none|0)\b/);
  });

  it('選んでいる見本・スイッチの入りに強調色を使う', () => {
    expect(css).toMatch(/\.swatches input:checked \+ \.swatch\s*\{[^}]*var\(--s-accent\)/);
    expect(css).toMatch(/\.switch:checked\s*\{[^}]*background:\s*var\(--s-accent\)/);
  });
});

describe('スイッチの「切」の地のコントラスト（WCAG 1.4.11、3:1 以上）', () => {
  /** 宣言の塊から --s-* の変数を読む */
  const vars = (block: string) =>
    Object.fromEntries(
      [...block.matchAll(/--(s-[a-z]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]),
    ) as Record<string, string>;
  const light = vars(/:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '');
  const dark = {
    ...light,
    ...vars(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''),
  };

  it('「切」の地は --s-mute そのもの（透かさない）', () => {
    expect(css).toMatch(/\.switch\s*\{[^}]*background:\s*var\(--s-mute\);/);
  });

  it.each([
    ['ライト', light],
    ['ダーク', dark],
  ] as const)('%s: カード・ホバー中の行の地・つまみと 3:1 以上', (_, v) => {
    const mute = v['s-mute'] as string;
    for (const k of ['s-card', 's-hover'] as const) {
      expect(contrastRatio(mute, v[k] as string), k).toBeGreaterThanOrEqual(3);
    }
    expect(light['s-mute']).not.toBe(dark['s-mute']);
  });
});
