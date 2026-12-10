// @tauri-apps/api/app の偽物（プレビュー用。Q-026・Q-027）。版は package.json のものを返す。
import pkg from '../../package.json';

export function getVersion(): Promise<string> {
  return Promise.resolve(pkg.version);
}
