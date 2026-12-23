import type { Platform, Message } from './chats';

export type Area = Platform | 'video' | 'account';
type Rect = { x: number; y: number; width: number; height: number };
type Update = {
  key: Area;
  state?: string;
  reason?: string;
  reader?: string;
  channel?: string;
  items?: Omit<Message, 'platform' | 'channel' | 'reader'>[];
  host?: string;
  wide?: boolean;
};
type Studio = {
  overlay(value: import('./overlay').Options): Promise<string>;
  copyOverlay(url: string): Promise<void>;
  setSources(names: Partial<Record<Platform, string>>, p: Platform | null): Promise<void>;
  showPlayer(p: Platform | null): Promise<void>;
  account(p: Platform | null): Promise<void>;
  locate(p: Platform, id: string, channel?: string, reader?: string): Promise<string | undefined>;
  fit(enabled: boolean): Promise<void>;
  reload(key: Area): Promise<void>;
  layout(rects: Partial<Record<Area, Rect>>): void;
  watch(callback: (e: Update) => void): () => void;
};
declare global {
  interface Window {
    studio?: Studio;
  }
}

// Native view coordinates are in CSS pixels at the dashboard's default zoom.
export function geometry() {
  const nodes = new Map<HTMLElement, Area>();
  let frame = 0;
  function report() {
    frame = 0;
    const boxes: Partial<Record<Area, Rect>> = {};
    for (const [node, key] of nodes) {
      if (!node.isConnected) continue;
      const { x, y, width, height } = node.getBoundingClientRect();
      if (width > 0 && height > 0) boxes[key] = { x, y, width, height };
    }
    window.studio?.layout(boxes);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(report);
  }
  function dock(node: HTMLElement, key: Area) {
    const resize = new ResizeObserver(schedule);
    resize.observe(node);
    nodes.set(node, key);
    schedule();
    return {
      update(next: Area) {
        nodes.set(node, next);
        schedule();
      },
      destroy() {
        resize.disconnect();
        nodes.delete(node);
        schedule();
      }
    };
  }
  return { dock, schedule, report };
}
