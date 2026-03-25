import { createServer } from 'http';
import next from 'next';
import { parse } from 'url';
import { createWSServer, broadcast } from './src/lib/websocket/server';
import { generateMockStatus, generateMockHistory } from './src/lib/grpc/mock-data';
import {
  createStatusMessage,
  createHistoryMessage,
  createEventMessage,
} from './src/lib/websocket/protocol';

const dev = process.env.NODE_ENV !== 'production';
const port = parseInt(process.env.PORT || '3000', 10);
const statusPollMs = parseInt(process.env.STATUS_POLL_MS || '1000', 10);
const historyPollMs = parseInt(process.env.HISTORY_POLL_MS || '5000', 10);

const app = next({ dev });
const handle = app.getRequestHandler();

const startTime = Date.now();
let statusInterval: ReturnType<typeof setInterval> | null = null;
let historyInterval: ReturnType<typeof setInterval> | null = null;

/** Matches client `demoMode`: `demo` = simulated maritime + telemetry, `live` = real dish focus */
let clientUiMode: 'demo' | 'live' =
  process.env.DEMO_MODE === 'true' ? 'demo' : process.env.DEMO_MODE === 'false' ? 'live' : 'live';

function pollStatus(): void {
  const elapsed = Date.now() - startTime;
  const status = generateMockStatus(elapsed);
  if (status) broadcast(createStatusMessage(status));
}

function pollHistory(): void {
  const history = generateMockHistory();
  broadcast(createHistoryMessage(history));
}

async function main() {
  console.log('\u{1F6F0}\uFE0F  KDA Mission Control starting...');
  console.log(`   Port: ${port}`);
  console.log('');

  await app.prepare();

  const server = createServer(async (req, res) => {
    const parsedUrl = parse(req.url || '/', true);

    if (parsedUrl.pathname === '/api/mode') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ mode: clientUiMode }));
        return;
      }
      if (req.method === 'POST') {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          try {
            const raw = Buffer.concat(chunks).toString();
            const body = raw ? JSON.parse(raw) : {};
            clientUiMode = body.mode === 'live' ? 'live' : 'demo';
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ mode: clientUiMode }));
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid JSON body' }));
          }
        });
        return;
      }
    }

    handle(req, res, parsedUrl);
  });

  // Attach WebSocket server
  createWSServer(server);

  broadcast(
    createEventMessage({
      timestamp: Date.now(),
      message: 'KDA Mission Control — tracking ARVAKER constellation via TLE',
      type: 'info',
    })
  );

  // Start polling loops (simulated telemetry)
  statusInterval = setInterval(pollStatus, statusPollMs);
  historyInterval = setInterval(pollHistory, historyPollMs);
  pollStatus();
  pollHistory();

  server.listen(port, () => {
    console.log(`\u{1F680} Server listening on http://localhost:${port}`);
    console.log('\u{1F6F0}\uFE0F  Tracking ARVAKER satellites via CelesTrak TLE data');
  });

  // Graceful shutdown
  const shutdown = () => {
    console.log('\n\u{1F6D1} Shutting down...');
    if (statusInterval) clearInterval(statusInterval);
    if (historyInterval) clearInterval(historyInterval);
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
