import express from 'express';
import { createApiRouter } from '../src/server/apiRouter.ts';
import { JsonFileCampusRepository } from '../src/server/repository.ts';

const app = express();
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));

const repo = new JsonFileCampusRepository();
const apiRouter = createApiRouter(repo);

app.use('/api/v1', apiRouter);

// Keep responses cleanly JSON-formatted if an unknown API path is requested
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'API_ROUTE_NOT_FOUND',
      message: `API endpoint not found: ${req.method} ${req.path}`,
    },
  });
});

export default app;
