/**
 * Free Cloudflare Worker CORS Relay for NSE cm-market MCP
 * Strips NSE's duplicate Access-Control-Allow-Origin headers so browsers
 * on GitHub Pages can fetch live NSE market data directly on page refresh.
 */
const ALLOWED_ORIGINS = new Set([
  'https://pnikam298-source.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://pnikam298-source.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: corsHeaders(origin) });
    }

    const upstream = await fetch('https://mcp.nseindia.in/cmmkt/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': 'NSE-Breadth-Ledger-Relay/1.0',
      },
      body: await request.text(),
    });

    const body = await upstream.text();
    const headers = new Headers(corsHeaders(origin));
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json');

    return new Response(body, { status: upstream.status, headers });
  },
};
