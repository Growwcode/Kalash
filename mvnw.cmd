@echo off
setlocal EnableDelayedExpansion

set "MAVEN_BIN="
for /f "delims=" %%i in ('dir /s /b "%USERPROFILE%\.m2\wrapper\dists\mvn.cmd" 2^>nul') do (
  set "MAVEN_BIN=%%i"
  goto :found
)

:found
if defined MAVEN_BIN if exist "!MAVEN_BIN!" (
  call "!MAVEN_BIN!" %*
  exit /b %ERRORLEVEL%
)

where mvn >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  call mvn %*
  exit /b %ERRORLEVEL%
)

echo Maven binary not found. Install Maven or ensure a cached distribution exists under %%USERPROFILE%%\.m2\wrapper\dists
exit /b 1
