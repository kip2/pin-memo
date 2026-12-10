// 設定画面の部品（Q-024、案 B）: 切り替えボタン（セグメント）、スイッチ、色見本。
// どれもブラウザ標準の入力（ラジオボタン・チェックボックス）を元にするので、キーボードで操作でき、
// フォーカスの表示も残る。見た目は src/styles/settings.css。値の検証と保存は settings/main.ts と core。

export interface Choice {
  value: string;
  label: string;
}

export interface RadioGroup {
  /** role="radiogroup" の入れ物 */
  root: HTMLElement;
  /** 選ばれている値。どれも選ばれていなければ ''。 */
  get value(): string;
  /** 値を選ぶ。知らない値ならどれも選ばない（change は出さない）。 */
  set value(v: string);
  inputs: HTMLInputElement[];
  /** 利用者が選び直したときに呼ぶ */
  onChange(fn: (value: string) => void): void;
}

function radioGroup(
  rootClass: string,
  name: string,
  labelledBy: string | null,
  items: { value: string; id: string; label: HTMLElement; ariaLabel?: string }[],
): RadioGroup {
  const root = document.createElement('div');
  root.className = rootClass;
  root.setAttribute('role', 'radiogroup');
  if (labelledBy) root.setAttribute('aria-labelledby', labelledBy);
  const inputs: HTMLInputElement[] = [];
  for (const it of items) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = it.value;
    input.id = it.id;
    if (it.ariaLabel) input.setAttribute('aria-label', it.ariaLabel);
    const wrap = document.createElement('label');
    wrap.htmlFor = it.id;
    wrap.append(input, it.label);
    root.append(wrap);
    inputs.push(input);
  }
  const listeners: ((v: string) => void)[] = [];
  for (const input of inputs) {
    input.addEventListener('change', () => {
      if (input.checked) for (const fn of listeners) fn(input.value);
    });
  }
  return {
    root,
    inputs,
    get value() {
      return inputs.find((i) => i.checked)?.value ?? '';
    },
    set value(v: string) {
      for (const i of inputs) i.checked = i.value === v;
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
}

/** 切り替えボタン（セグメント）。中身はラジオボタンの組で、矢印キーで選べる。 */
export function segmented(id: string, labelledBy: string, choices: Choice[]): RadioGroup {
  const g = radioGroup(
    'seg',
    id,
    labelledBy,
    choices.map((c) => {
      const span = document.createElement('span');
      span.className = 'seg__label';
      span.textContent = c.label;
      return { value: c.value, id: `${id}-${c.value}`, label: span };
    }),
  );
  g.root.id = id;
  return g;
}

export interface Swatch {
  value: string;
  name: string;
  color: string;
}

export interface SwatchGroup extends RadioGroup {
  /** 見本の色を塗り直す（表示モードが変わったとき）。知らない値は無視する。 */
  setColors(colors: Record<string, string>): void;
}

/** 丸い色見本の組。選ばれているものには輪が付く（CSS の :checked）。 */
export function swatches(id: string, labelledBy: string, items: Swatch[]): SwatchGroup {
  const dots = new Map<string, HTMLElement>();
  const g = radioGroup(
    'swatches',
    id,
    labelledBy,
    items.map((s) => {
      const dot = document.createElement('span');
      dot.className = 'swatch';
      dot.title = s.name;
      dot.style.backgroundColor = s.color;
      dots.set(s.value, dot);
      return { value: s.value, id: `${id}-${s.value}`, label: dot, ariaLabel: s.name };
    }),
  );
  g.root.id = id;
  return Object.assign(g, {
    setColors(colors: Record<string, string>) {
      for (const [value, color] of Object.entries(colors)) {
        const dot = dots.get(value);
        if (dot) dot.style.backgroundColor = color;
      }
    },
  });
}

/** スイッチ。中身は role="switch" のチェックボックスで、Space で切り替えられる。 */
export function switchInput(id: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.className = 'switch';
  input.setAttribute('role', 'switch');
  return input;
}
