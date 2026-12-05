# Builds everything and runs every check, in order.
#
#   powershell -ExecutionPolicy Bypass -File tools\check-all.ps1
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$fail = 0

function Step($title, $script) {
  Write-Output ""
  Write-Output ("=" * 70)
  Write-Output $title
  Write-Output ("=" * 70)
  & powershell -ExecutionPolicy Bypass -File (Join-Path $here $script)
  if ($LASTEXITCODE -ne 0) { $script:fail++ ; Write-Output ("!! " + $title + " FAILED") }
}

Step "BUILD" "build.ps1"
Step "BROWSER TEST SUITE (logic, DOM, touch, layout, build)" "test.ps1"
Step "SINGLE FILE: offline + settings across a browser restart" "verify-file.ps1"
Step "PWA: offline with the server shut down" "verify-offline.ps1"

Write-Output ""
Write-Output ("=" * 70)
if ($fail -eq 0) { Write-Output "ALL CHECKS PASSED"; exit 0 }
else { Write-Output ($fail.ToString() + " STEP(S) FAILED"); exit 1 }
