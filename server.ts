import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiRouter } from './src/server/apiRouter.ts';
import { JsonFileCampusRepository, type CampusRepository } from './src/server/repository.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createServerApp(options?: {
  repo?: CampusRepository;
  withFrontend?: boolean;
}): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  const repo = options?.repo ?? new JsonFileCampusRepository();
  app.use('/api/v1', createApiRouter(repo));

  let viteServer: { close: () => Promise<void> } | null = null;

  const shouldMountFrontend = options?.withFrontend ?? process.env.NODE_ENV !== 'test';
  if (shouldMountFrontend) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.ENABLE_HMR === 'true' ? undefined : false,
          ws: process.env.ENABLE_HMR === 'true' ? undefined : false,
          watch: process.env.ENABLE_HMR === 'true' ? undefined : null,
        },
        appType: 'spa',
      });
      viteServer = vite;
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      if (fs.existsSync(distDir)) {
        app.get('/robots.txt', (_req, res) => {
          res.type('text/plain; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
          res.sendFile(path.join(distDir, 'robots.txt'));
        });
        app.get('/sitemap.xml', (_req, res) => {
          res.type('application/xml; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
          res.sendFile(path.join(distDir, 'sitemap.xml'));
        });
        app.get('/llms.txt', (_req, res) => {
          res.type('text/plain; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
          res.sendFile(path.join(distDir, 'llms.txt'));
        });
        app.use(express.static(distDir));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  }

  app.locals.closeVite = async () => {
    if (viteServer) {
      await viteServer.close();
      viteServer = null;
    }
  };

  return app;
}

function getCliFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : undefined;
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === __filename;

if (isEntrypoint) {
  const port = Number(process.env.PORT || getCliFlag('--port') || 3000);
  const host = getCliFlag('--host') || '0.0.0.0';

  createServerApp()
    .then((app) => {
      let retries = 0;
      const maxRetries = 10;
      const server = app.listen(port, host, () => {
        console.log(`KIU Unified Digital Campus server running on http://${host}:${port}`);
      });

      server.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && retries < maxRetries) {
          retries += 1;
          console.warn(`Port ${port} busy (attempt ${retries}/${maxRetries}), retrying...`);
          setTimeout(() => {
            server.close();
            server.listen(port, host);
          }, 300);
          return;
        }
        console.error('Server listen failed:', err);
        process.exit(1);
      });

      let shuttingDown = false;
      const shutdown = async (signal: string) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`Received ${signal}, shutting down server cleanly...`);
        server.close(async () => {
          try {
            if (typeof app.locals.closeVite === 'function') {
              await app.locals.closeVite();
            }
          } catch {
            // ignore vite close errors during shutdown
          }
          process.exit(0);
        });
        setTimeout(() => process.exit(0), 2500).unref();
      };

      process.on('SIGTERM', () => void shutdown('SIGTERM'));
      process.on('SIGINT', () => void shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Failed to initialize KIU Unified Digital Campus server:', err);
      process.exit(1);
    });
}

