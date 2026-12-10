// @tauri-apps/api/event の偽物（プレビュー用。Q-026）。listen した相手に emitFake で知らせを送れる。
type Handler = (e: { event: string; payload: unknown }) => void;

const handlers = new Map<string, Handler[]>();

export function listen(event: string, handler: Handler): Promise<() => void> {
  const list = handlers.get(event) ?? [];
  list.push(handler);
  handlers.set(event, list);
  return Promise.resolve(() => {
    handlers.set(
      event,
      (handlers.get(event) ?? []).filter((h) => h !== handler),
    );
  });
}

export function emitFake(event: string, payload: unknown): void {
  for (const h of handlers.get(event) ?? []) h({ event, payload });
}
