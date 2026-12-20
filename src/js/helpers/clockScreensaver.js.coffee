helpers.clockScreensaver = {}

helpers.clockScreensaver.parseTimeout = (value) ->
  text = String(value).trim()
  return null unless /^\d+$/.test(text)
  seconds = Number(text)
  return null unless seconds >= 1 and seconds <= 2147483
  seconds
