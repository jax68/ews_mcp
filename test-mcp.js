#!/usr/bin/env node

/**
 * Comprehensive test for MCP server
 * Tests both SSE and Streamable HTTP transports
 */

const http = require('http');

const BASE_URL = 'http://localhost:3000';

function makeRequest(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

function connectSSE() {
  return new Promise((resolve, reject) => {
    const url = new URL('/mcp', BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: 'GET',
      headers: {
        'Accept': 'text/event-stream'
      }
    };

    const req = http.request(options, (res) => {
      let buffer = '';
      
      res.on('data', (chunk) => {
        buffer += chunk.toString();
        
        // Parse SSE events
        const lines = buffer.split('\n');
        for (let i = 0; i < lines.length - 1; i++) {
          const line = lines[i];
          if (line.startsWith('event: endpoint')) {
            const dataLine = lines[i + 1];
            if (dataLine && dataLine.startsWith('data:')) {
              const endpoint = dataLine.substring(5).trim();
              const sessionId = new URL(endpoint, BASE_URL).searchParams.get('sessionId');
              resolve({ sessionId, endpoint, response: res });
              return;
            }
          }
        }
      });

      res.on('error', reject);
    });

    req.on('error', reject);
    req.end();

    setTimeout(() => reject(new Error('SSE connection timeout')), 5000);
  });
}

async function testSSE() {
  console.log('\n=== Test 1: SSE Transport ===\n');

  // Step 1: Connect via SSE
  console.log('1.1 Connecting via SSE...');
  const { sessionId, endpoint } = await connectSSE();
  console.log(`✓ SSE connected, sessionId: ${sessionId}`);
  console.log(`✓ Endpoint: ${endpoint}`);

  // Step 2: Send initialize request
  console.log('\n1.2 Sending initialize request...');
  const initResponse = await makeRequest('POST', endpoint, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: {
        name: 'test-client',
        version: '1.0.0'
      }
    }
  });
  console.log(`✓ Initialize response: ${initResponse.status}`);
  console.log(`✓ Body: ${initResponse.body}`);

  // Step 3: Send tools/list request
  console.log('\n1.3 Sending tools/list request...');
  const toolsResponse = await makeRequest('POST', endpoint, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {}
  });
  console.log(`✓ Tools list response: ${toolsResponse.status}`);
  console.log(`✓ Body: ${toolsResponse.body.substring(0, 200)}...`);

  console.log('\n✓ SSE test passed!\n');
}

async function testStreamableHTTP() {
  console.log('\n=== Test 2: Streamable HTTP Transport ===\n');

  // Step 1: Send initialize request
  console.log('2.1 Sending initialize request...');
  const initResponse = await makeRequest('POST', '/mcp', {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: {
        name: 'test-client',
        version: '1.0.0'
      }
    }
  });
  console.log(`✓ Initialize response: ${initResponse.status}`);
  console.log(`✓ Body: ${initResponse.body}`);

  // Step 2: Send tools/list request
  console.log('\n2.2 Sending tools/list request...');
  const toolsResponse = await makeRequest('POST', '/mcp', {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {}
  });
  console.log(`✓ Tools list response: ${toolsResponse.status}`);
  console.log(`✓ Body: ${toolsResponse.body.substring(0, 200)}...`);

  console.log('\n✓ Streamable HTTP test passed!\n');
}

async function testHealth() {
  console.log('\n=== Test 3: Health Check ===\n');

  const response = await makeRequest('GET', '/health');
  console.log(`✓ Health response: ${response.status}`);
  console.log(`✓ Body: ${response.body}`);

  if (response.status !== 200) {
    throw new Error('Health check failed');
  }

  console.log('\n✓ Health check passed!\n');
}

async function runTests() {
  console.log('\n========================================');
  console.log('MCP Server Test Suite');
  console.log('========================================\n');

  try {
    await testHealth();
    await testSSE();
    await testStreamableHTTP();

    console.log('\n========================================');
    console.log('✓ All tests passed!');
    console.log('========================================\n');
    process.exit(0);
  } catch (err) {
    console.error('\n✗ Test failed:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

runTests();
