# Proves the installable PWA build really works with no network at all.
#
#   powershell -ExecutionPolicy Bypass -File tools\verify-offline.ps1
#
# 1. serves dist/pwa from a local HTTP server
# 2. opens it in Chrome, waits for the service worker to install, and reports
#    exactly which files it cached
# 3. SHUTS THE SERVER DOWN and confirms the port refuses connections
# 4. reloads the same URL and checks the abacus still boots and still counts
#
# Step 4 can only pass if the service worker served everything from its cache.
param([int]$Port = 8794, [int]$DebugPort = 9333)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "cdp.ps1")

$pwaDir = Join-Path $root "dist/pwa"
if (-not (Test-Path (Join-Path $pwaDir "sw.js"))) { throw "Run tools/build.ps1 first" }

$tmp = Join-Path $env:TEMP ("abacus-offline-" + [guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$url = "http://localhost:$Port/index.html"
$conn = $null; $proc = $null; $job = $null
$swReport = ""; $onlineValue = ""; $offlineBeads = ""; $offlineValue = ""
$dead = $false; $pass = $false

function Port-Open($p) {
  try { $c = New-Object Net.Sockets.TcpClient; $c.Connect("localhost", $p); $c.Close(); return $true }
  catch { return $false }
}

try {
  # --- 1. serve dist/pwa ---------------------------------------------------
  $job = Start-Job -ScriptBlock {
    param($dir, $port)
    $l = New-Object Net.HttpListener
    $l.Prefixes.Add("http://localhost:$port/")
    $l.Start()
    $types = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8";
                ".webmanifest"="application/manifest+json"; ".png"="image/png" }
    while ($l.IsListening) {
      $c = $l.GetContext()
      $rel = $c.Request.Url.AbsolutePath.TrimStart("/")
      if ($rel -eq "") { $rel = "index.html" }
      $f = Join-Path $dir $rel
      if (Test-Path $f) {
        $e = [IO.Path]::GetExtension($f).ToLower()
        if ($types.ContainsKey($e)) { $c.Response.ContentType = $types[$e] }
        $b = [IO.File]::ReadAllBytes($f)
        $c.Response.ContentLength64 = $b.Length
        $c.Response.OutputStream.Write($b, 0, $b.Length)
      } else { $c.Response.StatusCode = 404 }
      $c.Response.Close()
    }
  } -ArgumentList $pwaDir, $Port

  for ($i = 0; $i -lt 60; $i++) { if (Port-Open $Port) { break }; Start-Sleep -Milliseconds 200 }
  if (-not (Port-Open $Port)) { throw "server did not start" }
  Write-Output "1. Serving dist/pwa at $url"

  # --- 2. install the service worker --------------------------------------
  $proc = Start-CdpBrowser $DebugPort (Join-Path $tmp "prof") $null
  $conn = Connect-Cdp (Get-CdpPageSocket $DebugPort)
  Invoke-Cdp $conn "Page.enable" $null 15000 | Out-Null
  Open-CdpUrl $conn $url 20000
  Start-Sleep -Seconds 3

  $swReport = Invoke-CdpEval $conn @'
(async () => {
  const reg = await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  const keys = await caches.keys();
  if (!keys.length) { return 'NO-CACHE'; }
  const cache = await caches.open(keys[0]);
  const reqs = await cache.keys();
  const paths = reqs.map(r => new URL(r.url).pathname).sort();
  return keys[0] + ' holds ' + paths.length + ' files: ' + paths.join(' ');
})()
'@ 45000
  Write-Output ("2. Service worker cache -> " + $swReport)

  # Reload so the worker is controlling the page, then confirm it still works.
  Open-CdpUrl $conn $url 20000
  Start-Sleep -Seconds 3
  $onlineValue = Invoke-CdpEval $conn @'
(() => { window.__abacus.setValue(472);
         return document.querySelectorAll('.bead').length + ' beads, value ' +
                window.__abacus.getValue() + ', controlled=' +
                !!navigator.serviceWorker.controller; })()
'@ 20000
  Write-Output ("   Online, worker in control -> " + $onlineValue)

  # --- 3. kill the server --------------------------------------------------
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  $job = $null
  Start-Sleep -Milliseconds 1200
  $dead = -not (Port-Open $Port)
  Write-Output ("3. Server stopped. Port $Port refuses connections = " + $dead)
  if (-not $dead) { throw "server still listening; the offline test would prove nothing" }

  # Also put the browser itself into offline mode, so nothing can sneak out.
  try {
    Invoke-Cdp $conn "Network.enable" $null 10000 | Out-Null
    Invoke-Cdp $conn "Network.emulateNetworkConditions" @{
      offline = $true; latency = 0; downloadThroughput = 0; uploadThroughput = 0
    } 10000 | Out-Null
    Write-Output "   Browser also switched to offline mode"
  } catch { Write-Output "   (could not force browser offline; the dead port is the real test)" }

  # --- 4. load it again with nothing to serve it ---------------------------
  Open-CdpUrl $conn $url 25000
  Start-Sleep -Seconds 4
  $offlineBeads = Invoke-CdpEval $conn "document.querySelectorAll('.bead').length" 20000
  $offlineValue = Invoke-CdpEval $conn @'
(() => { if (!window.__abacus) { return 'app did not boot'; }
         window.__abacus.setValue(5069);
         return 'value=' + window.__abacus.getValue() +
                ' rods=' + window.__abacus.getSerialized() +
                ' title=' + document.title; })()
'@ 20000
  Write-Output ("4. Offline reload -> " + $offlineBeads + " beads; " + $offlineValue)

  $pass = ($swReport -notmatch "NO-CACHE") -and ($swReport -notmatch "JS-ERROR") -and
          $dead -and ($offlineBeads -eq "35") -and ($offlineValue -match "value=5069")
}
finally {
  Close-Cdp $conn $proc
  if ($job) { Stop-Job $job -ErrorAction SilentlyContinue; Remove-Job $job -Force -ErrorAction SilentlyContinue }
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

Write-Output ""
if ($pass) {
  Write-Output "RESULT: PWA OFFLINE VERIFIED"
  Write-Output "        With no server listening and the browser in offline mode, the app"
  Write-Output "        loaded from the service worker cache and still counted correctly."
  exit 0
} else {
  Write-Output "RESULT: OFFLINE CHECK FAILED"
  exit 1
}
