import { readFile } from 'node:fs/promises';
import { type Server, createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import type { BindAddress } from '../domain/bind-address.js';
import type { BoundServerHandle, LocalSpaRequestHandler, LocalSpaServer } from '../domain/ports.js';

const STRICT_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'";

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

const FALLBACK_SHELL_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Contrapunctum Offline Studio</title>
</head>
<body>
  <main id="app">Contrapunctum Offline C1-C3 Studio (127.0.0.1)</main>
</body>
</html>
`;

export class NodeLocalSpaServer implements LocalSpaServer {
  private server: Server | null = null;

  constructor(private readonly viewerDistDir: string) {}

  async start(bind: BindAddress, handler: LocalSpaRequestHandler): Promise<BoundServerHandle> {
    if (this.server) {
      throw new Error('LocalSpaServer is already running');
    }

    const server = createServer(async (req, res) => {
      try {
        const rawUrl = req.url ?? '/';
        const parsed = new URL(rawUrl, 'http://127.0.0.1');
        if (parsed.pathname.startsWith('/api/')) {
          const searchParams: Record<string, string> = {};
          for (const [k, v] of parsed.searchParams.entries()) {
            searchParams[k] = v;
          }
          const resp = await handler({
            method: req.method ?? 'GET',
            pathname: parsed.pathname,
            searchParams,
          });
          res.writeHead(resp.status, {
            ...resp.headers,
            'content-security-policy': STRICT_CSP,
          });
          res.end(resp.body);
          return;
        }

        const rel = parsed.pathname === '/' ? 'index.html' : parsed.pathname.replace(/^\/+/, '');
        const safeRel = normalize(rel);
        if (safeRel.startsWith('..') || safeRel.includes('\0')) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Invalid path');
          return;
        }

        const targetPath = resolve(this.viewerDistDir, safeRel);
        if (!targetPath.startsWith(resolve(this.viewerDistDir))) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Invalid path');
          return;
        }

        try {
          const data = await readFile(targetPath);
          const mime = MIME_TYPES[extname(targetPath)] ?? 'application/octet-stream';
          res.writeHead(200, {
            'content-type': mime,
            'content-security-policy': STRICT_CSP,
          });
          res.end(data);
        } catch {
          try {
            const indexHtml = await readFile(join(this.viewerDistDir, 'index.html'));
            res.writeHead(200, {
              'content-type': 'text/html; charset=utf-8',
              'content-security-policy': STRICT_CSP,
            });
            res.end(indexHtml);
          } catch {
            res.writeHead(200, {
              'content-type': 'text/html; charset=utf-8',
              'content-security-policy': STRICT_CSP,
            });
            res.end(FALLBACK_SHELL_HTML);
          }
        }
      } catch {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Internal server error');
      }
    });

    this.server = server;

    return new Promise<BoundServerHandle>((resolveStart, rejectStart) => {
      server.once('error', rejectStart);
      server.listen(bind.port, bind.host, () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          rejectStart(new Error('Failed to resolve bound TCP port'));
          return;
        }
        resolveStart({ url: bind.toHttpUrl(addr.port), port: addr.port });
      });
    });
  }

  async stop(): Promise<void> {
    const srv = this.server;
    if (!srv) return;
    this.server = null;
    srv.closeAllConnections();
    await new Promise<void>((resolveClose, rejectClose) => {
      srv.close((err) => {
        if (err) rejectClose(err);
        else resolveClose();
      });
    });
  }

  async openBrowser(_url: string): Promise<void> {
    // Intentionally a safe no-op in headless/CI environments when not overridden
  }
}
