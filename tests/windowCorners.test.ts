// メモのウィンドウの角（Q-024）: Windows 10 では角丸を 0 にする。
import { describe, expect, it } from 'vitest';
import { cornersFor, readPlatformVersion } from '../src/lib/windowCorners';

describe('cornersFor', () => {
  it.each([
    ['10.0.0', 'square'], // Windows 10（20H2 など）
    ['1.0.0', 'square'], // Windows 10 の古い版
    ['13.0.0', 'round'], // Windows 11（21H2）
    ['15.0.0', 'round'], // Windows 11（23H2 など）
    ['0.3.0', 'round'], // Windows 8.1 以前（対象外。今までどおり）
    ['', 'round'],
    ['x.y', 'round'],
  ] as const)('Windows の platformVersion %s は %s', (v, want) => {
    expect(cornersFor('windows', v)).toBe(want);
  });

  it('取れないとき・Windows 以外は丸めたまま', () => {
    expect(cornersFor('windows', null)).toBe('round');
    expect(cornersFor('linux', '10.0.0')).toBe('round');
    expect(cornersFor('mac', '10.0.0')).toBe('round');
  });
});

describe('readPlatformVersion', () => {
  it('User-Agent Client Hints があれば platformVersion を返す', async () => {
    const nav = {
      userAgentData: {
        getHighEntropyValues: async (h: string[]) =>
          h.includes('platformVersion') ? { platformVersion: '15.0.0' } : {},
      },
    };
    await expect(readPlatformVersion(nav)).resolves.toBe('15.0.0');
  });

  it('ない・失敗した・値がないときは null', async () => {
    await expect(readPlatformVersion({})).resolves.toBeNull();
    await expect(readPlatformVersion({ userAgentData: {} })).resolves.toBeNull();
    await expect(
      readPlatformVersion({
        userAgentData: { getHighEntropyValues: () => Promise.reject(new Error('no')) },
      }),
    ).resolves.toBeNull();
    await expect(
      readPlatformVersion({ userAgentData: { getHighEntropyValues: async () => ({}) } }),
    ).resolves.toBeNull();
  });
});
