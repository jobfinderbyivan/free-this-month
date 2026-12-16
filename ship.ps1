<#
.SYNOPSIS
  Ship a change: run the tests, commit, push to GitHub (every push to main deploys on Railway once it is connected).
  It ends after the push on purpose: Railway gives this PC no event to wait on, so nothing here polls.
.EXAMPLE
  ship.cmd "Redraw the ampersand"
#>
param([Parameter(Position = 0)][string]$Message = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "== tests =="
py -3 -I -m unittest discover -s server
if ($LASTEXITCODE -ne 0) { Write-Host "Server tests failed. Nothing was committed or pushed." -ForegroundColor Red; exit 1 }
# The image has no Node, so the icon vectors and glyph coverage are checked here only.
node test/icon.test.js
if ($LASTEXITCODE -ne 0) { Write-Host "Icon tests failed. Nothing was committed or pushed." -ForegroundColor Red; exit 1 }
Get-ChildItem -Recurse -Directory -Filter __pycache__ server | Remove-Item -Recurse -Force

if (git status --porcelain) {
  if (-not $Message) { Write-Host "There are changes to commit; pass a commit message." -ForegroundColor Red; exit 1 }
  git add -A
  git commit -m $Message
  if ($LASTEXITCODE -ne 0) { exit 1 }
}
git push
if ($LASTEXITCODE -ne 0) { exit 1 }
$sha = (git rev-parse --short=7 HEAD).Trim()
Write-Host "Pushed $sha. Once Railway is connected it builds and swaps it in within a few minutes."
Write-Host "Confirm later: https://freethismonth.windthorndevelopment.com/health shows commit $sha."
