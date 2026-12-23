import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOverlay } from '../desktop/overlay.cjs';
import { defaults } from '../src/lib/overlay.ts';
import { resolve } from 'node:path';
test(
  'overlay restricts origins and withholds deleted, held and delayed rows',
  { timeout: 5000 },
  async (t) => {
    const source = createOverlay(resolve('build'), 0);
    t.after(() => source.close());
    const settings = { ...defaults, enabled: true, delay: 1 };
    const url = await source.configure(settings);
    const events = new URL('/events', url);
    assert.equal((await fetch(events, { headers: { Origin: 'https://example.com' } })).status, 403);
    assert.equal((await fetch(new URL('/desktop/main.cjs', url))).status, 404);
    const reader = (await fetch(events)).body.pipeThrough(new TextDecoderStream()).getReader();
    t.after(() => reader.cancel());
    let buffer = '';
    async function next() {
      while (!buffer.includes('\n\n')) {
        const { done, value } = await reader.read();
        assert.ok(!done);
        buffer += value;
      }
      const end = buffer.indexOf('\n\n');
      const payload = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      return JSON.parse(payload.split('data: ')[1]).rows;
    }
    assert.deepEqual(await next(), []);
    const m = { author: 'Alice', time: Date.now(), id: 'same', body: 'hello' };
    source.ingest('youtube', 'video', [m]);
    source.ingest('kick', 'channel', [m]);
    source.ingest('twitch', 'channel', [{ ...m, held: true }]);
    assert.deepEqual(await next(), []);
    source.ingest('youtube', 'video', [{ ...m, removed: true }]);
    assert.deepEqual(await next(), []);
    const rows = await next();
    assert.deepEqual(
      rows.map((r) => r.platform),
      ['kick']
    );
    source.clear('kick');
    assert.deepEqual(await next(), []);
  }
);
