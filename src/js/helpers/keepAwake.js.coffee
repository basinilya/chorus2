helpers.keepAwake = do ->
  enabled = false
  wakeLock = null
  pending = null
  listening = false
  reported = false
  events = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click']

  listen = ->
    return if listening
    listening = true
    events.forEach (event) -> window.addEventListener event, acquire, true

  unlisten = ->
    return unless listening
    listening = false
    events.forEach (event) -> window.removeEventListener event, acquire, true

  reportError = (error, message, retry) ->
    console.error 'Failed to keep the display awake', error
    return unless enabled
    listen() if retry
    unless reported
      reported = true
      Kodi.execute 'notification:show', message

  release = (lock) ->
    fail = (error) ->
      wakeLock = lock if not wakeLock? and not lock.released
      console.error 'Failed to release the screen wake lock', error
      Kodi.execute 'notification:show', tr("Unable to release the screen wake lock.")
    try
      lock.release().catch fail
    catch error
      fail error
      Promise.resolve()

  acquire = ->
    return unless enabled and not document.hidden
    return pending if pending?
    return if wakeLock? and not wakeLock.released
    unless navigator.wakeLock?.request?
      reportError new Error('Screen Wake Lock API is unavailable'), tr("Screen wake lock is unavailable. Use HTTPS or a supported browser."), false
      return

    retryWhenVisible = false
    try
      pending = navigator.wakeLock.request('screen').then (lock) ->
        if not enabled or document.hidden
          retryWhenVisible = true
          return release lock

        wakeLock = lock
        lock.addEventListener 'release', ->
          return unless wakeLock is lock
          wakeLock = null
          if enabled and not document.hidden
            reportError new Error('Screen wake lock was released'), tr("Unable to keep the display awake. Tap or click to retry."), true
        if lock.released
          wakeLock = null
          reportError new Error('Screen wake lock was released'), tr("Unable to keep the display awake. Tap or click to retry."), true
        else
          reported = false
          unlisten()
      .catch (error) ->
        if enabled and not document.hidden
          reportError error, tr("Unable to keep the display awake. Tap or click to retry."), true
        else
          console.error 'Screen wake lock request did not complete', error
      .then ->
        pending = null
        acquire() if retryWhenVisible and enabled and not document.hidden
    catch error
      reportError error, tr("Unable to keep the display awake. Tap or click to retry."), true
    pending

  document.addEventListener 'visibilitychange', ->
    acquire() if enabled and not document.hidden

  configure: (value) ->
    value = value is true
    return if value is enabled
    enabled = value
    reported = false
    if enabled
      acquire()
    else
      unlisten()
      if wakeLock?
        lock = wakeLock
        wakeLock = null
        release lock
