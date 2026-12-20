'use strict';

// Usage: node src/js/clock/clock-screensaver.test.js

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const coffee = require('grunt-contrib-coffee/node_modules/coffee-script');

const helpers = {};
vm.runInNewContext(coffee.compile(
  fs.readFileSync('src/js/helpers/clockScreensaver.js.coffee', 'utf8'),
  { bare: true }
), { helpers });

for (const [value, expected] of [
  ['1', 1], ['60', 60], ['2147483', 2147483], [' 15 ', 15],
  ['', null], ['0', null], ['-1', null], ['1.5', null],
  ['1e3', null], ['2147484', null], ['abc', null]
]) {
  assert.strictEqual(helpers.clockScreensaver.parseTimeout(value), expected, value);
}

let Clock;
let now = 10000;
let nextTimer = 0;
let fullscreenRequests = 0;
let fullscreenExits = 0;
let fullscreenError;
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
  fullscreenEnabled: true,
  fullscreenElement: null,
  documentElement: {
    requestFullscreen(options) {
      fullscreenRequests++;
      assert.strictEqual(options.navigationUI, 'hide');
      return { catch(callback) { fullscreenError = callback; } };
    }
  },
  exitFullscreen() {
    fullscreenExits++;
    return { catch(callback) { fullscreenError = callback; } };
  },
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
  attachShadow() { this.shadowRoot = { activeElement: null }; }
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
  console: { error() {} },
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
clock.render = () => {
  clock.fullscreenButton = {
    setAttribute(name, value) { this[name] = value; },
    focus() { this.focused = true; },
    blur() { this.focused = false; }
  };
  clock.fullscreenEnterIcon = {};
  clock.fullscreenExitIcon = {};
  clock.fullscreenErrorEl = {};
};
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
assert.strictEqual(clock.isIdle, true);
windowListeners.get('mousedown')({ type: 'mousedown', composedPath: () => [] });
assert.strictEqual(clock.isIdle, false);
assert.strictEqual(timers.has(scheduled), false);
assert.strictEqual(timers.get(clock.idleTimer).delay, 5000);

let prevented = false;
let stopped = false;
const touch = {
  type: 'touchstart',
  composedPath: () => [],
  preventDefault() { prevented = true; },
  stopPropagation() { stopped = true; }
};
windowListeners.get('touchstart')(touch);
assert.strictEqual(prevented, false);
assert.strictEqual(stopped, false);
clock.showClock();
const buttonTouch = {
  type: 'touchstart',
  composedPath: () => [clock.fullscreenButton],
  preventDefault() { throw new Error('Button touch was prevented'); },
  stopPropagation() { throw new Error('Button touch was stopped'); }
};
windowListeners.get('touchstart')(buttonTouch);
assert.strictEqual(clock.isIdle, true);
windowListeners.get('mousedown')({ type: 'mousedown', composedPath: () => [clock.fullscreenButton] });
assert.strictEqual(clock.isIdle, true);
let tabPrevented = false;
windowListeners.get('keydown')({
  type: 'keydown',
  key: 'Tab',
  preventDefault() { tabPrevented = true; }
});
assert.strictEqual(tabPrevented, true);
assert.strictEqual(clock.fullscreenButton.focused, true);
assert.strictEqual(fullscreenRequests, 0);
const click = { stopPropagation() { stopped = true; } };
clock.toggleFullscreen(click);
assert.strictEqual(fullscreenRequests, 1);
assert.strictEqual(clock.isIdle, true);
document.fullscreenElement = document.documentElement;
documentListeners.get('fullscreenchange')();
assert.strictEqual(clock.fullscreenButton['aria-label'], 'Exit fullscreen');
clock.toggleFullscreen(click);
assert.strictEqual(fullscreenExits, 1);
assert.strictEqual(clock.isIdle, true);
fullscreenError(new Error('denied'));
assert.ok(clock.fullscreenErrorEl.textContent.includes('Unable to change fullscreen'));
document.fullscreenElement = null;
documentListeners.get('fullscreenchange')();
assert.strictEqual(clock.fullscreenButton['aria-label'], 'Enter fullscreen');
assert.strictEqual(clock.fullscreenErrorEl.textContent, '');
stopped = false;
windowListeners.get('touchstart')(touch);
assert.strictEqual(clock.isIdle, false);
assert.strictEqual(prevented, true);
assert.strictEqual(stopped, true);

clock.disconnectedCallback();
assert.strictEqual(timers.size, 0);
assert.strictEqual(windowListeners.size, 0);
assert.strictEqual(documentListeners.size, 0);

console.log('Clock screensaver tests passed');
