# Exchange EWS MCP Server - PowerShell Helper Script
# Usage: .\make.ps1 <command>

param(
    [Parameter(Position=0)]
    [string]$Command = "help"
)

function Show-Help {
    Write-Host "Exchange EWS MCP Server - Docker Commands" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Usage:"
    Write-Host "  .\make.ps1 rebuild    - Full rebuild without cache (use after code changes)"
    Write-Host "  .\make.ps1 up         - Start containers"
    Write-Host "  .\make.ps1 down       - Stop and remove containers"
    Write-Host "  .\make.ps1 restart    - Stop and start containers"
    Write-Host "  .\make.ps1 logs       - Show last 50 log lines"
    Write-Host "  .\make.ps1 logs-follow- Follow logs in real-time"
    Write-Host "  .\make.ps1 clean      - Remove containers, images, and build cache"
    Write-Host "  .\make.ps1 dev        - Full rebuild + start + follow logs (for development)"
    Write-Host "  .\make.ps1 status     - Show container status"
    Write-Host ""
}

function Invoke-Rebuild {
    Write-Host "🔨 Stopping containers..." -ForegroundColor Yellow
    docker compose down
    
    Write-Host "🧹 Cleaning Docker build cache..." -ForegroundColor Yellow
    docker builder prune -a -f
    
    Write-Host "🏗️  Building without cache..." -ForegroundColor Yellow
    docker compose build --no-cache
    
    Write-Host "✅ Rebuild complete!" -ForegroundColor Green
}

function Invoke-Up {
    Write-Host "🚀 Starting containers..." -ForegroundColor Yellow
    docker compose up -d
    Write-Host "✅ Containers started!" -ForegroundColor Green
}

function Invoke-Down {
    Write-Host "🛑 Stopping containers..." -ForegroundColor Yellow
    docker compose down
    Write-Host "✅ Containers stopped!" -ForegroundColor Green
}

function Invoke-Restart {
    Invoke-Down
    Invoke-Up
}

function Show-Logs {
    docker compose logs --tail=50 exchange-ews-mcp
}

function Show-LogsFollow {
    docker compose logs -f exchange-ews-mcp
}

function Invoke-Clean {
    Write-Host "🧹 Removing containers..." -ForegroundColor Yellow
    docker compose down
    
    Write-Host "🗑️  Removing images..." -ForegroundColor Yellow
    docker compose rm -f
    
    Write-Host "🧹 Cleaning build cache..." -ForegroundColor Yellow
    docker builder prune -a -f
    
    Write-Host "✅ Clean complete!" -ForegroundColor Green
}

function Invoke-Dev {
    Invoke-Rebuild
    Invoke-Up
    Write-Host "📋 Following logs (Ctrl+C to stop)..." -ForegroundColor Cyan
    docker compose logs -f exchange-ews-mcp
}

function Show-Status {
    docker compose ps
}

# Main switch
switch ($Command) {
    "help"         { Show-Help }
    "rebuild"      { Invoke-Rebuild }
    "up"           { Invoke-Up }
    "down"         { Invoke-Down }
    "restart"      { Invoke-Restart }
    "logs"         { Show-Logs }
    "logs-follow"  { Show-LogsFollow }
    "clean"        { Invoke-Clean }
    "dev"          { Invoke-Dev }
    "status"       { Show-Status }
    default {
        Write-Host "Unknown command: $Command" -ForegroundColor Red
        Write-Host "Run '.\make.ps1 help' for available commands." -ForegroundColor Yellow
    }
}
