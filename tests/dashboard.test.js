import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const pause = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test(
  'packaged dashboard boots, switches layouts, searches, and simulates confirmed actions',
  { timeout: 5000 },
  async (t) => {
    const html = readFileSync('build/index.html', 'utf8');
    assert.ok(html.includes('src="/boot-1.js"'));
    const dom = new JSDOM(html, {
      url: 'https://local.invalid/index.html',
      pretendToBeVisual: true
    });
    t.after(() => dom.window.close());
    const w = dom.window;
    for (const prop of [
      'window',
      'document',
      'history',
      'location',
      'navigator',
      'sessionStorage',
      'localStorage',
      'Element',
      'Node',
      'Text',
      'Comment',
      'HTMLElement',
      'HTMLAnchorElement',
      'HTMLFormElement',
      'HTMLInputElement',
      'HTMLSelectElement',
      'HTMLTextAreaElement',
      'HTMLMediaElement',
      'Event',
      'CustomEvent',
      'EventTarget',
      'MutationObserver',
      'customElements',
      'getSelection',
      'getComputedStyle',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'addEventListener',
      'removeEventListener',
      'dispatchEvent',
      'pageXOffset',
      'pageYOffset',
      'scrollX',
      'scrollY',
      'CSS',
      'SVGElement'
    ]) {
      Object.defineProperty(globalThis, prop, { configurable: true, value: w[prop] });
    }
    globalThis.IntersectionObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
    globalThis.SVGAElement = w.SVGAElement ?? class {};
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    globalThis.scrollTo = w.scrollTo = () => {};
    const dir = 'build/_app/immutable/entry';
    const entry = (name) =>
      import('../' + dir + '/' + readdirSync(dir).find((s) => s.startsWith(name + '.')));
    const observer = new MutationObserver((events) =>
      events.forEach((e) =>
        e.addedNodes.forEach((node) => {
          if (node.rel === 'stylesheet') node.dispatchEvent(new Event('load'));
        })
      )
    );
    observer.observe(document.head, { childList: true });
    t.after(() => observer.disconnect());
    const version = readFileSync('build/boot-1.js', 'utf8').match(/__sveltekit_\w+/)[0];
    globalThis[version] = w[version] = { base: '', version: '1' };
    const kit = await entry('start');
    kit.init(w[version]);
    const app = await entry('app');
    await kit.start(app, document.querySelector('body > div'));
    await pause(150);
    const get = (sel) => document.querySelector(sel);
    const click = async (sel) => {
      assert.ok(get(sel), sel + ' missing. ' + document.body.textContent.slice(0, 300));
      get(sel).click();
      await pause();
    };
    assert.equal(get('h1')?.textContent, 'Connect streams');
    await click('button.demo');
    assert.equal(document.querySelectorAll('.line').length, 24);
    await click('[aria-label="Columns"]');
    assert.equal(document.querySelectorAll('.feed').length, 3);
    await click('.line');
    await click('dialog .action');
    await click('dialog .danger');
    assert.ok(get('.removed'));
    await click('[aria-label="Merged"]');
    await click('[aria-label="Search"]');
    const input = get('.find input');
    input.value = 'mossy';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await pause();
    assert.equal(document.querySelectorAll('.line').length, 3);
    await click('button.demo');
    assert.ok(get('form'));
  }
);
