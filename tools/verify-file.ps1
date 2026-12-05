# Checks the single-file build the way it will actually be used on a phone:
# opened straight from local storage, with the browser offline, and then
# closed and reopened to confirm the settings survived.
#
#   powershell -ExecutionPolicy Bypass -File tools\verify-file.ps1
param([int]$DebugPort = 9335)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "cdp.ps1")

$file = Join-Path $root "dist/RainbowAbacus.html"
if (-not (Test-Path $file)) { throw "Run tools/build.ps1 first" }
$url = "file:///" + $file.Replace([char]92, "/").Replace(" ", "%20")

$tmp = Join-Path $env:TEMP ("abacus-file-" + [guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$prof = Join-Path $tmp "prof"
$results = @()
$pass = $false

function Add-Check($name, $ok, $detail) {
  $script:results += [pscustomobject]@{ Name = $name; Ok = $ok; Detail = $detail }
  $mark = if ($ok) { "PASS" } else { "FAIL" }
  Write-Output ("  " + $mark + "  " + $name + "  -> " + $detail)
}

$conn = $null; $proc = $null
try {
  Write-Output "Session 1: open the single file from local storage, with the browser offline"
  $proc = Start-CdpBrowser $DebugPort $prof @("--allow-file-access-from-files")
  $conn = Connect-Cdp (Get-CdpPageSocket $DebugPort)
  Invoke-Cdp $conn "Page.enable" $null 15000 | Out-Null
  Invoke-Cdp $conn "Network.enable" $null 10000 | Out-Null
  Invoke-Cdp $conn "Network.emulateNetworkConditions" @{
    offline = $true; latency = 0; downloadThroughput = 0; uploadThroughput = 0
  } 10000 | Out-Null

  Open-CdpUrl $conn $url 20000
  Start-Sleep -Seconds 3

  $boot = Invoke-CdpEval $conn "(!!window.__abacus) + ' ' + document.querySelectorAll('.bead').length" 20000
  Add-Check "App boots from file:// while offline" ($boot -eq "true 35") $boot

  $net = Invoke-CdpEval $conn "performance.getEntriesByType('resource').length" 15000
  Add-Check "Makes no network requests at all" ($net -eq "0") ("resource requests: " + $net)

  $setNum = Invoke-CdpEval $conn @'
(() => { const a = window.__abacus;
         a.setValue(472);
         return a.getValue() + '/' + a.getSerialized(); })()
'@ 15000
  Add-Check "Set Number works offline" ($setNum -eq "472/0472000") $setNum

  $digits = Invoke-CdpEval $conn @'
(() => { const a = window.__abacus, C = a.core, bad = [];
         for (let d = 0; d <= 9; d++) {
           a.setValue(d);
           const rods = C.deserialize(a.getSerialized());
           const rod = rods[C.unitRodIndex(rods.length)];
           if (C.rodDigit(rod) !== d) { bad.push(d); }
         }
         return bad.length ? 'wrong: ' + bad.join(',') : 'all digits 0-9 correct'; })()
'@ 20000
  Add-Check "Every digit 0-9 renders correctly" ($digits -match "correct") $digits

  $store = Invoke-CdpEval $conn @'
(() => { const a = window.__abacus;
         a.setRodCount(11);
         a.setValue(98765);
         return 'storageWorks=' + a.storageWorks() + ' rods=' + a.getSettings().rods +
                ' stored=' + (localStorage.getItem('rainbow-abacus.settings.v1') ? 'yes' : 'no'); })()
'@ 15000
  Add-Check "Settings written to local storage" ($store -match "storageWorks=true" -and $store -match "stored=yes") $store

  Write-Output ""
  Write-Output "Closing the browser completely..."
  Close-Cdp $conn $proc
  $conn = $null; $proc = $null
  Start-Sleep -Seconds 3

  Write-Output "Session 2: reopen the same file in a fresh browser process"
  $proc = Start-CdpBrowser $DebugPort $prof @("--allow-file-access-from-files")
  $conn = Connect-Cdp (Get-CdpPageSocket $DebugPort)
  Invoke-Cdp $conn "Page.enable" $null 15000 | Out-Null
  Invoke-Cdp $conn "Network.enable" $null 10000 | Out-Null
  Invoke-Cdp $conn "Network.emulateNetworkConditions" @{
    offline = $true; latency = 0; downloadThroughput = 0; uploadThroughput = 0
  } 10000 | Out-Null
  Open-CdpUrl $conn $url 20000
  Start-Sleep -Seconds 3

  $after = Invoke-CdpEval $conn @'
(() => { const a = window.__abacus;
         if (!a) { return 'did not boot'; }
         const s = a.getSettings();
         return 'rods=' + s.rods + ' beadsOnScreen=' + document.querySelectorAll('.bead').length +
                ' theme=' + s.theme; })()
'@ 20000
  Add-Check "Settings survived closing and reopening" ($after -match "rods=11" -and $after -match "beadsOnScreen=55") $after

  $stillWorks = Invoke-CdpEval $conn @'
(() => { const a = window.__abacus; a.setValue(123456);
         return a.getValue() + '/' + a.getSerialized(); })()
'@ 15000
  Add-Check "Still fully working in the new session" ($stillWorks -eq "123456/12345600000") $stillWorks

  $pass = -not ($results | Where-Object { -not $_.Ok })
}
finally {
  Close-Cdp $conn $proc
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

Write-Output ""
if ($pass) {
  Write-Output "RESULT: SINGLE FILE VERIFIED OFFLINE"
  Write-Output "        Opened from local storage with the network off, worked correctly,"
  Write-Output "        and kept its settings across a full browser restart."
  exit 0
} else {
  Write-Output "RESULT: SINGLE FILE CHECK FAILED"
  exit 1
}
