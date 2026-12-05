# Builds the distributable files from src/.
#
#   powershell -ExecutionPolicy Bypass -File tools\build.ps1
#
# Produces:
#   dist\RainbowAbacus.html   one self-contained file, no build tools needed
#   dist\pwa\                 the same app plus manifest, service worker, icons
#
# There is no bundler, minifier or package manager involved: the build simply
# inlines the stylesheet and the two scripts, and draws the PNG icons.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src  = Join-Path $root "src"
$dist = Join-Path $root "dist"
$pwa  = Join-Path $dist "pwa"

New-Item -ItemType Directory -Force -Path $dist | Out-Null
if (Test-Path $pwa) { Remove-Item -Recurse -Force $pwa }   # never ship stale files
New-Item -ItemType Directory -Force -Path $pwa  | Out-Null

function Read-Text($path) { return [IO.File]::ReadAllText($path) }
function Write-Text($path, $text) {
  # UTF-8 without a BOM: a BOM before <!doctype> upsets some Android viewers.
  [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding $false))
}

$html = Read-Text (Join-Path $src "index.html")
$css  = Read-Text (Join-Path $src "styles.css")
$core = Read-Text (Join-Path $src "core.js")
$app  = Read-Text (Join-Path $src "app.js")

# Inlining breaks if any source contains a script end tag.
foreach ($pair in @(@("core.js", $core), @("app.js", $app), @("styles.css", $css))) {
  if ($pair[1] -match "</script") { throw ($pair[0] + " contains a script end tag and cannot be inlined") }
}

function Remove-PwaOnly($text) {
  $open  = "/*PWA-ONLY-START*/"
  $close = "/*PWA-ONLY-END*/"
  $a = $text.IndexOf($open)
  $b = $text.IndexOf($close)
  if ($a -ge 0 -and $b -gt $a) { return $text.Remove($a, $b - $a + $close.Length) }
  return $text
}

function Build-Page($appJs, $headExtra) {
  $out = $html.Replace('<link rel="stylesheet" href="./styles.css">',
                       "<style>`n" + $css + "`n</style>")
  $out = $out.Replace('<script src="./core.js"></script>',
                      "<script>`n" + $core + "`n</script>")
  $out = $out.Replace('<script src="./app.js"></script>',
                      "<script>`n" + $appJs + "`n</script>")
  $out = $out.Replace('<!--PWA-HEAD-->', $headExtra)
  return $out
}

# ---------------------------------------------------------------- single file
$singlePath = Join-Path $dist "RainbowAbacus.html"
Write-Text $singlePath (Build-Page (Remove-PwaOnly $app) "")

# ----------------------------------------------------------------------- pwa
$pwaHead = '<link rel="manifest" href="./manifest.webmanifest">' + "`n" +
           '<link rel="apple-touch-icon" href="./icon-192.png">'
Write-Text (Join-Path $pwa "index.html") (Build-Page $app $pwaHead)
Copy-Item (Join-Path $src "manifest.webmanifest") (Join-Path $pwa "manifest.webmanifest") -Force
Copy-Item (Join-Path $src "sw.js") (Join-Path $pwa "sw.js") -Force

# --------------------------------------------------------------------- icons
# Drawn here rather than shipped as binaries, so the repository stays source
# only and the icons always match the app's palette.
Add-Type -AssemblyName System.Drawing

