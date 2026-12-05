# A tiny static file server, used only for testing the installable PWA build
# and for trying the app on a phone over Wi-Fi. It is NOT needed to use the
# app: the single HTML file runs straight from the phone's storage.
#
#   powershell -ExecutionPolicy Bypass -File tools\serve.ps1 -Port 8787
param(
  [int]$Port = 8787,
  [string]$Dir = "dist/pwa",
  [switch]$AnyHost
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$serveDir = Join-Path $root $Dir
if (-not (Test-Path $serveDir)) { throw "Nothing to serve at $serveDir - run tools/build.ps1 first" }

$prefix = if ($AnyHost) { "http://+:$Port/" } else { "http://localhost:$Port/" }
$listener = New-Object Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Output "Serving $Dir at $prefix  (Ctrl+C to stop)"

$types = @{
  ".html" = "text/html; charset=utf-8"
  ".js"   = "text/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
  ".png"  = "image/png"
  ".svg"  = "image/svg+xml"
  ".css"  = "text/css; charset=utf-8"
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart("/")
    if ($rel -eq "") { $rel = "index.html" }
    $file = Join-Path $serveDir $rel
    if ((Test-Path $file) -and -not (Get-Item $file).PSIsContainer) {
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $ctx.Response.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { "application/octet-stream" }
      $bytes = [IO.File]::ReadAllBytes($file)
      # No caching by the browser, so the service worker is the only cache
      # under test and a rebuild is always picked up.
      $ctx.Response.Headers.Add("Cache-Control", "no-store")
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
      $msg = [Text.Encoding]::UTF8.GetBytes("404 " + $rel)
      $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.Close()
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
