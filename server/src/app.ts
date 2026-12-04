/**
 * Builds the Express app: security middleware -> API routes -> built frontend -> errors.
 */
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { adminRouter } from './routes/admin.routes';
import { assistantRouter } from './routes/assistant.routes';
import { authRouter } from './routes/auth.routes';
import { bookingsRouter } from './routes/bookings.routes';
import { healthRouter } from './routes/misc.routes';
import { tripsRouter } from './routes/trips.routes';
import { apiNotFound, errorHandler } from './utils/http';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin })); // only our own frontend may call the API
  app.use(express.json({ limit: '300kb' })); // big enough for the long-input test, small enough to be safe

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/trips', tripsRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/assistant', assistantRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', apiNotFound);

  // Production: serve the built React app so the whole project deploys as ONE Node app.
  const indexHtml = path.join(config.clientDistDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDistDir));
    // Any non-API GET returns index.html so React Router can handle the URL.
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(indexHtml) : next()));
  }

  app.use(errorHandler);
  return app;
}
