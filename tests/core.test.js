import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, parse, preview, loadChannels, saveChannels } from '../src/lib/chats.ts';

test('accepts live links and only creates first-party popout URLs', () => {
  for (const input of [
    'AbC_345-890',
    'https://www.youtube.com/watch?v=AbC_345-890&list=test',
    'youtu.be/AbC_345-890?t=20',
    'youtube.com/live/AbC_345-890'
  ]) {
    assert.equal(
      parse('youtube', input).url,
      'https://www.youtube.com/live_chat?is_popout=1&v=AbC_345-890'
    );
  }
  assert.equal(
    parse('twitch', 'https://www.twitch.tv/Example').url,
    'https://www.twitch.tv/popout/example/chat'
  );
  assert.equal(parse('kick', '@Sam-test').url, 'https://kick.com/popout/sam-test/chat');
  for (const p of ['youtube', 'twitch', 'kick']) {
    assert.throws(() => parse(p, 'https://bad.example/something'));
    assert.throws(() => parse(p, 'not a link'));
  }
  assert.throws(() => parse('youtube', 'https://www.youtube.com/@creator/live'));
});
test('merges, updates, sorts and caps messages', () => {
  const [first, second] = preview();
  assert.deepEqual(merge([second], [first, { ...second, removed: true }]), [
    first,
    { ...second, removed: true }
  ]);
  const many = Array.from({ length: 1300 }, (_, i) => ({ id: String(i), time: i }));
  assert.deepEqual(merge([], many), many.slice(100));
});

test('legacy settings preserve links and usernames and forget cleared channels', () => {
  const values = new Map([
    [
      'channels',
      JSON.stringify({
        youtube: 'AbC_345-890',
        twitch: 'https://www.twitch.tv/Example',
        kick: '@Sam-test'
      })
    ],
    ['resume', 'yes']
  ]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  assert.deepEqual(loadChannels(storage), {
    youtube: '',
    twitch: 'https://www.twitch.tv/Example',
    kick: '@Sam-test'
  });
  assert.deepEqual(JSON.parse(values.get('channels')), {
    twitch: 'https://www.twitch.tv/Example',
    kick: '@Sam-test'
  });
  saveChannels(storage, { twitch: 'User_1', kick: 'https://kick.com/Sam-test/?ref=share' });
  assert.deepEqual(loadChannels(storage), {
    youtube: '',
    twitch: 'User_1',
    kick: 'https://kick.com/Sam-test/?ref=share'
  });
  assert.equal(parse('kick', 'kick.com/Sam-test/?ref=share').name, 'sam-test');
  assert.equal(parse('twitch', 'twitch.tv/User_1').name, 'user_1');
  saveChannels(storage, { youtube: 'AbC_345-890', kick: 'sam-test' });
  assert.deepEqual(loadChannels(storage), { youtube: '', twitch: '', kick: 'sam-test' });
  saveChannels(storage, { youtube: 'AbC_345-890' });
  assert.equal(values.has('channels'), false);
  values.set('channels', '{');
  assert.deepEqual(loadChannels(storage), { youtube: '', twitch: '', kick: '' });
});

test('matching IDs and identical comments stay with their own platform and channel', () => {
  const first = { ...preview()[0], nativeId: '1', id: '1' };
  const another = { ...first, platform: 'twitch' };
  const otherChannel = { ...another, channel: 'other' };
  const updated = { ...first, reader: 'refreshed', id: '2', time: first.time + 100 };
  const history = merge([first, another, otherChannel], [updated]);
  assert.deepEqual(history, [{ ...updated, time: first.time }, another, otherChannel]);
  const extra = { ...another, nativeId: '2', id: '2' };
  assert.deepEqual(merge([first, another], [extra], 1), [first, extra]);
});

test('preview membership icon follows only the selected YouTube stream', async () => {
  const { previewMember } = await import('../src/lib/chats.ts');
  const badge = { member: true, alt: 'Loyalty', src: 'https://yt3.ggpht.com/one' };
  const rows = [
    { platform: 'youtube', channel: 'abcdefghijk', badges: [badge] },
    { platform: 'youtube', channel: '12345678901', badges: [{ src: 'other', alt: 'Moderator' }] }
  ];
  assert.equal(previewMember(rows, 'https://youtu.be/abcdefghijk'), badge);
  for (const link of ['', 'invalid', '12345678901'])
    assert.equal(previewMember(rows, link), undefined);
});
