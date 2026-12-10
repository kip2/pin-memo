// 設定ウィンドウの開き方（Q-029）。ちらつかないよう、ウィンドウは隠したまま作り（tauri.conf.json の
// visible: false）、最初の描画（設定の読み込み・色の決定）が終わってから接続層に見せてもらう。
// DOM に触る部分は main.ts から関数で受け取る（テストでは記録するだけの偽物）。

export interface SettingsStartupDeps {
  /** 待ち受けの登録と設定の読み込み、最初の描画まで */
  load(): Promise<void>;
  /**
   * 最初の描画を確定させる: 読み込み中の印（アニメーションを止める data-loading）を外す。
   * 外す前にスタイルを計算させ、描画後の値から動きが始まらないようにする。
   */
  reveal(): void;
  /** 接続層にウィンドウを見せてもらう */
  ready(): Promise<void>;
  /** 読み込みに失敗したとき（画面に知らせる） */
  onError(e: unknown): void;
}

/**
 * 読み込み → 印を外す → 見せる、の順に行う。読み込みに失敗しても、ウィンドウは必ず見せる
 * （見せないと、利用者からは設定画面が開かないように見えるため）。
 */
export async function startSettingsWindow(deps: SettingsStartupDeps): Promise<void> {
  try {
    await deps.load();
  } catch (e) {
    deps.onError(e);
  }
  deps.reveal();
  try {
    await deps.ready();
  } catch (e) {
    deps.onError(e);
  }
}
