.PHONY: help rebuild up down restart logs logs-follow clean dev status

# Default target
help:
	@echo "Exchange EWS MCP Server - Docker Commands"
	@echo ""
	@echo "Usage:"
	@echo "  make rebuild      - Full rebuild without cache (use after code changes)"
	@echo "  make up           - Start containers"
	@echo "  make down         - Stop and remove containers"
	@echo "  make restart      - Stop and start containers"
	@echo "  make logs         - Show last 50 log lines"
	@echo "  make logs-follow  - Follow logs in real-time"
	@echo "  make clean        - Remove containers, images, and build cache"
	@echo "  make dev          - Full rebuild + start + follow logs (for development)"
	@echo "  make status       - Show container status"
	@echo ""

# Full rebuild without cache (most important command!)
rebuild:
	@echo "[1/4] Stopping containers and removing images..."
	@docker compose down --rmi all --volumes --remove-orphans || true
	@echo "[2/4] Cleaning Docker build cache..."
	@docker builder prune -a -f
	@echo "[3/4] Building without cache..."
	@docker compose build --no-cache --pull
	@echo "[4/4] Verifying build..."
	@docker images | grep exchange-ews-mcp || echo "Image built"
	@echo "Rebuild complete!"

# Start containers
up:
	@echo "Starting containers..."
	@docker compose up -d
	@echo "Containers started!"

# Stop containers
down:
	@echo "Stopping containers..."
	@docker compose down
	@echo "Containers stopped!"

# Restart containers
restart: down up

# Show last 50 log lines
logs:
	@docker compose logs --tail=50 exchange-ews-mcp

# Follow logs in real-time
logs-follow:
	@docker compose logs -f exchange-ews-mcp

# Full clean (remove everything)
clean:
	@echo "[1/3] Removing containers..."
	@docker compose down
	@echo "[2/3] Removing images..."
	@docker compose rm -f
	@echo "[3/3] Cleaning build cache..."
	@docker builder prune -a -f
	@echo "Clean complete!"

# Development mode: rebuild + start + follow logs
dev: rebuild up
	@echo ""
	@echo "=== Verifying build (check version below) ==="
	@docker compose logs --tail=10 exchange-ews-mcp
	@echo "============================================="
	@echo ""
	@echo "Following logs (Ctrl+C to stop)..."
	@docker compose logs -f exchange-ews-mcp

# Show container status
status:
	@docker compose ps
