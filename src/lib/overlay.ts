import type { Message } from './chats';
export type Row = Pick<
  Message,
  'author' | 'body' | 'platform' | 'color' | 'parts' | 'badges' | 'role' | 'time'
> & { key: string };
export const defaults = {
  enabled: false,
  background: '#10141e',
  text: '#ffffff',
  opacity: 78,
  gap: 8,
  padding: 12,
  radius: 12,
  margin: 8,
  name: 19,
  size: 19,
  icon: 21,
  emoji: 30,
  count: 12,
  lifetime: 0,
  delay: 0,
  icons: true,
  badges: true,
  emotes: true,
  shadow: true,
  motion: true
};
export type Options = typeof defaults;
export function saved(): Options {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('obs-v1') || '{}') };
  } catch {
    return { ...defaults };
  }
}
