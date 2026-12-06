@echo off
rem Usage: ship.cmd "what changed"   - tests, commit, push. Railway then builds and swaps it in.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ship.ps1" %*
