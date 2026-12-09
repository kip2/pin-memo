// テスト用の手で進めるタイマー（autosave.ts の Timers）。
import type { Timers } from '../../src/lib/autosave';

export interface FakeTimers extends Timers {
  /** 時間を進め、時間切れのものを呼ぶ */
  advance(ms: number): void;
  /** 待っているタイマーの数 */
  count(): number;
}

export function fakeTimers(): FakeTimers {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    set(fn, ms) {
      const id = nextId++;
      pending.set(id, { at: now + ms, fn });
      return id;
    },
    clear(h) {
      pending.delete(h as number);
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...pending].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && pending.has(id)) {
          pending.delete(id);
          t.fn();
        }
      }
    },
    count: () => pending.size,
  };
}
