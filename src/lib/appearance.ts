// 表示モード（F-014）と OS のテーマ、テーマの持つ配色から、使う配色を決める。
// core（Rust）の theme::resolve_scheme と同じ決め方。
import { hasBothSchemes, type Scheme, type Theme } from './themes';

export type AppearanceMode = 'system' | 'light' | 'dark';

export interface ResolvedScheme {
  scheme: Scheme;
  /** テーマが片方の配色しか持たず、表示モードに従わないとき true */
  fixed: boolean;
}

export function resolveScheme(mode: AppearanceMode, osDark: boolean, theme: Theme): ResolvedScheme {
  if (!hasBothSchemes(theme)) {
    if (theme.variants.dark) return { scheme: 'dark', fixed: true };
    if (theme.variants.light) return { scheme: 'light', fixed: true };
  }
  const scheme: Scheme = mode === 'system' ? (osDark ? 'dark' : 'light') : mode;
  return { scheme, fixed: false };
}
