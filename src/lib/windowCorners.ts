// メモのウィンドウの角（Q-024、案 B）。Windows 11 は OS が枠なしウィンドウの角を 8px に丸めるので、
// CSS も 8px に合わせる。Windows 10 は OS が角を丸めず、影と縁が四角いまま残るので、角丸を 0 にする
// （CSS だけ丸めると、四角い影の内側に角の透明な隙間ができて欠けて見えるため）。
import type { Platform } from './hotkeyLabel';

export type Corners = 'round' | 'square';

/**
 * 角の形を決める。platformVersion は WebView2（Chromium）の User-Agent Client Hints の値
 * （`navigator.userAgentData.getHighEntropyValues(['platformVersion'])`）。Windows では
 * 先頭の数が 13 以上なら Windows 11、1〜12（13 より前）なら Windows 10 とみなす（11・12 は今は使われていない）。取れない・読めないときは今までどおり丸める。
 */
export function cornersFor(platform: Platform, platformVersion: string | null): Corners {
  if (platform !== 'windows' || platformVersion === null) return 'round';
  const major = Number.parseInt(platformVersion.split('.')[0] ?? '', 10);
  if (!Number.isFinite(major)) return 'round';
  return major >= 1 && major < 13 ? 'square' : 'round';
}

interface UaDataLike {
  getHighEntropyValues(hints: string[]): Promise<{ platformVersion?: string }>;
}

/** platformVersion を読む。対応していない WebView（WebKitGTK など）や失敗したときは null。 */
export async function readPlatformVersion(nav: object): Promise<string | null> {
  const ua = (nav as { userAgentData?: UaDataLike }).userAgentData;
  if (!ua || typeof ua.getHighEntropyValues !== 'function') return null;
  try {
    const v = await ua.getHighEntropyValues(['platformVersion']);
    return typeof v.platformVersion === 'string' ? v.platformVersion : null;
  } catch {
    return null;
  }
}
