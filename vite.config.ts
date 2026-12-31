import { defineConfig } from 'vitest/config';

// Tauri の開発サーバーは固定のポートを使う（tauri.conf.json の devUrl と合わせる）
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: {
    target: 'es2022',
    // リリースにソースマップは入れない。WebView2・WebKitGTK は modulepreload に対応しているので
    // ポリフィルを入れない（詳細設計 8.3）
    sourcemap: false,
    minify: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        memo: 'index.html',
        settings: 'settings.html',
        shortcuts: 'shortcuts.html',
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/windowCorners.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**', 'src/memo/controller.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80 },
    },
  },
});