function New-Icon($size, $path, $inset) {
  $bmp = New-Object Drawing.Bitmap($size, $size)
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([Drawing.Color]::FromArgb(255, 11, 13, 17))

  # Rounded frame filling the canvas (maskable icons keep a safe margin).
  $pad = [int]($size * $inset)
  $box = $size - 2 * $pad
  $r = [int]($box * 0.19)
  $path2 = New-Object Drawing.Drawing2D.GraphicsPath
  $path2.AddArc($pad, $pad, $r, $r, 180, 90)
  $path2.AddArc($pad + $box - $r, $pad, $r, $r, 270, 90)
  $path2.AddArc($pad + $box - $r, $pad + $box - $r, $r, $r, 0, 90)
  $path2.AddArc($pad, $pad + $box - $r, $r, $r, 90, 90)
  $path2.CloseFigure()
  $frame = New-Object Drawing.Drawing2D.LinearGradientBrush(
    (New-Object Drawing.Point($pad, $pad)),
    (New-Object Drawing.Point($pad, ($pad + $box))),
    [Drawing.Color]::FromArgb(255, 46, 52, 61),
    [Drawing.Color]::FromArgb(255, 16, 19, 24))
  $g.FillPath($frame, $path2)

  # Inner well.
  $wellPad = [int]($box * 0.085)
  $wx = $pad + $wellPad
  $wy = $pad + $wellPad
  $ww = $box - 2 * $wellPad
  $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 7, 9, 12))),
                   $wx, $wy, $ww, $ww)

  $colors = @(
    [Drawing.Color]::FromArgb(255, 167, 220, 237),
    [Drawing.Color]::FromArgb(255, 230, 53, 43),
    [Drawing.Color]::FromArgb(255, 244, 117, 27),
    [Drawing.Color]::FromArgb(255, 251, 199, 7),
    [Drawing.Color]::FromArgb(255, 40, 191, 90),
    [Drawing.Color]::FromArgb(255, 42, 98, 214),
    [Drawing.Color]::FromArgb(255, 107, 47, 181))

  # Three rods of beads with the beam across the middle.
  $cols = 3
  $colW = $ww / $cols
  $beadW = $colW * 0.78
  $beadH = $ww * 0.15
  $beamY = $wy + $ww * 0.37
  $beamH = [Math]::Max(2, $ww * 0.055)

  $rowsY = @(($wy + $ww * 0.10), ($beamY + $beamH + $ww * 0.07),
             ($beamY + $beamH + $ww * 0.28), ($beamY + $beamH + $ww * 0.49))

  for ($c = 0; $c -lt $cols; $c++) {
    $cx = $wx + $colW * $c + $colW / 2
    # wire
    $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 183, 115, 51))),
                     [int]($cx - [Math]::Max(1, $ww * 0.012)), [int]$wy,
                     [int][Math]::Max(2, $ww * 0.024), [int]$ww)
    for ($rI = 0; $rI -lt $rowsY.Count; $rI++) {
      $col = $colors[($c * 2 + $rI) % $colors.Count]
      $x = $cx - $beadW / 2
      $y = $rowsY[$rI]
      $lg = New-Object Drawing.Drawing2D.LinearGradientBrush(
        (New-Object Drawing.PointF([float]$x, [float]$y)),
        (New-Object Drawing.PointF([float]$x, [float]($y + $beadH))),
        [Drawing.Color]::FromArgb(255,
          [int][Math]::Min(255, $col.R + 70), [int][Math]::Min(255, $col.G + 70),
          [int][Math]::Min(255, $col.B + 70)),
        [Drawing.Color]::FromArgb(255,
          [int]($col.R * 0.55), [int]($col.G * 0.55), [int]($col.B * 0.55)))
      $g.FillEllipse($lg, [float]$x, [float]$y, [float]$beadW, [float]$beadH)
      $lg.Dispose()
    }
  }

  # Beam last, so it sits over the wires.
  $beamBrush = New-Object Drawing.Drawing2D.LinearGradientBrush(
    (New-Object Drawing.PointF([float]$wx, [float]$beamY)),
    (New-Object Drawing.PointF([float]$wx, [float]($beamY + $beamH))),
    [Drawing.Color]::White, [Drawing.Color]::FromArgb(255, 150, 160, 172))
  $g.FillRectangle($beamBrush, [float]$wx, [float]$beamY, [float]$ww, [float]$beamH)

  $bmp.Save($path, [Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

New-Icon 192 (Join-Path $pwa "icon-192.png") 0.0
New-Icon 512 (Join-Path $pwa "icon-512.png") 0.0
New-Icon 512 (Join-Path $pwa "icon-maskable-512.png") 0.14

# --------------------------------------------------------------------- report
$singleSize = [Math]::Round((Get-Item $singlePath).Length / 1KB, 1)
Write-Output ("Built dist\RainbowAbacus.html  " + $singleSize + " KB  (single self-contained file)")
Get-ChildItem $pwa | ForEach-Object {
  Write-Output ("      dist\pwa\" + $_.Name.PadRight(24) + [Math]::Round($_.Length / 1KB, 1) + " KB")
}
