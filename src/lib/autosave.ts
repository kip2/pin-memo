// 入力が止まってから保存する（デバウンス）と、待たずに保存する（flush）。F-005、詳細設計 3.2。
// TLA+ の Type・TimerFire・Hide・Flush に当たる。

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export const AUTOSAVE_DELAY_MS = 500;

export interface AutosaverOptions {
  save: (text: string) => Promise<void> | void;
  delayMs?: number;
  timers?: Timers;
  /** 起動時の本文 */
  initial?: string;
}

export interface Autosaver {
  /** 入力（Type）。タイマーを掛け直す。凍結したあとは無視する。 */
  input(text: string): void;
  /** すぐ保存する。always が真なら、送っていない入力がなくても今の本文を送る（終了時の Flush）。 */
  flush(always?: boolean): Promise<void>;
  /** 送っていない入力があるか（TLA+ の timerArmed） */
  hasPending(): boolean;
  /** 今の本文 */
  current(): string;
  /** 終了のあと入力を受け付けない */
  freeze(): void;
  dispose(): void;
}

export function createAutosaver(opts: AutosaverOptions): Autosaver {
  const timers = opts.timers ?? realTimers;
  const delay = opts.delayMs ?? AUTOSAVE_DELAY_MS;
  let text = opts.initial ?? '';
  let armed = false;
  let frozen = false;
  let handle: unknown;

  const send = (): Promise<void> => {
    if (handle !== undefined) timers.clear(handle);
    handle = undefined;
    armed = false;
    return Promise.resolve(opts.save(text));
  };

  return {
    input(next) {
      if (frozen) return;
      text = next;
      armed = true;
      if (handle !== undefined) timers.clear(handle);
      handle = timers.set(() => {
        handle = undefined;
        if (armed) void send();
      }, delay);
    },
    flush(always = false) {
      if (!armed && !always) return Promise.resolve();
      return send();
    },
    hasPending: () => armed,
    current: () => text,
    freeze() {
      frozen = true;
    },
    dispose() {
      if (handle !== undefined) timers.clear(handle);
      handle = undefined;
    },
  };
}
