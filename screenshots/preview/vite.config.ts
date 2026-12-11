// スクリーンショット用のプレビューのビルド設定（開発用。Q-026）。
// 本番の vite.config.ts とは別の設定で、Tauri の API を偽物（fakeCore.ts・fakeEvent.ts）に差し替える。
// 出力は screenshots/build（git に入れない）。本番のビルド（dist）には何も足さない。
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** 画面のコードの後に sceneHooks.ts を読み込ませる */
function sceneHooks(): Plugin {
  return {
    name: 'pin-memo-preview-scene-hooks',
    transformIndexHtml: {
      // Vite が HTML の <script> を束ねる前に足す
      order: 'pre',
      handler: (html) =>
        html.replace(
          '</body>',
          '<script type="module" src="/screenshots/preview/sceneHooks.ts"></script></body>',
        ),
    },
  };
}

export default defineConfig({
  root: here('../..'),
  base: './',
  clearScreen: false,
  plugins: [sceneHooks()],
  resolve: {
    alias: {
      '@tauri-apps/api/app': here('./fakeApp.ts'),
      '@tauri-apps/api/core': here('./fakeCore.ts'),
      '@tauri-apps/api/event': here('./fakeEvent.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: here('../build'),
    emptyOutDir: true,
    sourcemap: false,
    minify: false,
    rollupOptions: {
      input: {
        memo: here('../../index.html'),
        settings: here('../../settings.html'),
        shortcuts: here('../../shortcuts.html'),
      },
    },
  },
});
