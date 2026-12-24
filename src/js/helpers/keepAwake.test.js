'use strict';

// Usage: node src/js/helpers/keepAwake.test.js
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const coffee = require('grunt-contrib-coffee/node_modules/coffee-script');

const source = coffee.compile(
  fs.readFileSync('src/js/helpers/keepAwake.js.coffee', 'utf8'),
  { bare: true }
);
const flush = () => new Promise(resolve => setImmediate(resolve));

function createHarness(supported = true) {
  const listeners = new Map();
  const documentListeners = new Map();
  const notifications = [];
  const requests = [];
  const helpers = {};
  const document = {
    hidden: false,
    addEventListener(name, callback) { documentListeners.set(name, callback); }
  };
  const navigator = supported ? {
    wakeLock: {
      request(type) {
        assert.strictEqual(type, 'screen');
        return new Promise((resolve, reject) => requests.push({ resolve, reject }));
      }
    }
  } : {};
  const window = {
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); }
  };
  vm.runInNewContext(source, {
    helpers, window, document, navigator, Promise, Error,
    console: { error() {} },
    Kodi: { execute: (...args) => notifications.push(args) },
    tr: text => text
  });
  return { keepAwake: helpers.keepAwake, document, documentListeners, listeners, notifications, requests };
}

function createLock(releaseResult = () => Promise.resolve()) {
  const callbacks = [];
  return {
    released: false,
    releases: 0,
    addEventListener(name, callback) {
      assert.strictEqual(name, 'release');
      callbacks.push(callback);
    },
    release() {
      this.releases++;
      return releaseResult().then(() => this.revoke());
    },
    revoke() {
      this.released = true;
      callbacks.forEach(callback => callback());
    }
  };
}

async function main() {
  const h = createHarness();
  h.keepAwake.configure(true);
  assert.strictEqual(h.requests.length, 1);
  h.keepAwake.configure(true);
  assert.strictEqual(h.requests.length, 1);
  const first = createLock();
  h.requests[0].resolve(first);
  await flush();
  h.document.hidden = true;
  first.revoke();
  h.documentListeners.get('visibilitychange')();
  assert.strictEqual(h.requests.length, 1);
  h.document.hidden = false;
  h.documentListeners.get('visibilitychange')();
  assert.strictEqual(h.requests.length, 2);
  const second = createLock();
  h.requests[1].resolve(second);
  await flush();
  h.keepAwake.configure(false);
  await flush();
  assert.strictEqual(second.releases, 1);
  assert.strictEqual(h.listeners.size, 0);

  h.keepAwake.configure(true);
  assert.strictEqual(h.requests.length, 3);
  h.keepAwake.configure(false);
  const late = createLock();
  h.requests[2].resolve(late);
  await flush();
  assert.strictEqual(late.releases, 1);

  h.keepAwake.configure(true);
  h.requests[3].reject(new Error('denied'));
  await flush();
  assert.strictEqual(h.notifications.length, 1);
  assert.ok(h.listeners.has('click'));
  h.listeners.get('click')();
  assert.strictEqual(h.requests.length, 5);
  const retry = createLock();
  h.requests[4].resolve(retry);
  await flush();
  assert.strictEqual(h.listeners.size, 0);
  retry.revoke();
  assert.strictEqual(h.notifications.length, 2);
  assert.ok(h.listeners.has('click'));
  h.keepAwake.configure(false);

  const unsupported = createHarness(false);
  unsupported.keepAwake.configure(true);
  assert.strictEqual(unsupported.notifications.length, 1);
  assert.match(unsupported.notifications[0][1], /HTTPS/);
  assert.strictEqual(unsupported.listeners.size, 0);

  const race = createHarness();
  race.keepAwake.configure(true);
  race.document.hidden = true;
  let finishRelease;
  const hidden = createLock(() => new Promise(resolve => { finishRelease = resolve; }));
  race.requests[0].resolve(hidden);
  await flush();
  race.document.hidden = false;
  race.documentListeners.get('visibilitychange')();
  assert.strictEqual(race.requests.length, 1);
  finishRelease();
  await flush();
  assert.strictEqual(race.requests.length, 2);
  const visible = createLock();
  race.requests[1].resolve(visible);
  await flush();
  race.keepAwake.configure(false);

  const releaseError = createHarness();
  releaseError.keepAwake.configure(true);
  releaseError.requests[0].resolve(createLock(() => Promise.reject(new Error('release failed'))));
  await flush();
  releaseError.keepAwake.configure(false);
  await flush();
  assert.match(releaseError.notifications[0][1], /release/);
  console.log('Keep awake tests passed');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
