import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AUTOSAVE_DELAY_MS, createAutosaver } from '../src/lib/autosave';
import { fakeTimers } from './helpers/fakeTimers';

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

  it('性質: 保存の回数は入力の回数以下。flush のあと最後の保存は最後の入力', async () => {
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
        if (last !== null) expect(saved.at(-1)).toBe(last);
        else expect(saved).toEqual([]);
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
