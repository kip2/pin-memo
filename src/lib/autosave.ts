// 入力が止まってから保存する（デバウンス）と、待たずに保存する（flush）。F-005、詳細設計 3.2。
// TLA+ の Type・Revert・TimerFire・Hide・Flush に当たる。
//
// キーを打つたびに走るのは、タイマーの掛け直しだけにする（詳細設計 8.1）。本文を関数で渡すと、
// 読むのは送るときだけになる。前に送った中身（TLA+ の sent）と同じなら送らない。

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export const AUTOSAVE_DELAY_MS = 500;

/** 本文そのもの、または送るときに本文を読む関数。 */
export type TextSource = string | (() => string);

export interface AutosaverOptions {
  /** 保存の要求を送る。false を返したら届かなかったとみなし、次は同じ中身でも送る。 */
  save: (text: string) => Promise<boolean | undefined> | boolean | undefined;
  delayMs?: number;
  timers?: Timers;
  /** 起動時の本文 */
  initial?: string;
  /** 前に送った中身と同じだったので送らなかったとき（画面の「保存中…」を戻すため。Q-027） */
  onUnchanged?: () => void;
}

export interface Autosaver {
  /** 入力（Type）。タイマーを掛け直す。凍結したあとは無視する。 */
  input(text: TextSource): void;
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
  let source: TextSource = opts.initial ?? '';
  // 前に送った中身（起動時の本文は core が持っている）。null は「分からない」（次は必ず送る）
  let sent: string | null = opts.initial ?? '';
  let armed = false;
  let frozen = false;
  let handle: unknown;

  const read = (): string => (typeof source === 'string' ? source : source());

  const send = (always: boolean): Promise<void> => {
    if (handle !== undefined) timers.clear(handle);
    handle = undefined;
    armed = false;
    const text = read();
    // 読んだ本文を持っておく（関数のままだと、凍結のあとに本文が変わりうる）
    source = text;
    if (!always && text === sent) {
      opts.onUnchanged?.();
      return Promise.resolve();
    }
    sent = text;
    return Promise.resolve(opts.save(text)).then(
      (ok) => {
        if (ok === false && sent === text) sent = null;
      },
      (e: unknown) => {
        if (sent === text) sent = null;
        throw e;
      },
    );
  };

  return {
    input(next) {
      if (frozen) return;
      source = next;
      armed = true;
      if (handle !== undefined) timers.clear(handle);
      handle = timers.set(() => {
        handle = undefined;
        if (armed) send(false).catch(() => {});
      }, delay);
    },
    flush(always = false) {
      if (!armed && !always) return Promise.resolve();
      return send(always);
    },
    hasPending: () => armed,
    current: read,
    freeze() {
      frozen = true;
    },
    dispose() {
      if (handle !== undefined) timers.clear(handle);
      handle = undefined;
    },
  };
}
