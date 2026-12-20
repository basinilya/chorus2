class IdleClock extends HTMLElement {
  static get observedAttributes() {
    return ['title'];
  }

  constructor() {
    super();
    this.DEBUG = false;
    this.attachShadow({ mode: 'open' });
    this.idleTimer = null;
    this.clockTimer = null;
    this.isIdle = false;

    this.resetTimer = this.resetTimer.bind(this);
    this.updateClock = this.updateClock.bind(this);
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.logPageLifecycle = this.logPageLifecycle.bind(this);
    this.toggleFullscreen = this.toggleFullscreen.bind(this);
    this.updateFullscreenButton = this.updateFullscreenButton.bind(this);
  }

  connectedCallback() {
    this.timeout = parseInt(this.getAttribute('timeout'), 10) || 10000;
    const boundary = this.getAttribute('clock-boundary-ms');
    this.clockBoundaryMs = boundary === null ? 1000 : Number(boundary);
    if (!Number.isInteger(this.clockBoundaryMs) || this.clockBoundaryMs < 1 || this.clockBoundaryMs > 2147483647) {
      throw new RangeError('clock-boundary-ms must be an integer between 1 and 2147483647 milliseconds');
    }

    this.debug('connected', { timeoutMs: this.timeout, boundaryMs: this.clockBoundaryMs });
    this.render();
    this.setupListeners();
    this.resetTimer();
  }

  disconnectedCallback() {
    this.debug('disconnected');
    this.removeListeners();
    clearTimeout(this.idleTimer);
    clearTimeout(this.clockTimer);
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'title' && this.titleEl) {
      this.titleEl.textContent = newValue || '';
    }
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: #000000;
          color: #ffffff;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          z-index: 2147483647;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          user-select: none;
          opacity: 0;
          pointer-events: none;
        }

        :host(.clock-shown) {
          transition: opacity 0.5s ease-in-out;
        }

        :host(.active) {
          opacity: 1;
          pointer-events: auto;
        }

        .fullscreen {
          width: 48px;
          height: 48px;
          padding: 12px;
          margin: 0 0 2vh;
          border: 0;
          background: transparent;
          color: #888888;
          cursor: pointer;
        }

        .fullscreen svg {
          width: 100%;
          height: 100%;
          fill: currentColor;
        }

        .fullscreen svg[hidden] {
          display: none;
        }

        .fullscreen-error {
          color: #cccccc;
          text-align: center;
          margin: 0 1em 2vh;
        }

        .fullscreen-error:empty {
          display: none;
        }

        .title {
          font-size: 2.5vw;
          color: #888888;
          margin-bottom: 2vh;
          text-align: center;
        }

        .title:empty {
          display: none;
        }

        .time {
          font-size: 16vw;
          color: #888888;
          font-weight: 200;
          letter-spacing: 0.05em;
          line-height: 1;
          font-variant-numeric: tabular-nums;
        }

        .date {
          font-size: 2.5vw;
          color: #888888;
          margin-top: 2vh;
          text-transform: capitalize;
        }
      </style>
      <button class="fullscreen" id="fullscreen" type="button" tabindex="-1">
        <svg id="fullscreen-enter" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6v2H5v4zm12-6h6v6h-2V5h-4zM3 15h2v4h4v2H3zm16 0h2v6h-6v-2h4z"/></svg>
        <svg id="fullscreen-exit" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M3 7h4V3h2v6H3zm12-4h2v4h4v2h-6zM3 15h6v6H7v-4H3zm12 0h6v2h-4v4h-2z"/></svg>
      </button>
      <div class="fullscreen-error" id="fullscreen-error" role="status"></div>
      <div class="title" id="title"></div>
      <div class="time" id="time">00:00:00</div>
      <div class="date" id="date"></div>
    `;

    this.fullscreenButton = this.shadowRoot.getElementById('fullscreen');
    this.fullscreenButton.addEventListener('click', this.toggleFullscreen);
    this.fullscreenEnterIcon = this.shadowRoot.getElementById('fullscreen-enter');
    this.fullscreenExitIcon = this.shadowRoot.getElementById('fullscreen-exit');
    this.fullscreenErrorEl = this.shadowRoot.getElementById('fullscreen-error');
    this.updateFullscreenButton();
    this.titleEl = this.shadowRoot.getElementById('title');
    this.titleEl.textContent = this.getAttribute('title') || '';
    this.timeEl = this.shadowRoot.getElementById('time');
    this.dateEl = this.shadowRoot.getElementById('date');
  }

  setupListeners() {
    const events = ['mousemove', 'mousedown', 'scroll'];
    events.forEach(event => {
      window.addEventListener(event, this.resetTimer, { passive: true });
    });
    window.addEventListener('keydown', this.resetTimer);
    window.addEventListener('touchstart', this.resetTimer, { capture: true, passive: false });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('fullscreenchange', this.updateFullscreenButton);
    window.addEventListener('pageshow', this.logPageLifecycle);
    window.addEventListener('pagehide', this.logPageLifecycle);
  }

  removeListeners() {
    const events = ['mousemove', 'mousedown', 'scroll'];
    events.forEach(event => {
      window.removeEventListener(event, this.resetTimer);
    });
    window.removeEventListener('keydown', this.resetTimer);
    window.removeEventListener('touchstart', this.resetTimer, true);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('fullscreenchange', this.updateFullscreenButton);
    window.removeEventListener('pageshow', this.logPageLifecycle);
    window.removeEventListener('pagehide', this.logPageLifecycle);
  }

  debug(event, details = {}) {
    if (!this.DEBUG) return;
    console.debug('[idle-clock]', event, {
      elapsedMs: Math.round(performance.now()),
      idle: this.isIdle,
      visibility: document.visibilityState,
      ...details
    });
  }

  logPageLifecycle(event) {
    this.debug(event.type, { persisted: event.persisted });
  }

  resetTimer(event) {
    if (this.isIdle && event) {
      if (event.type === 'mousemove') return;
      if (event.type === 'keydown' && event.key === 'Tab') {
        event.preventDefault();
        this.fullscreenButton.focus();
        return;
      }
      if (event.composedPath().includes(this.fullscreenButton)) return;
    }
    this.lastActivity = {
      type: event ? event.type : 'initial',
      elapsedMs: Math.round(performance.now())
    };
    if (this.isIdle) {
      if (event && event.type === 'touchstart') {
        event.preventDefault();
        event.stopPropagation();
      }
      this.debug('activity while clock visible', { activity: this.lastActivity });
      this.hideClock();
    } else if (!event) {
      this.debug('idle timer started', { activity: this.lastActivity });
    }

    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.showClock(), this.timeout);
  }

  showClock() {
    this.debug('idle timer fired', { lastActivity: this.lastActivity });
    this.isIdle = true;
    this.updateClock();
    this.scheduleClockUpdate();
    this.classList.add('clock-shown', 'active');
    this.fullscreenButton.tabIndex = 0;
  }

  hideClock() {
    this.debug('hiding clock');
    this.isIdle = false;
    clearTimeout(this.clockTimer);
    this.classList.remove('active');
    this.fullscreenButton.tabIndex = -1;
    if (this.shadowRoot.activeElement === this.fullscreenButton) this.fullscreenButton.blur();
  }

  toggleFullscreen(event) {
    event.stopPropagation();
    this.fullscreenErrorEl.textContent = '';
    const showError = error => {
      console.error('Failed to change fullscreen', error);
      this.fullscreenErrorEl.textContent = this.getAttribute('fullscreen-error-label') ||
        'Unable to change fullscreen. Your browser may not support or allow it.';
    };
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(showError);
    } else if (document.documentElement.requestFullscreen && document.fullscreenEnabled !== false) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(showError);
    } else {
      showError(new Error('Fullscreen is unavailable'));
    }
  }

  updateFullscreenButton() {
    const isFullscreen = !!document.fullscreenElement;
    const label = isFullscreen
      ? this.getAttribute('fullscreen-exit-label') || 'Exit fullscreen'
      : this.getAttribute('fullscreen-enter-label') || 'Enter fullscreen';
    this.fullscreenButton.setAttribute('aria-label', label);
    this.fullscreenButton.setAttribute('aria-pressed', String(isFullscreen));
    this.fullscreenButton.title = label;
    this.fullscreenEnterIcon.hidden = isFullscreen;
    this.fullscreenExitIcon.hidden = !isFullscreen;
    this.fullscreenErrorEl.textContent = '';
  }

  scheduleClockUpdate() {
    const now = new Date();
    const localTime = now.getTime() - now.getTimezoneOffset() * 60000;
    const delay = this.clockBoundaryMs - ((localTime % this.clockBoundaryMs + this.clockBoundaryMs) % this.clockBoundaryMs);
    this.debug('clock update scheduled', { delayMs: delay });
    this.clockTimer = setTimeout(() => {
      this.debug('clock timer fired');
      this.updateClock();
      this.scheduleClockUpdate();
    }, delay);
  }

  handleVisibilityChange() {
    this.debug('visibility changed');
    if (!document.hidden && this.isIdle) {
      clearTimeout(this.clockTimer);
      this.updateClock();
      this.scheduleClockUpdate();
    }
  }

  getFormatOptions(prefix) {
    const options = Object.create(null);
    for (const { name, value } of this.attributes) {
      if (!name.startsWith(prefix) || value.length === 0) continue;

      const option = name.slice(prefix.length).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      if (!option) {
        throw new TypeError(`${prefix} must be followed by an option name`);
      }
      if (option === 'hour12') {
        if (value !== 'true' && value !== 'false') {
          throw new TypeError(`${name} must be "true" or "false"`);
        }
        options[option] = value === 'true';
      } else if (option === 'fractionalSecondDigits') {
        options[option] = Number(value);
      } else {
        options[option] = value;
      }
    }
    return options;
  }

  updateClock() {
    const now = new Date();
    this.timeEl.textContent = now.toLocaleTimeString(undefined, this.getFormatOptions('fmt-time-'));
    this.dateEl.textContent = now.toLocaleDateString(undefined, this.getFormatOptions('fmt-date-'));
  }
}

customElements.define('idle-clock', IdleClock);
