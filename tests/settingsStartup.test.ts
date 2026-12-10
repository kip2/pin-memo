import { describe, expect, it } from 'vitest';
import { startSettingsWindow } from '../src/lib/settingsStartup';

function recorder(fail: { load?: boolean; ready?: boolean } = {}) {
  const log: string[] = [];
  const deps = {
    async load() {
      log.push('load:start');
      await Promise.resolve();
      if (fail.load) throw new Error('読めない');
      log.push('load:done');
    },
    reveal: () => void log.push('reveal'),
    async ready() {
      log.push('ready');
      if (fail.ready) throw new Error('見せられない');
    },
    onError: (e: unknown) => void log.push(`error:${(e as Error).message}`),
  };
  return { log, deps };
}

describe('設定ウィンドウの開き方（ちらつき対策、Q-029、イシュー #25）', () => {
  it('最初の描画が終わってから印を外し、そのあとでウィンドウを見せる', async () => {
    const { log, deps } = recorder();
    await startSettingsWindow(deps);
    expect(log).toEqual(['load:start', 'load:done', 'reveal', 'ready']);
  });

  it('読み込みに失敗しても、知らせたうえでウィンドウは見せる', async () => {
    const { log, deps } = recorder({ load: true });
    await startSettingsWindow(deps);
    expect(log).toEqual(['load:start', 'error:読めない', 'reveal', 'ready']);
  });

  it('見せる呼び出しの失敗は知らせるだけで、投げない', async () => {
    const { log, deps } = recorder({ ready: true });
    await expect(startSettingsWindow(deps)).resolves.toBeUndefined();
    expect(log.at(-1)).toBe('error:見せられない');
  });
});
