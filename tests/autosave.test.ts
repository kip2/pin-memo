import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AUTOSAVE_DELAY_MS, createAutosaver } from '../src/lib/autosave';
import { fakeTimers } from './helpers/fakeTimers';

interface Settle {
  resolve: (ok: boolean | undefined) => void;
  reject: (e: unknown) => void;
}

function setup(initial = '') {
  const timers = fakeTimers();
  const saved: string[] = [];
  const a = createAutosaver({ save: (t) => void saved.push(t), timers, initial });
  return { a, timers, saved };
}

describe('autosave（F-005）', () => {
  it('入力が止まって 500 ミリ秒で、最後の入力だけを保存する', () => {
    const { a, timers, saved } = setup();
    a.input('a');
    timers.advance(AUTOSAVE_DELAY_MS - 1);
    a.input('ab');
    timers.advance(AUTOSAVE_DELAY_MS - 1);
    expect(saved).toEqual([]);
    timers.advance(1);
    expect(saved).toEqual(['ab']);
    expect(a.hasPending()).toBe(false);
  });

  it('flush は送っていない入力があるときだけ送る。always なら今の本文を必ず送る', async () => {
    const { a, timers, saved } = setup('起動時');
    await a.flush();
    expect(saved).toEqual([]);
    a.input('x');
    await a.flush();
    expect(saved).toEqual(['x']);
    expect(timers.count()).toBe(0);
    await a.flush(true);
    expect(saved).toEqual(['x', 'x']);
  });

  it('freeze のあとの入力は無視する（TLA+: Flush のあと Type しない）', () => {
    const { a, timers, saved } = setup('a');
    a.freeze();
    a.input('b');
    timers.advance(AUTOSAVE_DELAY_MS * 2);
    expect(saved).toEqual([]);
    expect(a.current()).toBe('a');
  });

  it('dispose はタイマーを止める', () => {
    const { a, timers, saved } = setup();
    a.input('a');
    a.dispose();
    timers.advance(AUTOSAVE_DELAY_MS * 2);
    expect(saved).toEqual([]);
  });

  it('前に送った中身と同じなら送らない（打って消したときなど）。always なら送る', async () => {
    const { a, timers, saved } = setup('起動時');
    a.input('起動時x');
    a.input('起動時');
    timers.advance(AUTOSAVE_DELAY_MS);
    expect(saved).toEqual([]);
    expect(a.hasPending()).toBe(false);
    a.input('x');
    timers.advance(AUTOSAVE_DELAY_MS);
    a.input('x');
    await a.flush();
    expect(saved).toEqual(['x']);
    await a.flush(true);
    expect(saved).toEqual(['x', 'x']);
  });

  it('届かなかったら（save が false か失敗）、次は同じ中身でも送る', async () => {
    const timers = fakeTimers();
    const saved: string[] = [];
    let result: 'ok' | 'false' | 'throw' = 'false';
    const a = createAutosaver({
      timers,
      save: (t) => {
        saved.push(t);
        if (result === 'throw') return Promise.reject(new Error('x'));
        return result === 'ok';
      },
    });
    a.input('a');
    await a.flush();
    a.input('a');
    result = 'throw';
    await expect(a.flush()).rejects.toThrow('x');
    a.input('a');
    result = 'ok';
    await a.flush();
    a.input('a');
    await a.flush();
    expect(saved).toEqual(['a', 'a', 'a']);
  });

  it.each([
    ['失敗（reject）', (s: Settle) => s.reject(new Error('x'))],
    ['false', (s: Settle) => s.resolve(false)],
  ])('古い送信が遅れて届かなかった（%s）とき、新しい送信を忘れない', async (_, fail) => {
    const timers = fakeTimers();
    const saved: string[] = [];
    const pending: Settle[] = [];
    const a = createAutosaver({
      timers,
      save: (t) => {
        saved.push(t);
        // 3 回目からはすぐ届いたことにする（送ってしまったら、待たずに比べで落とす）
        if (pending.length >= 2) return true;
        return new Promise<boolean | undefined>((resolve, reject) => {
          pending.push({ resolve, reject });
        });
      },
    });
    const settle = (i: number): Settle => {
      const s = pending[i];
      if (!s) throw new Error(`${i} 回目の送信がない`);
      return s;
    };
    a.input('a');
    const first = a.flush().catch(() => {});
    a.input('b');
    const second = a.flush();
    // 'a' の失敗が 'b' を送ったあとに届く。前に送った中身（'b'）を忘れてはいけない
    fail(settle(0));
    await first;
    settle(1).resolve(true);
    await second;
    // 'b' に戻しても、もう送ってあるので送らない
    a.input('b');
    await a.flush();
    expect(saved).toEqual(['a', 'b']);
  });

  it('本文を関数で渡すと、読むのは送るときだけ', async () => {
    const { a, timers, saved } = setup();
    let body = '';
    let reads = 0;
    const reader = () => {
      reads++;
      return body;
    };
    for (const ch of 'abcde') {
      body += ch;
      a.input(reader);
    }
    expect(reads).toBe(0);
    timers.advance(AUTOSAVE_DELAY_MS);
    expect(reads).toBe(1);
    expect(saved).toEqual(['abcde']);
    // 送ったあとは読んだ本文を持つ（凍結のあとに本文が変わっても、current は送った中身）
    body = 'zzz';
    expect(a.current()).toBe('abcde');
  });

  it('既定のタイマーでも保存される', async () => {
    const saved: string[] = [];
    const a = createAutosaver({ save: (t) => void saved.push(t), delayMs: 1 });
    a.input('real');
    await new Promise((r) => setTimeout(r, 20));
    expect(saved).toEqual(['real']);
  });

  // 基本設計 7.2 の性質
  const op = fc.oneof(
    fc.record({ kind: fc.constant('type' as const), text: fc.string({ maxLength: 5 }) }),
    fc.record({ kind: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 1200 }) }),
  );

  it('性質: 保存の回数は入力の回数以下。flush のあと core が持つ中身は最後の入力', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { maxLength: 40 }), async (ops) => {
        const { a, timers, saved } = setup();
        let typed = 0;
        let last: string | null = null;
        for (const o of ops) {
          if (o.kind === 'type') {
            a.input(o.text);
            typed++;
            last = o.text;
          } else timers.advance(o.ms);
        }
        expect(saved.length).toBeLessThanOrEqual(typed);
        await a.flush();
        // 同じ中身は送らないので、最後に送った中身（なければ起動時の中身）が最後の入力（SentIsLatest）
        expect(saved.at(-1) ?? '').toBe(last ?? '');
        // 続けて同じ中身を 2 回送らない
        for (let i = 1; i < saved.length; i++) expect(saved[i]).not.toBe(saved[i - 1]);
        expect(a.hasPending()).toBe(false);
      }),
    );
  });

  it('性質: 保存される中身は、どれもいつか入力された中身', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
        const { a, timers, saved } = setup();
        const typed = new Set<string>();
        for (const o of ops) {
          if (o.kind === 'type') {
            a.input(o.text);
            typed.add(o.text);
          } else timers.advance(o.ms);
        }
        for (const s of saved) expect(typed.has(s)).toBe(true);
      }),
    );
  });
});
