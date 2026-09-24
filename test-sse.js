#!/usr/bin/env node

/**
 * Test script for SSE transport
 * Simulates n8n MCP client behavior
 */

const BASE_URL = 'http://localhost:3000';

async function testSSE() {
  console.log('=== Testing SSE Transport ===\n');

  // Step 1: Connect via GET (establish SSE)
  console.log('Step 1: GET /mcp (establish SSE connection)');
  const eventSource = new EventSource(`${BASE_URL}/mcp`);
  
  let sessionId = null;
  
  eventSource.onmessage = (event) => {
    console.log('SSE message received:', event.data);
    const data = JSON.parse(event.data);
    if (data.endpoint) {
      sessionId = new URL(data.endpoint, BASE_URL).searchParams.get('sessionId');
      console.log('Session ID extracted:', sessionId);
      
      // Step 2: Send initialize request
      testInitialize();
    }
  };

  eventSource.onerror = (err) => {
    console.error('SSE error:', err);
  };

  async function testInitialize() {
    if (!sessionId) {
      console.error('No sessionId available');
      return;
    }

    console.log('\nStep 2: POST /mcp?sessionId=... (initialize)');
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

    try {
      const response = await fetch(`${BASE_URL}/mcp?sessionId=${sessionId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(initRequest)
      });

      console.log('Response status:', response.status);
      const text = await response.text();
      console.log('Response body:', text);
    } catch (err) {
      console.error('POST error:', err);
    }

    // Step 3: Request tools list
    setTimeout(() => testToolsList(), 1000);
  }

  async function testToolsList() {
    if (!sessionId) return;

    console.log('\nStep 3: POST /mcp?sessionId=... (tools/list)');
    const toolsRequest = {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {}
    };

    try {
      const response = await fetch(`${BASE_URL}/mcp?sessionId=${sessionId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(toolsRequest)
      });

      console.log('Response status:', response.status);
      const text = await response.text();
      console.log('Response body:', text);
    } catch (err) {
      console.error('POST error:', err);
    }

    // Cleanup
    setTimeout(() => {
      console.log('\n=== Test completed ===');
      eventSource.close();
      process.exit(0);
    }, 2000);
  }

  // Timeout after 10 seconds
  setTimeout(() => {
    console.error('\nTest timeout');
    eventSource.close();
    process.exit(1);
  }, 10000);
}

testSSE().catch(console.error);
