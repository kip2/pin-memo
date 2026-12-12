// Vim モード（実験。Q-036、基本設計 12.4）の場面。memo.e2e.ts のあとに流れる（同じ設定のフォルダ）。
// 切っているときに今と同じであることは memo.e2e.ts の場面全部で確かめている（既定は切る）。
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  type DiskState,
  invoke,
  KEY,
  MEMO_TITLE,
  switchToTitle,
  type WindowState,
  waitForDisk,
  waitForTextContent,
} from './helpers';

interface Settings extends Record<string, unknown> {
  vimMode: boolean;
}

async function setVimMode(on: boolean) {
  const settings = await invoke<Settings>('get_settings');
  await invoke('update_settings', { settings: { ...settings, vimMode: on }, changed: ['vimMode'] });
}

/**
 * 本文（CodeMirror）のうち、描かれている行の文字。CodeMirror は見えている行しか DOM に描かないので、
 * 本文の全体はディスクの中身（e2e_disk_state）で確かめる
 */
const vimText = () =>
  browser.execute(() =>
    [...document.querySelectorAll('.cm-content .cm-line')].map((l) => l.textContent).join('\n'),
  );

describe('Vim モード（実験。Q-036）', () => {
  before(async () => {
    const dir = process.env.PIN_MEMO_CONFIG_DIR;
    if (!dir) throw new Error('PIN_MEMO_CONFIG_DIR がない');
    writeFileSync(
      path.join(dir, 'vimrc'),
      ['" pin-memo の E2E', 'inoremap jk <Esc>', "Plug 'tpope/vim-surround'", 'set ts=4', ''].join(
        '\n',
      ),
    );
    await switchToTitle(MEMO_TITLE);
    await $('#memo-text').waitForExist();
    // メモを隠すキーを Esc にしておく（既定のキーが変わっても、ぶつかりの場面を確かめられるように）
    await invoke('set_shortcut', { target: 'hideMemo', keys: 'Esc' });
  });

  after(async () => {
    await setVimMode(false);
  });

  it('入れると本文が Vim の入れ物に替わり、モード・ぶつかり（赤）・飛ばした行を出す', async () => {
    const before = await browser.execute(
      () => (document.getElementById('memo-text') as HTMLTextAreaElement).value,
    );
    await setVimMode(true);
    await $('.cm-content').waitForExist();
    await browser.waitUntil(
      async () =>
        browser.execute(() => (document.getElementById('memo-text') as HTMLElement).hidden),
      { timeoutMsg: 'textarea が隠れない' },
    );
    // 先頭の行は描かれている。全体は替えても保存が起きず、ディスクの中身と同じまま
    const firstLine = before.split('\n')[0] ?? '';
    expect((await vimText()).split('\n')[0]).toBe(firstLine);
    await waitForDisk((d: DiskState) => d.memo === before, '入れ物を替えたら本文が変わった');
    await waitForTextContent('#vim-mode', 'NORMAL');
    await waitForTextContent('#vim-conflict', /Esc（メモを隠す）/);
    await waitForTextContent('#vim-vimrc', 'vimrc: 1 行を飛ばしました');
    const color = await browser.execute(
      () => getComputedStyle(document.getElementById('vim-conflict') as HTMLElement).color,
    );
    expect(color).toMatch(/^rgb/);
    await waitForDisk(
      (d) => (d.settings as unknown as Settings).vimMode === true,
      'Vim モードが保存されない',
    );
  });

  it('i で挿入して打ち、vimrc の jk でノーマルに戻ると、打った文字が保存される', async () => {
    await $('.cm-content').click();
    await browser.keys(['G', '$', 'o']);
    await waitForTextContent('#vim-mode', 'INSERT');
    await browser.keys('VIMTEST');
    await browser.keys(['j', 'k']);
    await waitForTextContent('#vim-mode', 'NORMAL');
    await waitForDisk(
      (d: DiskState) => d.memo.endsWith('\nVIMTEST'),
      'Vim で打った文字が保存されない',
    );
  });

  it('ノーマルモードでは本文に文字を入れられない（contenteditable にしない）', async () => {
    const editable = await browser.execute(() =>
      document.querySelector('.cm-content')?.getAttribute('contenteditable'),
    );
    expect(editable).toBe('false');
    await browser.execute(() => {
      (document.querySelector('.cm-content') as HTMLElement).focus();
      document.execCommand('insertText', false, 'あいう');
    });
    expect(await vimText()).not.toContain('あいう');
    await browser.pause(800);
    await waitForDisk((d: DiskState) => !d.memo.includes('あいう'), 'ノーマルモードで文字が入った');
  });

  it('Esc はメモを隠さず Vim に渡る（Vim を優先）', async () => {
    await $('.cm-content').click();
    await browser.keys(KEY.escape);
    await browser.pause(300);
    expect((await invoke<WindowState>('e2e_window_state')).visible).toBe(true);
  });

  it('切ると textarea に戻り、本文はそのまま。ステータスバーの Vim の知らせも消える', async () => {
    await setVimMode(false);
    await browser.waitUntil(
      async () =>
        browser.execute(() => !(document.getElementById('memo-text') as HTMLElement).hidden),
      { timeoutMsg: 'textarea に戻らない' },
    );
    const value = await browser.execute(
      () => (document.getElementById('memo-text') as HTMLTextAreaElement).value,
    );
    expect(value.endsWith('\nVIMTEST')).toBe(true);
    for (const id of ['vim-mode', 'vim-conflict', 'vim-vimrc']) {
      expect(
        await browser.execute(
          (i: string) => (document.getElementById(i) as HTMLElement).hidden,
          id,
        ),
      ).toBe(true);
    }
    expect(await $('.cm-editor').isExisting()).toBe(false);
  });
});
