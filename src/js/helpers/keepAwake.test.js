'use strict';

// Usage: node src/js/helpers/keepAwake.test.js
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const coffee = require('grunt-contrib-coffee/node_modules/coffee-script');

async function testKeepAwake(hasVideo) {
  const listeners = new Map();
  const documentListeners = new Map();
  const notifications = [];
  let wakeLock;
  let resolveEnable;
  let rejectEnable;
  let requests = 0;
  let disables = 0;
  class NoSleep {
    constructor() {
      wakeLock = this;
      this.isEnabled = false;
      if (hasVideo) this.noSleepVideo = { muted: false };
    }
    enable() {
      requests++;
      return new Promise((resolve, reject) => {
        resolveEnable = () => { this.isEnabled = true; resolve(); };
        rejectEnable = reject;
      });
    }
    disable() { disables++; this.isEnabled = false; }
  }
  const helpers = {};
  const window = {
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); }
  };
  const document = {
    hidden: false,
    addEventListener(name, callback) { documentListeners.set(name, callback); }
  };
  vm.runInNewContext(coffee.compile(
    fs.readFileSync('src/js/helpers/keepAwake.js.coffee', 'utf8'),
    { bare: true }
  ), {
    helpers, window, document, NoSleep, Promise,
    console: { error() {} },
    Kodi: { execute: (...args) => notifications.push(args) },
    tr: text => text
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const keepAwake = helpers.keepAwake;

  assert.strictEqual(listeners.size, 0);
  keepAwake.configure(true);
  assert.strictEqual(requests, 0);
  listeners.get('touchstart')();
  assert.strictEqual(requests, 1);
  if (hasVideo) assert.strictEqual(wakeLock.noSleepVideo.muted, true);
  listeners.get('click')();
  assert.strictEqual(requests, 1);
  resolveEnable();
  await flush();
  assert.strictEqual(wakeLock.isEnabled, true);
  assert.strictEqual(listeners.size, 0);
  keepAwake.configure(false);
  assert.strictEqual(wakeLock.isEnabled, false);

  keepAwake.configure(true);
  keepAwake.activate();
  assert.strictEqual(requests, 2);
  keepAwake.configure(false);
  resolveEnable();
  await flush();
  assert.strictEqual(wakeLock.isEnabled, false);
  assert.ok(disables >= 3);

  keepAwake.configure(true);
  keepAwake.activate();
  rejectEnable(new Error('denied'));
  await flush();
  assert.strictEqual(notifications.length, 1);
  assert.ok(listeners.has('click'));
  listeners.get('click')();
  resolveEnable();
  await flush();
  assert.strictEqual(wakeLock.isEnabled, true);
  document.hidden = true;
  documentListeners.get('visibilitychange')();
  assert.strictEqual(requests, 4);
  document.hidden = false;
  documentListeners.get('visibilitychange')();
  assert.strictEqual(requests, 5);
  resolveEnable();
  await flush();
  keepAwake.configure(false);
  assert.strictEqual(listeners.size, 0);

  keepAwake.configure(true);
  keepAwake.activate();
  document.hidden = true;
  resolveEnable();
  await flush();
  assert.strictEqual(wakeLock.isEnabled, false);
  document.hidden = false;
  documentListeners.get('visibilitychange')();
  assert.strictEqual(requests, 7);
  resolveEnable();
  await flush();
  assert.strictEqual(wakeLock.isEnabled, true);
  keepAwake.configure(false);
}

async function main() {
  await testKeepAwake(true);
  await testKeepAwake(false);
  console.log('Keep awake tests passed');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
