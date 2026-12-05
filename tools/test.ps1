# Runs the browser test suite in headless Chrome and prints the results.
# Usage:  powershell -ExecutionPolicy Bypass -File tools\test.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$page = Join-Path $root "tests\index.html"
if (-not (Test-Path $page)) { throw "tests/index.html not found" }

$chrome = $null
foreach ($p in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
                 "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
                 "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
                 "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
                 "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
  if (Test-Path $p) { $chrome = $p; break }
}
if (-not $chrome) { throw "No Chrome or Edge found to run the tests in." }

$tmp  = Join-Path $env:TEMP ("abacus-test-" + [guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out  = Join-Path $tmp "dom.html"
$err  = Join-Path $tmp "err.txt"
$url  = "file:///" + $page.Replace([char]92, "/").Replace(" ", "%20")

$cargs = @("--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars",
          "--allow-file-access-from-files","--virtual-time-budget=25000",
          "--window-size=412,900","--user-data-dir=$tmp\prof","--dump-dom",$url)
$p = Start-Process -FilePath $chrome -ArgumentList $cargs -NoNewWindow -Wait -PassThru `
       -RedirectStandardOutput $out -RedirectStandardError $err
$dom = if (Test-Path $out) { Get-Content $out -Raw } else { "" }
if (-not $dom) { Write-Output ("EMPTY DOM. stderr:"); if (Test-Path $err) { Get-Content $err -TotalCount 30 } }

if ($dom -match "(?s)<pre id=.out.>(.*?)</pre>") {
  $text = $matches[1] -replace '&lt;','<' -replace '&gt;','>' -replace '&amp;','&' -replace '&quot;','"'
  Write-Output $text
  if ($dom -match "(?s)<pre id=.diag.>(.*?)</pre>") { $d = $matches[1]; if ($d.Trim()) { Write-Output ""; Write-Output "--- DIAGNOSTICS ---"; Write-Output ($d -replace "&lt;","<" -replace "&gt;",">" -replace "&amp;","&") } }
} else {
  Write-Output "Could not read test output. Raw DOM head:"
  Write-Output ($dom.Substring(0, [Math]::Min(2000, $dom.Length)))
}
$failed = $dom -match 'TESTS-FAILED' -or $dom -notmatch 'TESTS-PASSED'
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
if ($failed) { exit 1 } else { exit 0 }
