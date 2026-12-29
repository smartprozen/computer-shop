/*
 * Production server entry for cPanel "Setup Node.js App" (Passenger) and plain Node hosting.
 *
 * Passenger sets PORT to either a TCP port or a UNIX socket path; http.Server.listen()
 * accepts both. The app must be built first (`npm run build`).
 */
const http = require('node:http');
const next = require('next');

const dir = __dirname;
const listenTarget = process.env.PORT || 3000;
const numericPort = Number(listenTarget);

async function main() {
  const app = next({ dev: false, dir, hostname: '127.0.0.1', port: Number.isFinite(numericPort) ? numericPort : 3000 });
  await app.prepare();
  const handle = app.getRequestHandler();

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('[server] request error', err);
      if (!res.headersSent) res.statusCode = 500;
      res.end('Internal Server Error');
    });
  });

  server.listen(listenTarget, () => {
    console.log(`[server] কম্পিউটার শপ listening on ${listenTarget}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[server] failed to start', err);
  process.exit(1);
});
