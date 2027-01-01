// 基本設計 7.4 の場面。
import {
  chord,
  cssVar,
  type DiskState,
  invoke,
  isRendered,
  KEY,
  MEMO_TITLE,
  OS_REPORTS_ALWAYS_ON_TOP,
  openSettings,
  SETTINGS_TITLE,
  SHORTCUTS_TITLE,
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

  it('設定の「変更…」でショートカットキーのウィンドウが開き、表示・非表示のキーを変えるとバーの表示が変わり、使えないキーは弾かれる（Q-030）', async () => {
    await openSettings();
    await $('#open-shortcuts').click();
    await switchToTitle(SHORTCUTS_TITLE);
    await browser.waitUntil(
      async () => (await invoke<WindowState>('e2e_window_state')).shortcutsVisible,
      { timeoutMsg: 'ショートカットキーのウィンドウが見えない' },
    );
    await expect($('#keys-fontLarger')).toHaveText('Ctrl+=');

    // 入力モード: 案内が出て、押したキーで決まる
    await $('#change-toggleVisibility').click();
    await waitForTextContent('#keys-toggleVisibility', /キーを押してください/);
    await waitForTextContent('#hint-toggleVisibility', /Esc でやめる/);
    await chord([KEY.ctrl, KEY.alt], 'm');
    await waitForDisk((d) => d.settings.hotkey === 'Ctrl+Alt+M', 'キーが設定に書かれない');
    await expect($('#keys-toggleVisibility')).toHaveText('Ctrl+Alt+M');

    await switchToTitle(MEMO_TITLE);
    await expect($('#hotkey-label')).toHaveText(/Ctrl\+Alt\+M/);
    // 設定画面の 1 行も変わる
    await switchToTitle(SETTINGS_TITLE);
    await expect($('#hotkey')).toHaveText('Ctrl+Alt+M');

    // 修飾キーのないキーは core が弾く。設定は変わらず、注意が出る
    await switchToTitle(SHORTCUTS_TITLE);
    await $('#change-toggleVisibility').click();
    await browser.keys('q');
    await expect($('#error-toggleVisibility')).toBeDisplayed();
    const d = await invoke<DiskState>('e2e_disk_state');
    expect(d.settings.hotkey).toBe('Ctrl+Alt+M');
    await switchToTitle(MEMO_TITLE);
    await expect($('#hotkey-label')).toHaveText(/Ctrl\+Alt\+M/);
  });

  it('ショートカットキーのウィンドウ: ぶつかるキーは注意が出て変わらず、Esc でやめられ、変えたキーがメモで効き、すべて既定に戻せる（Q-030）', async () => {
    await switchToTitle(SHORTCUTS_TITLE);
    // ほかの操作（常に最前面）のキー
    await $('#change-fontLarger').click();
    await chord([KEY.ctrl, KEY.alt], 't');
    await waitForTextContent('#error-fontLarger', /常に最前面の切り替え/);
    await expect($('#keys-fontLarger')).toHaveText('Ctrl+=');
    // 文字入力の基本の操作は選べない
    await $('#change-fontLarger').click();
    await chord([KEY.ctrl], 'c');
    await waitForTextContent('#error-fontLarger', /文字の入力/);
    // Esc でやめると元のまま
    await $('#change-fontLarger').click();
    await browser.keys(KEY.escape);
    await expect($('#keys-fontLarger')).toHaveText('Ctrl+=');
    // 変える
    await $('#change-fontLarger').click();
    await chord([KEY.ctrl, KEY.alt], 'p');
    await waitForDisk(
      (d) => d.settings.shortcuts.fontLarger === 'Ctrl+Alt+P',
      '変えたキーが設定に書かれない',
    );
    const before = (await invoke<DiskState>('e2e_disk_state')).settings.fontSize;

    await switchToTitle(MEMO_TITLE);
    await $('#memo-text').click();
    await chord([KEY.ctrl, KEY.alt], 'p');
    await waitForDisk(
      (d) => d.settings.fontSize === before + 1,
      '変えたキーで文字が大きくならない',
    );

    await switchToTitle(SHORTCUTS_TITLE);
    await $('#reset-all').click();
    await waitForDisk(
      (d) => d.settings.hotkey === 'Super+Shift+E' && d.settings.shortcuts.fontLarger === 'Ctrl+=',
      'すべて既定に戻らない',
    );
    await expect($('#keys-fontLarger')).toHaveText('Ctrl+=');
  });

  it('メモのキーで文字の大きさ・透明度を変えると保存され、Ctrl+; で今日の日付が入る（Q-030）', async () => {
    const start = (await invoke<DiskState>('e2e_disk_state')).settings;
    await $('#memo-text').click();
    await chord([KEY.ctrl], '=');
    await waitForDisk((d) => d.settings.fontSize === start.fontSize + 1, 'Ctrl+= で大きくならない');
    await browser.waitUntil(
      async () => (await cssVar('--font-size')) === `${start.fontSize + 1}px`,
    );
    await chord([KEY.ctrl], '0');
    await waitForDisk((d) => d.settings.fontSize === 14, 'Ctrl+0 で元の大きさに戻らない');
    await chord([KEY.ctrl, KEY.alt], KEY.arrowDown);
    await waitForDisk(
      (d) => d.settings.opacity === Math.max(30, start.opacity - 10),
      'Ctrl+Alt+↓ で透明度が下がらない',
    );

    const today = await browser.execute(() => {
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    await chord([KEY.ctrl], ';');
    await waitForDisk((d) => d.memo.includes(today), 'Ctrl+; で日付が入らない');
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
    // 前の場面で開いた設定ウィンドウ（とショートカットキーのウィンドウ）を閉じ、初めて開く道
    // （隠して作り、描き終えてから見せる）を通す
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

  it('メモで Ctrl+Alt+T を押すと最前面が外れて保存され、トレイと同じ処理でもう一度押すと戻る（Q-028）', async () => {
    await $('#memo-text').click();
    await chord([KEY.ctrl, KEY.alt], 't');
    // アプリの状態で確かめる。OS のウィンドウの状態は Windows だけ（Linux の理由は helpers.ts）
    await browser.waitUntil(async () => !(await invoke<boolean>('get_always_on_top')), {
      timeoutMsg: 'Ctrl+Alt+T で最前面が外れない',
    });
    await waitForDisk((d) => d.settings.alwaysOnTop === false, '最前面を外したことが書かれない');
    if (OS_REPORTS_ALWAYS_ON_TOP) {
      await browser.waitUntil(
        async () => !(await invoke<WindowState>('e2e_window_state')).alwaysOnTop,
        { timeoutMsg: 'Ctrl+Alt+T で OS のウィンドウの最前面が外れない' },
      );
    }
    // 隠して出し直しても、外したまま
    await invoke('e2e_toggle_visibility');
    await invoke('e2e_toggle_visibility');
    expect(await invoke<boolean>('get_always_on_top')).toBe(false);
    if (OS_REPORTS_ALWAYS_ON_TOP) {
      expect((await invoke<WindowState>('e2e_window_state')).alwaysOnTop).toBe(false);
    }

    expect(await invoke<boolean>('toggle_always_on_top')).toBe(true);
    await waitForDisk((d) => d.settings.alwaysOnTop === true, '最前面に戻したことが書かれない');
    expect((await invoke<WindowState>('e2e_window_state')).alwaysOnTop).toBe(true);
  });

  it('メモを隠すと設定のウィンドウも閉じ、メモを出し直しても設定は出てこない（Q-028）', async () => {
    await $('#open-settings').click();
    await browser.waitUntil(
      async () => (await invoke<WindowState>('e2e_window_state')).settingsVisible,
      {
        timeoutMsg: '設定のウィンドウが開かない',
      },
    );
    await invoke('e2e_toggle_visibility');
    await browser.waitUntil(
      async () => {
        const w = await invoke<WindowState>('e2e_window_state');
        return !w.visible && !w.settingsVisible;
      },
      { timeoutMsg: 'メモを隠しても設定のウィンドウが残る' },
    );
    await invoke('e2e_toggle_visibility');
    await browser.waitUntil(async () => (await invoke<WindowState>('e2e_window_state')).visible);
    expect((await invoke<WindowState>('e2e_window_state')).settingsVisible).toBe(false);
    // 歯車でまた開ける
    await $('#open-settings').click();
    await browser.waitUntil(
      async () => (await invoke<WindowState>('e2e_window_state')).settingsVisible,
      {
        timeoutMsg: '閉じた設定のウィンドウを開き直せない',
      },
    );
  });

  it('メモで Esc を押しても隠れない。「メモを隠す」に割り当てたキーでメモが隠れ、ショートカットキーのウィンドウと設定のウィンドウも閉じる（Q-030・Q-037）', async () => {
    await openSettings();
    await $('#open-shortcuts').click();
    await browser.waitUntil(
      async () => (await invoke<WindowState>('e2e_window_state')).shortcutsVisible,
      { timeoutMsg: 'ショートカットキーのウィンドウが開かない' },
    );
    // 既定は「なし」（Q-037）。キーを割り当てる
    await switchToTitle(SHORTCUTS_TITLE);
    const assignHideMemo = async () => {
      await $('#change-hideMemo').click();
      await chord([KEY.ctrl, KEY.alt], 'h');
      await waitForDisk(
        (d) => d.settings.shortcuts.hideMemo === 'Ctrl+Alt+H',
        '「メモを隠す」のキーが設定に書かれない',
      );
    };
    await expect($('#keys-hideMemo')).toHaveText('なし');
    await expect($('#reset-hideMemo')).toHaveAttribute('title', '既定: なし');
    await expect($('#reset-hideMemo')).toBeDisabled();
    await assignHideMemo();
    // 行の「既定に戻す」で「なし」に戻る
    await expect($('#reset-hideMemo')).toBeEnabled();
    await $('#reset-hideMemo').click();
    await waitForDisk(
      (d) => d.settings.shortcuts.hideMemo === '',
      '「既定に戻す」で「なし」が設定に書かれない',
    );
    await expect($('#keys-hideMemo')).toHaveText('なし');
    await expect($('#reset-hideMemo')).toBeDisabled();
    await assignHideMemo();
    await switchToTitle(MEMO_TITLE);
    await $('#memo-text').click();
    // Esc では隠れない
    await browser.keys(KEY.escape);
    await browser.pause(500);
    expect((await invoke<WindowState>('e2e_window_state')).visible).toBe(true);
    await chord([KEY.ctrl, KEY.alt], 'h');
    await browser.waitUntil(
      async () => {
        const w = await invoke<WindowState>('e2e_window_state');
        return !w.visible && !w.settingsVisible && !w.shortcutsVisible;
      },
      { timeoutMsg: '割り当てたキーでメモが隠れない、またはほかのウィンドウが残る' },
    );
    await invoke('e2e_toggle_visibility');
    await browser.waitUntil(async () => (await invoke<WindowState>('e2e_window_state')).visible);
    expect((await invoke<WindowState>('e2e_window_state')).shortcutsVisible).toBe(false);
  });
});
