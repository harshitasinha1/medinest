import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { corsOrigins } from './config/env.js';
import { errorHandler, requestIdMiddleware } from './middleware/errorHandler.js';
import { authAndClinicRouter } from './routes/authAndClinic.js';
import { billingRouter } from './routes/billing.js';
import { clinicalRouter } from './routes/clinical.js';
import { pharmacyRouter } from './routes/pharmacy.js';

export function createApp() {
  const app = express();

  // Required behind Render / Railway / Vercel / Nginx so rate-limit & secure cookies work accurately
  app.set('trust proxy', 1);

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || corsOrigins.includes(origin)) callback(null, true);
        else callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 180,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Root & API index
  app.get('/', (_req, res) => {
    res.json({
      service: 'MediNest API',
      status: 'running',
      version: 'v1',
      health: '/api/v1/health',
      baseUrl: '/api/v1',
    });
  });

  // Versioned REST API matching frontend src/services/api/index.ts
  app.use('/api/v1', authAndClinicRouter);
  app.use('/api/v1', clinicalRouter);
  app.use('/api/v1', pharmacyRouter);
  app.use('/api/v1', billingRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
        requestId: res.locals.requestId,
      },
    });
  });

  app.use(errorHandler);
  return app;
}
