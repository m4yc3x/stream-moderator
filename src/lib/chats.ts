export const platforms = ['youtube', 'twitch', 'kick'] as const;
export type Platform = (typeof platforms)[number];
export const names = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' };
export const sites = {
  youtube: 'https://www.youtube.com/',
  twitch: 'https://www.twitch.tv/',
  kick: 'https://kick.com/'
};
export type Message = {
  id: string;
  platform: Platform;
  channel: string;
  reader: string;
  nativeId?: string;
  author: string;
  body: string;
  color?: string;
  parts?: (string | { src: string; alt: string })[];
  badges?: {
    member?: boolean;
    src?: string;
    alt: string;
    path?: string;
    viewBox?: string;
    fill?: string;
  }[];
  time: number;
  role?: string;
  removed?: boolean;
  login?: string;
};

export type FeedState = 'Opening' | 'Watching' | 'Check chat' | 'Closed';
export type Feed = { url: string; state: FeedState; name: string };
export type Draft = Record<Platform, string>;
export const blank = (): Draft => ({ youtube: '', twitch: '', kick: '' });

export function parse(p: Platform, value: string) {
  const raw = value.trim();
  const input =
    raw.includes('/') || raw.includes('.')
      ? new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw)
      : null;
  const host = input?.hostname.replace(/^(www|m)\./, '');
  const parts = input?.pathname.split('/').filter(Boolean) || [];
  let name = raw;
  if (p === 'youtube') {
    if (input) {
      if (host === 'youtu.be') name = parts[0];
      else if (host === 'youtube.com') {
        name = ['watch', 'live_chat'].includes(parts[0])
          ? input.searchParams.get('v') || ''
          : ['live', 'shorts', 'embed'].includes(parts[0])
            ? parts[1]
            : '';
      } else name = '';
    }
    if (!name || !/^[\w-]{11}$/.test(name))
      throw Error('Paste the YouTube stream link, not a channel link.');
    return { name, url: sites[p] + 'live_chat?is_popout=1&v=' + name };
  }
  if (input) {
    name =
      host === (p === 'twitch' ? 'twitch.tv' : 'kick.com')
        ? parts[0] === 'popout' && parts[2] === 'chat'
          ? parts[1]
          : parts[0]
        : '';
  }
  name = (name || '').replace(/^@/, '').toLowerCase();
  if (!(p === 'kick' ? /^[a-z\d_-]{1,40}$/ : /^\w{1,25}$/).test(name))
    throw Error('Enter a ' + names[p] + ' channel name or URL.');
  return { name, url: sites[p] + 'popout/' + name + '/chat' };
}

export function previewMember(messages: Message[], link: string) {
  if (!link.trim()) return;
  let channel;
  try {
    channel = parse('youtube', link).name;
  } catch {
    return;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.platform !== 'youtube' || m.channel !== channel || m.removed) continue;
    const icon = m.badges?.find(
      (b) =>
        b.src &&
        (b.member || /\bmember\b/i.test(b.alt) || (m.role === 'member' && m.badges?.length === 1))
    );
    if (icon) return icon;
  }
}

// Keep Twitch and Kick inputs as entered. YouTube links expire with the session.
export function saveChannels(storage: Storage, channels: Partial<Draft>) {
  const { twitch, kick } = channels;
  if (twitch || kick) storage.setItem('channels', JSON.stringify({ twitch, kick }));
  else storage.removeItem('channels');
}

export function loadChannels(storage: Storage): Draft {
  const draft = blank();
  const raw = storage.getItem('channels');
  if (!raw) return draft;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  for (const p of ['twitch', 'kick'] as const) {
    const value = saved?.[p];
    if (typeof value !== 'string' || !value.trim()) continue;
    try {
      parse(p, value);
      draft[p] = value.trim();
    } catch {
      /* Keep the other valid channel. */
    }
  }
  saveChannels(storage, draft);
  storage.removeItem('resume');
  return draft;
}

// A native row ID is only meaningful inside the page that supplied it.
export function messageKey(m: Message) {
  return [m.platform, m.channel, m.reader, m.id].join(':');
}

export const DEFAULT_HISTORY = 1200;
export const historyOptions = [100, 500, 1200, 2500, 5000, 10000];
export function historyLimit(value: string | null) {
  const limit = Number(value);
  return historyOptions.includes(limit) ? limit : DEFAULT_HISTORY;
}

function historyKey(m: Message) {
  // Virtualized rows and reloaded pages may re-render the same server message.
  // A list index, author, or text is never a stable ID.
  return m.nativeId ? [m.platform, m.channel, 'native', m.nativeId].join(':') : messageKey(m);
}

export function merge(current: Message[], incoming: Message[], limit = DEFAULT_HISTORY) {
  const map = new Map(current.map((m) => [historyKey(m), m]));
  for (const m of incoming) {
    const key = historyKey(m);
    const old = map.get(key);
    map.set(key, old ? { ...m, time: old.time } : m);
  }
  const ordered = Array.from(map.values()).sort((a, b) => a.time - b.time);
  const counts = new Map<Platform, number>();
  const result: Message[] = [];
  for (let i = ordered.length - 1; i >= 0; i--) {
    const m = ordered[i];
    const count = counts.get(m.platform) || 0;
    if (count >= limit) continue;
    counts.set(m.platform, count + 1);
    result.push(m);
  }
  return result.reverse();
}
export function preview() {
  const rows = [
    ['Saffron', 'Made it just in time!'],
    ['tidepool', 'How did we get here already?'],
    ['mossy', 'good morning everyone'],
    ['keylime', 'That was SO close'],
    ['NightOwl', 'ggs 🔥'],
    ['starfall', 'one more round?'],
    ['riverside', 'What map is this?'],
    ['pixelpete', 'That replay was wild'],
    ['ghostlight', 'It’s the new one from last week'],
    ['mossy', 'nice!!'],
    ['zephyr', 'anyone else trying this tonight?'],
    ['drewby', 'That last jump gets me every time'],
    ['kestrel', 'Can someone clip that?'],
    ['Orbit', 'Clip is in the discord'],
    ['tidepool', 'ty!'],
    ['northstar', 'gg chat'],
    ['meadow', 'How long are we live today?'],
    ['Saffron', 'I think another hour or so'],
    ['alex_12', 'I just got here 👋'],
    ['wildcard', 'no way that worked'],
    ['mossy', 'LET’S GO'],
    ['riverside', 'What a finish!'],
    ['pixelpete', 'gggg'],
    ['Ollie', 'Run it back!']
  ];
  const now = Date.now();
  return rows.map(([author, body], i): Message => ({
    id: 'demo-' + i,
    platform: platforms[i % 3],
    channel: 'Demo',
    reader: 'demo',
    author,
    body,
    time: now - (rows.length - i) * 4100,
    role: i === 13 ? 'Moderator' : ''
  }));
}
