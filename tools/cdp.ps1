# A very small Chrome DevTools Protocol client.
#
# Headless Chrome's --dump-dom fires at the load event and --virtual-time-budget
# does not drive service-worker installation, so proving real offline behaviour
# needs a live connection to the browser. This provides just enough of that:
# launch, navigate, evaluate JavaScript (including promises), and close.
#
# Dot-source it:  . (Join-Path $PSScriptRoot "cdp.ps1")

function Find-Chrome {
  foreach ($p in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
                   "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
                   "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
                   "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
    if (Test-Path $p) { return $p }
  }
  throw "No Chrome or Edge found."
}

function Start-CdpBrowser($DebugPort, $ProfileDir, $ExtraArgs) {
  $chrome = Find-Chrome
  $cargs = @("--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
             "--no-default-browser-check", "--disable-background-timer-throttling",
             "--remote-debugging-port=$DebugPort", "--user-data-dir=$ProfileDir",
             "--window-size=412,900", "about:blank")
  if ($ExtraArgs) { $cargs = $cargs + $ExtraArgs }
  $proc = Start-Process -FilePath $chrome -ArgumentList $cargs -PassThru -WindowStyle Hidden

  $info = $null
  for ($i = 0; $i -lt 100; $i++) {
    try { $info = Invoke-RestMethod "http://127.0.0.1:$DebugPort/json/version" -TimeoutSec 2; break }
    catch { Start-Sleep -Milliseconds 200 }
  }
  if (-not $info) { throw "Chrome did not open a debugging port on $DebugPort" }
  return $proc
}

function Get-CdpPageSocket($DebugPort) {
  for ($i = 0; $i -lt 50; $i++) {
    $targets = Invoke-RestMethod "http://127.0.0.1:$DebugPort/json/list" -TimeoutSec 3
    foreach ($t in @($targets)) {
      if ($t.type -eq "page" -and $t.webSocketDebuggerUrl) { return $t.webSocketDebuggerUrl }
    }
    Start-Sleep -Milliseconds 200
  }
  throw "No debuggable page target found"
}

function Connect-Cdp($WsUrl) {
  $ws = New-Object Net.WebSockets.ClientWebSocket
  $ws.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(20)
  $ws.ConnectAsync([Uri]$WsUrl, [Threading.CancellationToken]::None).Wait(10000) | Out-Null
  if ($ws.State -ne "Open") { throw "Could not open the devtools websocket" }
  return @{ Socket = $ws; NextId = 1 }
}

function Receive-CdpText($conn, $timeoutMs) {
  $ws = $conn.Socket
  $buf = New-Object byte[] 262144
  $sb = New-Object Text.StringBuilder
  do {
    $seg = [ArraySegment[byte]]::new($buf)
    $task = $ws.ReceiveAsync($seg, [Threading.CancellationToken]::None)
    if (-not $task.Wait($timeoutMs)) { throw "Timed out waiting for the browser" }
    $res = $task.Result
    [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $res.Count))
  } while (-not $res.EndOfMessage)
  return $sb.ToString()
}

# Sends a command and returns its result, skipping the event traffic in between.
function Invoke-Cdp($conn, $method, $params, $timeoutMs) {
  if (-not $timeoutMs) { $timeoutMs = 30000 }
  $id = $conn.NextId
  $conn.NextId = $id + 1
  $msg = @{ id = $id; method = $method }
  if ($params) { $msg.params = $params }
  $json = $msg | ConvertTo-Json -Depth 12 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $seg = [ArraySegment[byte]]::new($bytes)
  $conn.Socket.SendAsync($seg, "Text", $true, [Threading.CancellationToken]::None).Wait(10000) | Out-Null

  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  while ((Get-Date) -lt $deadline) {
    $text = Receive-CdpText $conn 20000
    $obj = $text | ConvertFrom-Json
    if ($obj.PSObject.Properties.Name -contains "id" -and $obj.id -eq $id) {
      if ($obj.PSObject.Properties.Name -contains "error") {
        throw ($method + " failed: " + ($obj.error | ConvertTo-Json -Compress))
      }
      return $obj.result
    }
  }
  throw ($method + " did not answer in time")
}

# Runs JavaScript in the page and returns its value as a string.
# Promises are awaited, so `expr` may be an async expression.
function Invoke-CdpEval($conn, $expr, $timeoutMs) {
  $r = Invoke-Cdp $conn "Runtime.evaluate" @{
    expression = $expr
    awaitPromise = $true
    returnByValue = $true
  } $timeoutMs
  if ($r.exceptionDetails) {
    return "JS-ERROR: " + $r.exceptionDetails.exception.description
  }
  return [string]$r.result.value
}

function Open-CdpUrl($conn, $url, $timeoutMs) {
  Invoke-Cdp $conn "Page.navigate" @{ url = $url } $timeoutMs | Out-Null
}

function Close-Cdp($conn, $proc) {
  try { if ($conn) { $conn.Socket.Dispose() } } catch { }
  try { if ($proc -and -not $proc.HasExited) { $proc.Kill() } } catch { }
}
