'use strict';

// Usage: node src/js/clock/clock-screensaver.test.js

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const coffee = require('grunt-contrib-coffee/node_modules/coffee-script');

const helpers = {};
let coarsePointer = true;
let fullscreenRequests = 0;
let fullscreenError = null;
let notifications = 0;
const fullscreenWindow = { matchMedia: () => ({ matches: coarsePointer }) };
const fullscreenDocument = {
  fullscreenEnabled: true,
  fullscreenElement: null,
  documentElement: {
    requestFullscreen(options) {
      fullscreenRequests++;
      assert.strictEqual(options.navigationUI, 'hide');
      return { catch(callback) { fullscreenError = callback; } };
    }
  }
};
vm.runInNewContext(coffee.compile(
  fs.readFileSync('src/js/helpers/clockScreensaver.js.coffee', 'utf8'),
  { bare: true }
), { helpers, window: fullscreenWindow, document: fullscreenDocument, console: { warn() {}, error() {} } });

for (const [value, expected] of [
  ['1', 1], ['60', 60], ['2147483', 2147483], [' 15 ', 15],
  ['', null], ['0', null], ['-1', null], ['1.5', null],
  ['1e3', null], ['2147484', null], ['abc', null]
]) {
  assert.strictEqual(helpers.clockScreensaver.parseTimeout(value), expected, value);
}

const notifyFullscreenError = () => { notifications++; };
coarsePointer = false;
helpers.clockScreensaver.requestMobileFullscreen(notifyFullscreenError);
assert.strictEqual(fullscreenRequests, 0);
coarsePointer = true;
fullscreenDocument.fullscreenElement = {};
helpers.clockScreensaver.requestMobileFullscreen(notifyFullscreenError);
assert.strictEqual(fullscreenRequests, 0);
fullscreenDocument.fullscreenElement = null;
helpers.clockScreensaver.requestMobileFullscreen(notifyFullscreenError);
assert.strictEqual(fullscreenRequests, 1);
fullscreenError(new Error('fullscreen denied'));
assert.strictEqual(notifications, 1);
fullscreenDocument.fullscreenEnabled = false;
helpers.clockScreensaver.requestMobileFullscreen(notifyFullscreenError);
assert.strictEqual(notifications, 2);

let Clock;
let now = 10000;
let nextTimer = 0;
const timers = new Map();
const windowListeners = new Map();
const documentListeners = new Map();
const window = {
  addEventListener(name, callback) { windowListeners.set(name, callback); },
  removeEventListener(name, callback) {
    assert.strictEqual(windowListeners.get(name), callback);
    windowListeners.delete(name);
  }
};
const document = {
  hidden: false,
  addEventListener(name, callback) { documentListeners.set(name, callback); },
  removeEventListener(name, callback) {
    assert.strictEqual(documentListeners.get(name), callback);
    documentListeners.delete(name);
  }
};
class Element {
  constructor() {
    this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach(name => this.classes.add(name)),
      remove: name => this.classes.delete(name)
    };
  }
  attachShadow() {}
  getAttribute(name) {
    return { timeout: '5000', 'clock-boundary-ms': '60000' }[name] || null;
  }
}
class FakeDate {
  getTime() { return now; }
  getTimezoneOffset() { return 0; }
}
const context = {
  HTMLElement: Element,
  Date: FakeDate,
  document,
  window,
  performance: { now: () => now },
  customElements: { define(name, klass) { Clock = klass; } },
  setTimeout(callback, delay) {
    const id = ++nextTimer;
    timers.set(id, { callback, delay });
    return id;
  },
  clearTimeout(id) { timers.delete(id); }
};
vm.runInNewContext(fs.readFileSync('src/js/clock/idle-clock.js', 'utf8'), context);

const clock = new Clock();
clock.render = () => {};
let updates = 0;
clock.updateClock = () => { updates++; };
clock.connectedCallback();
assert.strictEqual(timers.get(clock.idleTimer).delay, 5000);
const idleTimer = timers.get(clock.idleTimer);
timers.delete(clock.idleTimer);
idleTimer.callback();
assert.strictEqual(clock.isIdle, true);
assert.strictEqual(updates, 1);
assert.strictEqual(timers.get(clock.clockTimer).delay, 50000);

now = 60125;
const clockTimer = timers.get(clock.clockTimer);
timers.delete(clock.clockTimer);
clockTimer.callback();
assert.strictEqual(updates, 2);
assert.strictEqual(timers.get(clock.clockTimer).delay, 59875);

const scheduled = clock.clockTimer;
windowListeners.get('mousemove')({ type: 'mousemove' });
assert.strictEqual(clock.isIdle, false);
assert.strictEqual(timers.has(scheduled), false);
assert.strictEqual(timers.get(clock.idleTimer).delay, 5000);

let prevented = false;
let stopped = false;
const touch = {
  type: 'touchstart',
  preventDefault() { prevented = true; },
  stopPropagation() { stopped = true; }
};
windowListeners.get('touchstart')(touch);
assert.strictEqual(prevented, false);
assert.strictEqual(stopped, false);
clock.showClock();
windowListeners.get('touchstart')(touch);
assert.strictEqual(clock.isIdle, false);
assert.strictEqual(prevented, true);
assert.strictEqual(stopped, true);

clock.disconnectedCallback();
assert.strictEqual(timers.size, 0);
assert.strictEqual(windowListeners.size, 0);
assert.strictEqual(documentListeners.size, 0);

console.log('Clock screensaver tests passed');
