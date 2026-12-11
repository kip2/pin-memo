// 隠したまま作ったウィンドウを、最初の描画が終わってから見せる（ちらつき対策。Q-030。
// 設定ウィンドウの Q-029 と同じ考え方）。

export interface WindowStartup {
  /** 知らせの待ち受けと、最初の値の読み込み・描画 */
  load(): Promise<void>;
  /** 描画の直後（アニメーションを止める印を外すなど） */
  reveal(): void;
  /** 接続層に「見せてよい」と知らせる */
  ready(): Promise<void>;
  /** 読み込みに失敗した（それでもウィンドウは見せる） */
  onError(e: unknown): void;
  /** 次の描画で呼ぶ（既定は requestAnimationFrame） */
  requestFrame?: (fn: () => void) => void;
}

const defaultFrame = (fn: () => void) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn());
  else setTimeout(fn, 0);
};

/** 読み込み → 2 回先の描画（描き終えたあと）→ reveal → ready。失敗しても必ず見せる。 */
export async function startHiddenWindow(s: WindowStartup): Promise<void> {
  try {
    await s.load();
  } catch (e) {
    s.onError(e);
  }
  const frame = s.requestFrame ?? defaultFrame;
  await new Promise<void>((resolve) => frame(() => frame(resolve)));
  s.reveal();
  await s.ready().catch(() => undefined);
}
