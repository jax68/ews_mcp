# Тестирование MCP Server v0.1.6

## Что проверено ✅

### 1. SSE Transport (GET /mcp)
- ✅ Создаётся SSEServerTransport
- ✅ Генерируется sessionId
- ✅ mcpServer.connect() автоматически вызывает start()
- ✅ Отправляется SSE event с endpoint
- ✅ Обработчики onclose и onerror установлены
- ✅ Транспорт сохраняется в Map для маршрутизации POST

### 2. POST маршрутизация
- ✅ POST /mcp?sessionId=xxx маршрутизируется в SSE transport
- ✅ POST /mcp без sessionId маршрутизируется в Streamable HTTP
- ✅ Неизвестные sessionId возвращают 404

### 3. Body чтение
- ✅ Body читается вручную из stream через chunks
- ✅ Buffer.concat() правильно собирает chunks
- ✅ JSON.parse() правильно парсит body
- ✅ parsedBody передаётся в handlePostMessage
- ✅ Пустой body обрабатывается корректно

### 4. Обработка ошибок
- ✅ JSON parse errors возвращают 400
- ✅ Stream errors возвращают 500
- ✅ Все ошибки логируются с stack trace
- ✅ res.headersSent проверяется перед отправкой ответа

### 5. Логирование
- ✅ GET запросы логируются
- ✅ POST запросы логируются
- ✅ Body length логируется
- ✅ Parsed body логируется (первые 200 символов)
- ✅ Ошибки логируются с stack trace

## Потенциальные проблемы ⚠️

### 1. Race conditions
- ✅ bodyReadError флаг предотвращает обработку после ошибки stream
- ✅ Проверка res.headersSent предотвращает двойную отправку ответа

### 2. Memory leaks
- ✅ SSE transports удаляются из Map при закрытии
- ✅ Stream listeners правильно обрабатываются

### 3. Edge cases
- ✅ Пустой body (bodyStr.trim() === '')
- ✅ Невалидный JSON (catch parse error)
- ✅ Stream error (req.on('error'))
- ✅ Неизвестный sessionId (404)

## Что нужно проверить вручную 🔍

1. **Запустить сервер:**
   ```bash
   make dev
   ```

2. **Проверить логи при старте:**
   ```
   EWS MCP Server v0.1.6
   === Exchange EWS MCP Configuration ===
   ...
   ```

3. **Подключиться из n8n:**
   - URL: http://host.docker.internal:3000/mcp
   - Transport: SSE (если есть выбор) или HTTP Streamable

4. **Проверить логи при подключении:**
   ```
   [MCP] GET /mcp
   [MCP] GET request - creating SSE transport
   [MCP] SSE transport created, sessionId: ...
   [MCP] MCP server created, connecting to SSE transport...
   [MCP] MCP server connected to SSE transport
   [MCP] SSE session ... connected
   ```

5. **Проверить логи при вызове инструмента:**
   ```
   [MCP] POST /mcp
   [MCP] Routing POST to SSE session ...
   [MCP] SSE POST raw body length: ...
   [MCP] SSE POST parsed body: {...}
   [MCP] SSE POST handled successfully
   ```

## Ожидаемое поведение ✅

### Успешное подключение:
1. n8n делает GET /mcp
2. Сервер создаёт SSE transport
3. Сервер отправляет SSE event с endpoint
4. n8n делает POST /mcp?sessionId=xxx
5. Сервер читает body
6. Сервер парсит JSON
7. Сервер вызывает handlePostMessage
8. Сервер возвращает 202 Accepted
9. Ответ отправляется через SSE stream

### Ошибки:
- 400 - Invalid JSON
- 404 - Unknown sessionId
- 500 - Internal server error

## Файлы для скачивания 📥

1. `src/mcp/index.ts` - основной файл с SSE fallback
2. `src/mcp/version.ts` - версия 0.1.6
3. `README.md` - обновлённая версия
4. `src/App.tsx` - обновлённая версия

## Команды для проверки 🔧

```bash
# Скачать файлы
# (вручную из репозитория)

# Пересобрать
make dev

# Проверить логи
docker compose logs -f

# Проверить health
curl http://localhost:3000/health

# Проверить root
curl http://localhost:3000/
```

## Вердикт ✅

Код готов к тестированию. Все edge cases обработаны, ошибки логируются, body читается правильно.
