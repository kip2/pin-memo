import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../src/lib/settings';
import { createSettingsSync, SYNC_KEYS, type SyncKey } from '../src/lib/settingsSync';

// 設定画面（src/settings/main.ts の submit と settings-changed の受け方）と接続層
// （src-tauri の update_settings: changed の項目だけ変えて知らせる）の手順をまねる。
// 知らせ（settings-changed）は出した順に届くが、保存の返事・利用者の操作・外（メモの側の
// キーなど。PR #28）の変更よりどれだけ遅れて届くかは決まっていない（WebView2。Q-029）。

type Key = 'fontSize' | 'theme' | 'fontFamily' | 'opacity';
const KEYS: readonly Key[] = ['fontSize', 'theme', 'fontFamily', 'opacity'];

type Step =
  | { kind: 'user'; key: Key }
  | { kind: 'external'; key: Key }
  | { kind: 'event' }
  | { kind: 'reply' }
  | { kind: 'relative'; key: 'fontSize' | 'opacity' };

const step: fc.Arbitrary<Step> = fc.oneof(
  fc.constantFrom(...KEYS).map((key) => ({ kind: 'user' as const, key })),
  fc.constantFrom(...KEYS).map((key) => ({ kind: 'external' as const, key })),
  fc.constant({ kind: 'event' as const }),
  fc.constant({ kind: 'reply' as const }),
);

/**
 * メモの側のキー（step_setting。PR #28）も混ぜた手順。step_setting は送られた値ではなく、
 * 接続層の今の値から一歩変える（文字の大きさ +1・透明度 -5 など）。
 */
const stepWithRelative: fc.Arbitrary<Step> = fc.oneof(
  step,
  fc.constantFrom('fontSize' as const, 'opacity' as const).map((key) => ({
    kind: 'relative' as const,
    key,
  })),
);

/** 毎回ちがう値（同じ値が別の時点の知らせに出て紛れないように） */
function freshValue(key: Key, n: number): Settings[Key] {
  return key === 'fontSize' || key === 'opacity' ? 1000 + n : `v${n}`;
}

interface World {
  /** 接続層の設定 */
  srv: Settings;
  /** 画面に出ている値 */
  form: Settings;
  /** 項目ごとの「最後に誰かが入れた値」（利用者の操作・外の変更の時刻順） */
  intent: Settings;
  events: Settings[];
  replies: (() => void)[];
}

/** 接続層: changed があればその項目だけを変え、知らせを出し、入れた設定を返す */
function apply(w: World, requested: Settings, changed?: readonly string[]): Settings {
  w.srv =
    changed === undefined
      ? { ...requested }
      : {
          ...w.srv,
          ...Object.fromEntries(changed.map((k) => [k, requested[k as SyncKey]])),
        };
  w.events.push({ ...w.srv });
  return { ...w.srv };
}

interface Window {
  /** 利用者が key を value にして欄を離れた（change → submit） */
  userSet(key: Key, value: Settings[Key]): void;
  /** 知らせが届いた（render） */
  receive(s: Settings): void;
}

/** 今の設定画面（settingsSync を使う） */
function syncedWindow(w: World): Window {
  const sync = createSettingsSync();
  w.form = sync.receive({ ...w.srv });
  return {
    userSet(key, value) {
      const next = { ...w.form, [key]: value };
      w.form = next;
      const sent = sync.send(next);
      if (sent === null) return;
      const stored = apply(w, sent.payload, sent.changed);
      w.replies.push(() => sync.settled(sent.seq, stored));
    },
    receive(s) {
      w.form = sync.receive(s);
    },
  };
}

/** 直す前の設定画面: 毎回フォーム全体を送り、知らせが来たら欄を全部描き直す */
function naiveWindow(w: World): Window {
  w.form = { ...w.srv };
  return {
    userSet(key, value) {
      w.form = { ...w.form, [key]: value };
      apply(w, { ...w.form });
    },
    receive(s) {
      w.form = { ...s };
    },
  };
}

function run(make: (w: World) => Window, steps: Step[]): World {
  const w: World = {
    srv: { ...DEFAULT_SETTINGS },
    form: { ...DEFAULT_SETTINGS },
    intent: { ...DEFAULT_SETTINGS },
    events: [],
    replies: [],
  };
  const win = make(w);
  let n = 0;
  for (const s of steps) {
    n += 1;
    if (s.kind === 'user') {
      const v = freshValue(s.key, n);
      w.intent = { ...w.intent, [s.key]: v };
      win.userSet(s.key, v);
    } else if (s.kind === 'external') {
      // メモの側のキーなど（設定画面を通らずに接続層が変える）
      const v = freshValue(s.key, n);
      w.intent = { ...w.intent, [s.key]: v };
      w.srv = { ...w.srv, [s.key]: v };
      w.events.push({ ...w.srv });
    } else if (s.kind === 'relative') {
      // step_setting: 接続層の鍵の中で、今の値から一歩変えて知らせる
      const cur = w.srv[s.key];
      const v = s.key === 'fontSize' ? cur + 1 : cur - 5;
      w.intent = { ...w.intent, [s.key]: v };
      w.srv = { ...w.srv, [s.key]: v };
      w.events.push({ ...w.srv });
    } else if (s.kind === 'event') {
      const e = w.events.shift();
      if (e) win.receive(e);
    } else {
      w.replies.shift()?.();
    }
  }
  // 残りの返事と知らせを全部届ける
  for (const r of w.replies.splice(0)) r();
  for (const e of w.events.splice(0)) win.receive(e);
  return w;
}

