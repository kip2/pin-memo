// 基本設計 7.4 の場面。
import {
  cssVar,
  type DiskState,
  invoke,
  isRendered,
  KEY,
  MEMO_TITLE,
  openSettings,
  SETTINGS_TITLE,
  switchToTitle,
  type WindowState,
  waitForDisk,
  waitForTextContent,
} from './helpers';

describe('pin-memo', () => {
  beforeEach(async () => {
    await switchToTitle(MEMO_TITLE);
    await $('#memo-text').waitForExist();
  });

  it('起動すると、枠なし・最前面で、画面の中央に出る', async () => {
    const w = await invoke<WindowState>('e2e_window_state');
    expect(w.visible).toBe(true);
    expect(w.alwaysOnTop).toBe(true);
    expect(w.decorated).toBe(false);
    expect(Math.abs(w.offsetFromCenter[0])).toBeLessThanOrEqual(2);
    expect(Math.abs(w.offsetFromCenter[1])).toBeLessThanOrEqual(2);
  });

  it('バーにドラッグ用の印があり、本文にはない', async () => {
    expect(await $('.bar').getAttribute('data-tauri-drag-region')).not.toBeNull();
    expect(await $('#memo-text').getAttribute('data-tauri-drag-region')).toBeNull();
  });

  it('ウィンドウの縁に枠が見え、本文を選ぶと枠が強調色に寄り、入力欄のフォーカスの枠は出ない（Q-023・Q-024）', async () => {
    const toRgb = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return `rgb(${(n >> 16) & 0xff}, ${(n >> 8) & 0xff}, ${n & 0xff})`;
    };
    const frame = () =>
      browser.execute(() => {
        const s = getComputedStyle(document.querySelector('.memo') as Element);
        return { width: s.borderTopWidth, style: s.borderTopStyle, color: s.borderTopColor };
      });
    const border = await cssVar('--border');
    const focusBorder = await cssVar('--border-focus');
    expect(border).toMatch(/^#[0-9a-f]{6}$/);
    expect(focusBorder).toMatch(/^#[0-9a-f]{6}$/);

    // フォーカスがないときはふだんの枠（色の移り変わり 0.2 秒を待つ）
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    await browser.waitUntil(async () => (await frame()).color === toRgb(border));
    expect(await frame()).toEqual({ width: '1px', style: 'solid', color: toRgb(border) });

    // 本文に入力している間は、枠を強調色に寄せた色にする（Q-024）
    await $('#memo-text').click();
    await browser.waitUntil(async () => (await frame()).color === toRgb(focusBorder), {
      timeoutMsg: 'フォーカス中の枠の色にならない',
    });
    const focus = await browser.execute(() => {
      const el = document.activeElement as HTMLElement;
      const s = getComputedStyle(el);
      return { id: el.id, outline: s.outlineStyle, shadow: s.boxShadow };
    });
    expect(focus).toEqual({ id: 'memo-text', outline: 'none', shadow: 'none' });
  });

  it('入力して待ち、起動し直すと、中身が残っている', async () => {
    const memo = $('#memo-text');
    await memo.setValue(`E2E のメモ ${Date.now()}`);
    // 入力の仕方（改行の送り方など）はドライバーで違うので、本文に実際に入った値と比べる
    const text = await memo.getValue();
    expect(text).toMatch(/^E2E のメモ \d+$/);
    await waitForDisk(
      (d) => d.memo === text,
      `メモがディスクに書かれない（本文: ${JSON.stringify(text)}）`,
    );
    await browser.reloadSession();
    await switchToTitle(MEMO_TITLE);
    await expect($('#memo-text')).toHaveValue(text);
  });

  it('大きさを変えて起動し直すと、大きさが残っている', async () => {
    await invoke('e2e_set_size', { width: 420, height: 300 });
    await waitForDisk(
      (d) => d.settings.windowSize.width === 420 && d.settings.windowSize.height === 300,
      '大きさが設定に書かれない',
    );
    await browser.reloadSession();
    await switchToTitle(MEMO_TITLE);
    const w = await invoke<WindowState>('e2e_window_state');
    expect(Math.round(w.width)).toBe(420);
    expect(Math.round(w.height)).toBe(300);
  });

  it('歯車から設定ウィンドウが開き、色・文字の大きさ・透明度の変更がメモにすぐ反映される', async () => {
    await openSettings();
    await $('#theme').waitForExist();

    await $('#theme').selectByAttribute('value', 'nord');
    await expect($('#theme-note')).toBeDisplayed(); // Nord はダークだけ
    // 表示モードは 3 つの切り替えボタン（Q-024）。ボタンの見た目（ラベル）を押して選ぶ
    await $('label[for="appearance-dark"]').click();
    await expect($('#appearance-dark')).toBeSelected();
    // 文字の欄は 1 つずつ確定して保存を待つ。前の保存の知らせが入力中に届いても、
    // 編集中の欄は描き直さない（入力が消えない）ことも確かめる
    await $('#font-size').setValue('20');
    await browser.keys(KEY.tab);
    await $('#font-family').setValue('Noto Sans JP');
    await browser.keys(KEY.tab);
    await waitForDisk(
      (d: DiskState) => d.settings.fontSize === 20 && d.settings.fontFamily === 'Noto Sans JP',
      '文字の大きさ・フォントが書かれない',
    );
    await browser.execute(() => {
      const o = document.getElementById('opacity') as HTMLInputElement;
      o.value = '60';
      o.dispatchEvent(new Event('change'));
    });
    await waitForDisk(
      (d: DiskState) =>
        d.settings.theme === 'nord' &&
        d.settings.fontSize === 20 &&
        d.settings.fontFamily === 'Noto Sans JP' &&
        d.settings.opacity === 60,
      '設定がディスクに書かれない',
    );

    await switchToTitle(MEMO_TITLE);
    // メモには最後の保存の知らせが届くまで待つ（届く順は決まっていない）
    await browser.waitUntil(
      async () =>
        (await cssVar('--font-size')) === '20px' &&
        (await cssVar('--font-family')).includes('Noto Sans JP') &&
        (await cssVar('--bg')) === 'rgba(46, 52, 64, 0.6)',
    );
    expect(await cssVar('--bg')).toBe('rgba(46, 52, 64, 0.6)'); // Nord の nord0、透明度 60%
    expect(await cssVar('--fg')).toBe('#d8dee9');
    expect(await cssVar('--font-family')).toContain('Noto Sans JP');
  });

  it('文字の色を選ぶと本文の文字だけが変わり、背景と読みにくい組み合わせには注意が出る（F-016）', async () => {
    await openSettings();
    await $('#font-color').waitForExist();

    // 前の場面で Nord（ダークだけ）にしてある。黒い文字は背景 #2e3440 と比べて読みにくい
    await $('#font-color').selectByAttribute('value', '#000000');
    await expect($('#font-color-note')).toBeDisplayed();
    await $('#font-color').selectByAttribute('value', '#ffffff');
    await expect($('#font-color-note')).not.toBeDisplayed();
    await waitForDisk((d: DiskState) => d.settings.fontColor === '#ffffff', '文字の色が書かれない');

    await switchToTitle(MEMO_TITLE);
    await browser.waitUntil(async () => (await cssVar('--fg')) === '#ffffff');
    expect(await cssVar('--bg')).toBe('rgba(46, 52, 64, 0.6)'); // 背景はテーマのまま
  });

  it('キーを変えるとバーの表示が変わり、不正なキーは弾かれて知らせが出る', async () => {
    await openSettings();
    await $('#hotkey').click();
    await browser.keys([KEY.ctrl, KEY.alt, 'm']);
    await waitForDisk((d) => d.settings.hotkey === 'Ctrl+Alt+M', 'キーが設定に書かれない');

    await switchToTitle(MEMO_TITLE);
    await expect($('#hotkey-label')).toHaveText(/Ctrl\+Alt\+M/);

    // 修飾キーのないキーは core が弾く。設定は変わらず、知らせが出る
    await switchToTitle(SETTINGS_TITLE);
    await $('#hotkey').click();
    await browser.keys('q');
    await expect($('#status')).toHaveText(/hotkey/);
    const d = await invoke<DiskState>('e2e_disk_state');
    expect(d.settings.hotkey).toBe('Ctrl+Alt+M');
    await switchToTitle(MEMO_TITLE);
    await expect($('#hotkey-label')).toHaveText(/Ctrl\+Alt\+M/);
  });

  it('色見本でメモの色を選ぶと選んだ見本に輪が付き、自動起動はスイッチで切り替わる（Q-024）', async () => {
    await openSettings();
    await $('#theme-swatches').waitForExist();

    await $('label[for="theme-swatches-teal"]').click();
    await expect($('#theme-swatches-teal')).toBeSelected();
    await expect($('#theme')).toHaveValue('teal');
    await waitForDisk((d: DiskState) => d.settings.theme === 'teal', '色見本の色が書かれない');

    const sw = $('#autostart');
    expect(await sw.getAttribute('role')).toBe('switch');
    const before = await sw.isSelected();
    await sw.click();
    await waitForDisk((d) => d.settings.autostart !== before, '自動起動の切り替えが書かれない');
    await sw.click(); // 元に戻す（OS の自動起動の登録を残さない）
    await waitForDisk((d) => d.settings.autostart === before, '自動起動が元に戻って書かれない');

    await switchToTitle(MEMO_TITLE);
    await browser.waitUntil(async () => (await cssVar('--border-focus')) !== '');
    expect(await cssVar('--border-focus')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('設定ウィンドウは描き終えてから見え、自由に選んだ文字の色はメモの色を変えてもそのまま（Q-029）', async () => {
    // 前の場面で開いた設定ウィンドウを閉じ、初めて開く道（隠して作り、描き終えてから見せる）を通す
    await invoke('e2e_close_settings');
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, {
      timeoutMsg: '設定ウィンドウが閉じない',
    });
    await $('#open-settings').click();
    await switchToTitle(SETTINGS_TITLE);
    // 見えるまで、短い間隔で「見えているのに描画中の印が残っている」瞬間が無いかを見る。
    // 見えたときには最初の描画が終わっている（動きを止める印が外れている）
    await browser.waitUntil(
      async () => {
        // 見えているかを先に読む（印は見せる前に外すので、見えていれば印は外れているはず）
        const visible = await invoke<boolean>('e2e_settings_visible');
        if (!visible) return false;
        const loading = await browser.execute(() =>
          document.documentElement.hasAttribute('data-loading'),
        );
        expect(loading).toBe(false);
        return true;
      },
      { interval: 20, timeoutMsg: '設定ウィンドウが見えない' },
    );

    await $('#font-color').selectByAttribute('value', 'theme');
    await waitForDisk((d: DiskState) => d.settings.fontColor === 'theme', '文字の色が戻らない');
    // 「自由に選ぶ」を選ぶと、今の文字の色をすぐ保存する
    await $('#font-color').selectByAttribute('value', 'custom');
    const fg = await $('#font-color-custom').getValue();
    await waitForDisk((d: DiskState) => d.settings.fontColor === fg, '自由に選んだ色が書かれない');
    // メモの色を変えても、文字の色・選択欄・色の選択欄はそのまま
    await $('#theme').selectByAttribute('value', 'rose');
    await waitForDisk((d: DiskState) => d.settings.theme === 'rose', 'メモの色が書かれない');
    expect((await invoke<DiskState>('e2e_disk_state')).settings.fontColor).toBe(fg);
    await expect($('#font-color')).toHaveValue('custom');
    await expect($('#font-color-custom')).toHaveValue(fg);

    await switchToTitle(MEMO_TITLE);
    await browser.waitUntil(async () => (await cssVar('--fg')) === fg);
  });

  it('ステータスバーに歯車・保存の状態・文字数・版が出て、長い本文は本文の中だけでスクロールする（Q-027）', async () => {
    // 歯車は下のステータスバーにあり、上のバーにはない
    expect(await $('footer.status #open-settings').isExisting()).toBe(true);
    expect(await $('header.bar #open-settings').isExisting()).toBe(false);
    await expect($('#app-version')).toHaveText(/^v\d+\.\d+\.\d+/);
    // 日本語の文字は getText ではなく DOM の文字で確かめる（waitForTextContent の説明を参照）
    await waitForTextContent('.bar__caption', '表示/非表示キー');
    expect(await isRendered('.bar__caption')).toBe(true);

    // 100 行の本文を入れる（打ったときと同じ input の知らせを出す）
    const text = Array.from({ length: 100 }, (_, i) => `${i + 1} 行目`).join('\n');
    await browser.execute((t: string) => {
      const el = document.getElementById('memo-text') as HTMLTextAreaElement;
      el.value = t;
      el.dispatchEvent(new Event('input'));
    }, text);
    await waitForDisk((d) => d.memo === text, '長い本文がディスクに書かれない');
    await waitForTextContent('#save-state', '保存済み');
    expect(await $('#save-state').getAttribute('hidden')).toBeNull();
    await waitForTextContent('#char-count', `${text.length.toLocaleString('ja-JP')} 文字`);

    // 最後までスクロールしても、本文は上のバーとステータスバーの間に収まる
    const layout = await browser.execute(() => {
      const el = document.getElementById('memo-text') as HTMLTextAreaElement;
      el.scrollTop = el.scrollHeight;
      const r = (s: string) => (document.querySelector(s) as Element).getBoundingClientRect();
      const t = r('#memo-text');
      return {
        scrollable: el.scrollHeight > el.clientHeight,
        atEnd: Math.abs(el.scrollTop + el.clientHeight - el.scrollHeight) <= 1,
        textTop: t.top,
        textBottom: t.bottom,
        barBottom: r('.bar').bottom,
        statusTop: r('.status').top,
        statusBottom: r('.status').bottom,
        memoBottom: r('.memo').bottom,
      };
    });
    expect(layout.scrollable).toBe(true);
    expect(layout.atEnd).toBe(true);
    expect(layout.textTop).toBeGreaterThanOrEqual(layout.barBottom - 0.5);
    expect(layout.textBottom).toBeLessThanOrEqual(layout.statusTop + 0.5);
    expect(layout.statusBottom).toBeLessThanOrEqual(layout.memoBottom + 0.5);
  });

  it('表示・非表示の処理（ホットキー・トレイと同じ）で、隠れて、また出る', async () => {
    await invoke('e2e_toggle_visibility');
    await browser.waitUntil(async () => !(await invoke<WindowState>('e2e_window_state')).visible);
    await invoke('e2e_toggle_visibility');
    await browser.waitUntil(async () => (await invoke<WindowState>('e2e_window_state')).visible);
    expect((await invoke<WindowState>('e2e_window_state')).alwaysOnTop).toBe(true);
  });
});
