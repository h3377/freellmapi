# Starts the Command Center (if not already running) and opens it in your browser.
# Run by double-clicking start-command-center.bat. Optional: set CC_PORT first.
$ErrorActionPreference = 'Stop'
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = if ($env:CC_PORT) { $env:CC_PORT } else { '5500' }
if ($port -notmatch '^\d{2,5}$') { Write-Host 'CC_PORT must be a number.'; Read-Host 'Press Enter'; exit 1 }
$url = "http://127.0.0.1:$port/"

function Test-Up {
    try { $null = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2; return $true } catch { return $false }
}

if (Test-Up) { Start-Process $url; exit 0 }

$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command py -ErrorAction SilentlyContinue }
if (-not $py) { Write-Host 'Python was not found. Install Python 3 and try again.'; Read-Host 'Press Enter'; exit 1 }

& $py.Source -c 'import fastapi, uvicorn' 2>$null
if ($LASTEXITCODE -ne 0) { Write-Host 'Missing packages. Run once:  pip install fastapi uvicorn'; Read-Host 'Press Enter'; exit 1 }

Start-Process -FilePath $py.Source -ArgumentList ('"{0}"' -f (Join-Path $dir 'server.py')) -WorkingDirectory $dir -WindowStyle Minimized

for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 750
    if (Test-Up) { Start-Process $url; exit 0 }
}
Write-Host "The server did not answer on $url. Run  python server.py  in $dir to see the error."
Read-Host 'Press Enter'
exit 1
