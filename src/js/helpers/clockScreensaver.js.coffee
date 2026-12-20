helpers.clockScreensaver = {}

helpers.clockScreensaver.parseTimeout = (value) ->
  text = String(value).trim()
  return null unless /^\d+$/.test(text)
  seconds = Number(text)
  return null unless seconds >= 1 and seconds <= 2147483
  seconds

helpers.clockScreensaver.requestMobileFullscreen = (onError) ->
  return unless window.matchMedia? and window.matchMedia('(pointer: coarse)').matches
  return if document.fullscreenElement?
  unless document.documentElement.requestFullscreen? and document.fullscreenEnabled isnt false
    console.warn 'Browser fullscreen is unavailable'
    onError()
    return
  document.documentElement.requestFullscreen({navigationUI: 'hide'}).catch (error) ->
    console.error 'Failed to enter fullscreen', error
    onError()
