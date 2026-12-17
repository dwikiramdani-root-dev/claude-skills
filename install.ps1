# Windows entry point. Usage: .\install.ps1 [--dry-run] [--local] [--skip-deps]
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Error 'Node.js 18+ is required.'; exit 1 }
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) { Write-Error 'Claude Code (claude) is required.'; exit 1 }
node "$PSScriptRoot/install/install.mjs" @args
exit $LASTEXITCODE
