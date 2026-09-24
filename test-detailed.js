#!/usr/bin/env node

/**
 * Детальный тест SSE transport
 * Эмулирует поведение n8n MCP Client
 */

const http = require('http');

const BASE_URL = 'http://localhost:3000';

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...headers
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
        'Accept': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      }
    };

    const req = http.request(options, (res) => {
      console.log('SSE Response status:', res.statusCode);
      console.log('SSE Response headers:', res.headers);

      if (res.statusCode !== 200) {
        reject(new Error(`SSE connection failed: ${res.statusCode}`));
        return;
      }

      let buffer = '';
      let sessionId = null;
      let endpoint = null;

      res.on('data', (chunk) => {
        buffer += chunk.toString();
        console.log('SSE chunk received:', chunk.toString());
        
        // Parse SSE format
        const lines = buffer.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          
          if (line.startsWith('event:')) {
            const eventType = line.substring(6).trim();
            console.log('SSE event type:', eventType);
            
            // Next line should be data
            if (i + 1 < lines.length) {
              const dataLine = lines[i + 1].trim();
              console.log('SSE event data:', dataLine);
              
              if (eventType === 'endpoint' && dataLine.startsWith('data:')) {
                const endpointPath = dataLine.substring(5).trim();
                console.log('SSE endpoint path:', endpointPath);
                
                const endpointUrl = new URL(endpointPath, BASE_URL);
                sessionId = endpointUrl.searchParams.get('sessionId');
                endpoint = endpointPath;
                
                console.log('Extracted sessionId:', sessionId);
                console.log('Extracted endpoint:', endpoint);
                
                resolve({ sessionId, endpoint, response: res });
                return;
              }
            }
          }
        }
      });

      res.on('error', (err) => {
        console.error('SSE stream error:', err);
        reject(err);
      });

      res.on('close', () => {
        console.log('SSE stream closed');
        if (!sessionId) {
          reject(new Error('SSE stream closed before receiving endpoint'));
        }
      });
    });

    req.on('error', (err) => {
      console.error('SSE request error:', err);
      reject(err);
    });

    req.end();

    setTimeout(() => {
      if (!sessionId) {
        reject(new Error('SSE connection timeout'));
      }
    }, 10000);
  });
}

async function testSSEConnection() {
  console.log('\n=== Test 1: SSE Connection ===\n');
  
  try {
    const { sessionId, endpoint } = await connectSSE();
    console.log('✓ SSE connected successfully');
    console.log('  sessionId:', sessionId);
    console.log('  endpoint:', endpoint);
    return { sessionId, endpoint };
  } catch (err) {
    console.error('✗ SSE connection failed:', err.message);
    throw err;
  }
}

async function testInitialize(sessionId, endpoint) {
  console.log('\n=== Test 2: Initialize Request ===\n');
  
  const initRequest = {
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
  };
  
  console.log('Sending initialize request to:', endpoint);
  console.log('Request body:', JSON.stringify(initRequest, null, 2));
  
  try {
    const response = await makeRequest('POST', endpoint, initRequest);
    console.log('Response status:', response.status);
    console.log('Response headers:', response.headers);
    console.log('Response body:', response.body);
    
    if (response.status !== 202) {
      throw new Error(`Initialize failed: ${response.status} - ${response.body}`);
    }
    
    console.log('✓ Initialize successful');
  } catch (err) {
    console.error('✗ Initialize failed:', err.message);
    throw err;
  }
}

async function testToolsList(sessionId, endpoint) {
  console.log('\n=== Test 3: Tools List Request ===\n');
  
  const toolsRequest = {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {}
  };
  
  console.log('Sending tools/list request to:', endpoint);
  console.log('Request body:', JSON.stringify(toolsRequest, null, 2));
  
  try {
    const response = await makeRequest('POST', endpoint, toolsRequest);
    console.log('Response status:', response.status);
    console.log('Response headers:', response.headers);
    console.log('Response body:', response.body);
    
    if (response.status !== 202) {
      throw new Error(`Tools list failed: ${response.status} - ${response.body}`);
    }
    
    console.log('✓ Tools list successful');
    
    // Parse response to check if tools are returned
    try {
      const data = JSON.parse(response.body);
      console.log('Parsed response:', JSON.stringify(data, null, 2));
    } catch (e) {
      console.log('Note: Response is not JSON (expected for SSE)');
    }
  } catch (err) {
    console.error('✗ Tools list failed:', err.message);
    throw err;
  }
}

async function testHealth() {
  console.log('\n=== Test 4: Health Check ===\n');
  
  try {
    const response = await makeRequest('GET', '/health');
    console.log('Response status:', response.status);
    console.log('Response body:', response.body);
    
    if (response.status !== 200) {
      throw new Error(`Health check failed: ${response.status}`);
    }
    
    const data = JSON.parse(response.body);
    if (data.status !== 'ok') {
      throw new Error(`Health check status: ${data.status}`);
    }
    
    console.log('✓ Health check successful');
  } catch (err) {
    console.error('✗ Health check failed:', err.message);
    throw err;
  }
}

async function runTests() {
  console.log('\n========================================');
  console.log('MCP Server Detailed Test Suite');
  console.log('========================================\n');
  
  let sseConnection = null;
  
  try {
    await testHealth();
    
    const { sessionId, endpoint } = await testSSEConnection();
    sseConnection = { sessionId, endpoint };
    
    await testInitialize(sessionId, endpoint);
    
    // Wait a bit for SSE to process
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    await testToolsList(sessionId, endpoint);
    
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
