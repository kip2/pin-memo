// 設定画面と接続層の設定の食い違いを防ぐ（Q-029）。
//
// 設定画面は値を変えるたびにすぐ保存し、接続層は保存のたびに settings-changed を送る。
// 知らせは保存の返事より遅れて届くことがある（WebView2）。そのため、前の保存の知らせが
// あとの保存の送信のあとに届き、確定済みの欄を古い値に巻き戻すことがあった。
// また、メモの側から文字の大きさなどが変わる経路（PR #28）では、設定画面の外で値が変わる。
//
// そこで、項目ごとに「送ったが、まだ知らせで確かめていない値（返事待ち）」を持つ。
// - 知らせを受けたら、返事待ちの値と同じになった項目は確かめ済みとして外す。
//   返事待ちの項目は、それより前の知らせでは描き直さない（送った値を出し続ける）。
//   返事待ちでない項目は、知らせの値（外からの変更を含む）を出す。
// - 保存するときは、画面に出している値と違う項目（＝利用者が変えた項目）だけを返事待ちに
//   加え、その項目だけを接続層に変えてもらう（update_settings の changed）。ほかの項目は
//   接続層の今の値のままになるので、画面が知らない間に外で変わった値を上書きしない。
// - 保存の返事で、接続層が実際に入れた値（整形・却下のあとの値）が分かれば、返事待ちの値を
//   それに置き換える（知らせと突き合わせられるようにする）。送るのに失敗したら返事待ちから外す。
import type { Settings } from './settings';

/** 設定画面で変える項目（保存先・大きさ・版は画面では変えない） */
export const SYNC_KEYS = [
  'theme',
  'appearance',
  'hotkey',
  'fontSize',
  'fontFamily',
  'fontColor',
  'opacity',
  'autostart',
  'vimMode',
] as const;

export type SyncKey = (typeof SYNC_KEYS)[number];

interface Pending {
  value: Settings[SyncKey];
  seq: number;
}

export interface SettingsSync {
  /** 知らせ（settings-changed）を受ける。画面に出す設定を返す。 */
  receive(s: Settings): Settings;
  /** 画面に出す設定（最後の知らせに返事待ちの値を重ねたもの）。知らせをまだ受けていなければ null */
  view(): Settings | null;
  /**
   * 画面の値 next を保存する。変わった項目が無ければ null。
   * あれば番号と、送る設定（最後の知らせ＋返事待ちの値）と、変えた項目を返す。
   */
  send(next: Settings): { seq: number; payload: Settings; changed: SyncKey[] } | null;
  /** 保存の返事。stored は接続層が実際に入れた設定（分かれば） */
  settled(seq: number, stored?: Settings): void;
  /** 保存に失敗した。その保存の返事待ちを外す */
  failed(seq: number): void;
  /** 返事待ちの項目（テスト・表示用） */
  pendingKeys(): SyncKey[];
}

export function createSettingsSync(): SettingsSync {
  let server: Settings | null = null;
  let seq = 0;
  const pending = new Map<SyncKey, Pending>();

  const view = (): Settings | null => {
    if (server === null) return null;
    const v: Settings = { ...server, windowSize: { ...server.windowSize } };
    for (const [k, p] of pending) (v as unknown as Record<SyncKey, unknown>)[k] = p.value;
    return v;
  };

  return {
    receive(s) {
      server = s;
      for (const [k, p] of [...pending]) {
        if (s[k] === p.value) pending.delete(k);
      }
      return view() as Settings;
    },
    view,
    send(next) {
      const shown = view();
      if (shown === null) return null;
      const changed = SYNC_KEYS.filter((k) => next[k] !== shown[k]);
      if (changed.length === 0) return null;
      seq += 1;
      for (const k of changed) pending.set(k, { value: next[k], seq });
      return { seq, payload: view() as Settings, changed };
    },
    settled(n, stored) {
      if (stored === undefined) return;
      for (const [k, p] of [...pending]) {
        if (p.seq !== n) continue;
        // 知らせがもう届いて同じ値なら外す。そうでなければ、実際に入った値を待つ
        if (server !== null && server[k] === stored[k]) pending.delete(k);
        else pending.set(k, { value: stored[k], seq: n });
      }
    },
    failed(n) {
      for (const [k, p] of [...pending]) if (p.seq === n) pending.delete(k);
    },
    pendingKeys: () => [...pending.keys()],
  };
}