const pick = (s: Settings) => Object.fromEntries(KEYS.map((k) => [k, s[k]]));

/** 性質: 最後に入れた値が残り、画面もそれを出す */
function converges(make: (w: World) => Window, steps_: fc.Arbitrary<Step> = step) {
  return fc.property(fc.array(steps_, { maxLength: 30 }), (steps) => {
    const w = run(make, steps);
    expect(pick(w.srv)).toEqual(pick(w.intent));
    expect(pick(w.form)).toEqual(pick(w.intent));
  });
}

describe('settingsSync（古い知らせで欄を巻き戻さない。Q-029）', () => {
  it('性質: 知らせがどれだけ遅れても、利用者・外が最後に入れた値が保存され、画面にも出る', () => {
    fc.assert(converges(syncedWindow), { numRuns: 500 });
  });

  it('性質: メモの側のキー（step_setting）が設定画面の保存と入り混じっても、最後の値が残り、画面にも出る', () => {
    fc.assert(converges(syncedWindow, stepWithRelative), { numRuns: 500 });
  });

  it('直す前の手順では、この性質が破れる（テストが不具合を捕まえられることの確かめ）', () => {
    const r = fc.check(converges(naiveWindow), { numRuns: 500 });
    expect(r.failed).toBe(true);
  });

  it('レビューの手順: 色 → 大きさ 20 で Tab → 色の知らせ → フォント、で大きさ 20 が残る', () => {
    const steps: Step[] = [
      { kind: 'user', key: 'theme' }, // 保存 A
      { kind: 'user', key: 'fontSize' }, // 保存 B
      { kind: 'reply' },
      { kind: 'reply' },
      { kind: 'event' }, // A の知らせがここで届く
      { kind: 'user', key: 'fontFamily' }, // 保存 C
    ];
    const naive = run(naiveWindow, steps);
    expect(naive.srv.fontSize).toBe(14); // 直す前: B の大きさが消える
    const w = run(syncedWindow, steps);
    expect(w.srv.fontSize).toBe(1002);
    expect(pick(w.srv)).toEqual(pick(w.intent));
  });

  it('返事待ちの項目は、それより前の知らせでは画面に古い値を出さない', () => {
    const sync = createSettingsSync();
    sync.receive(DEFAULT_SETTINGS);
    const a = sync.send({ ...DEFAULT_SETTINGS, theme: 'nord' });
    const b = sync.send({ ...DEFAULT_SETTINGS, theme: 'nord', fontSize: 20 });
    expect(a?.changed).toEqual(['theme']);
    expect(b?.changed).toEqual(['fontSize']);
    // A の知らせ（大きさは 14 のまま）
    const v = sync.receive({ ...DEFAULT_SETTINGS, theme: 'nord' });
    expect(v.fontSize).toBe(20);
    expect(sync.pendingKeys()).toEqual(['fontSize']);
    // B の知らせで確かめ済み
    sync.receive({ ...DEFAULT_SETTINGS, theme: 'nord', fontSize: 20 });
    expect(sync.pendingKeys()).toEqual([]);
    // 外からの変更はそのまま出る
    expect(sync.receive({ ...DEFAULT_SETTINGS, theme: 'nord', fontSize: 22 }).fontSize).toBe(22);
  });

  it('変えた項目が無ければ送らない。知らせの前には送らない', () => {
    const sync = createSettingsSync();
    expect(sync.send(DEFAULT_SETTINGS)).toBeNull();
    sync.receive(DEFAULT_SETTINGS);
    expect(sync.send({ ...DEFAULT_SETTINGS })).toBeNull();
    // 保存先・大きさ・版は画面で変えない項目なので、送る理由にならない
    expect(sync.send({ ...DEFAULT_SETTINGS, saveDir: '/x' })).toBeNull();
    expect(SYNC_KEYS).not.toContain('saveDir');
  });

  it('送れなかったら返事待ちを外し、知らせの値に戻す', () => {
    const sync = createSettingsSync();
    sync.receive(DEFAULT_SETTINGS);
    const s = sync.send({ ...DEFAULT_SETTINGS, fontSize: 20 });
    sync.failed(s?.seq ?? -1);
    expect(sync.view()?.fontSize).toBe(14);
    expect(sync.pendingKeys()).toEqual([]);
  });

  it('接続層が値を整えた・却下したときは、実際に入った値を待つ', () => {
    const sync = createSettingsSync();
    sync.receive(DEFAULT_SETTINGS);
    const s = sync.send({ ...DEFAULT_SETTINGS, fontColor: '#AABBCC' });
    if (!s) throw new Error('送られていない');
    sync.settled(s.seq, { ...DEFAULT_SETTINGS, fontColor: '#aabbcc' });
    expect(sync.view()?.fontColor).toBe('#aabbcc');
    sync.receive({ ...DEFAULT_SETTINGS, fontColor: '#aabbcc' });
    expect(sync.pendingKeys()).toEqual([]);

    // 知らせが返事より先に届き、値が整えられていた: 返事で確かめ済みにする
    const t = sync.send({ ...DEFAULT_SETTINGS, fontColor: '#112233', hotkey: 'super+l' });
    if (!t) throw new Error('送られていない');
    const stored = { ...DEFAULT_SETTINGS, fontColor: '#112233', hotkey: 'Super+L' };
    sync.receive(stored);
    expect(sync.pendingKeys()).toEqual(['hotkey']);
    sync.settled(t.seq, stored);
    expect(sync.pendingKeys()).toEqual([]);
    expect(sync.view()?.hotkey).toBe('Super+L');
  });
});
