# Renders the app at an exact phone size and saves a screenshot.
#
#   tools\shot.ps1 -Width 412 -Height 915 -Out shots\portrait.png
#   tools\shot.ps1 -Width 915 -Height 412 -Out shots\landscape.png -Setup "a.setValue(472)"
#
# The page is embedded in a fixed-size frame so the CSS viewport is exactly
# WidthxHeight, which headless Chrome does not otherwise guarantee.
param(
  [string]$Page = "src\index.html",
  [int]$Width = 412,
  [int]$Height = 915,
  [string]$Out = "shots\shot.png",
  [string]$Setup = "",
  [int]$Settle = 900
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root $Page
if (-not (Test-Path $target)) { throw "Page not found: $target" }

$chrome = $null
foreach ($p in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
                 "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
                 "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
                 "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
  if (Test-Path $p) { $chrome = $p; break }
}
if (-not $chrome) { throw "No Chrome or Edge found." }

$outPath = Join-Path $root $Out
New-Item -ItemType Directory -Force -Path (Split-Path $outPath) | Out-Null
$tmp = Join-Path $env:TEMP ("abacus-shot-" + [guid]::NewGuid().ToString("N").Substring(0,8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$shotTmp = Join-Path $tmp "s.png"
$errFile = Join-Path $tmp "e.txt"
$outFile = Join-Path $tmp "o.txt"
$wrapper = Join-Path $tmp "wrap.html"

$appUrl = "file:///" + $target.Replace([char]92, "/").Replace(" ", "%20")
$setupJs = if ($Setup) { $Setup } else { "" }

$html = @"
<!doctype html><meta charset="utf-8"><title>shot</title>
<style>html,body{margin:0;padding:0;background:#000;overflow:hidden}
iframe{width:${Width}px;height:${Height}px;border:0;display:block}</style>
<iframe id="f" src="$appUrl"></iframe>
<script>
document.getElementById('f').addEventListener('load', function () {
  var w = this.contentWindow;
  setTimeout(function () {
    try { var a = w.__abacus; if (a) { $setupJs } } catch (e) {}
    try { w.dispatchEvent(new w.Event('resize')); } catch (e2) {}
  }, 150);
});
</script>
"@
Set-Content -Path $wrapper -Value $html -Encoding utf8

$wrapUrl = "file:///" + $wrapper.Replace([char]92, "/")
$cargs = @("--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars",
           "--force-device-scale-factor=2","--allow-file-access-from-files",
           "--virtual-time-budget=$Settle","--window-size=$Width,$Height",
           ("--user-data-dir=" + (Join-Path $tmp "prof")),"--screenshot=$shotTmp",$wrapUrl)
$p = Start-Process -FilePath $chrome -ArgumentList $cargs -NoNewWindow -Wait -PassThru `
       -RedirectStandardOutput $outFile -RedirectStandardError $errFile
if (Test-Path $shotTmp) { Copy-Item $shotTmp $outPath -Force }
if (Test-Path $outPath) { "Saved $Out (" + (Get-Item $outPath).Length + " bytes)" }
else { "FAILED"; if (Test-Path $errFile) { Get-Content $errFile -TotalCount 25 } }
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
