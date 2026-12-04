import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { initDatabase } from './server/db.ts';
import { verifyCsrfHeader } from './server/middleware.ts';
import { authRouter } from './server/routes/auth.ts';
import { pinRouter } from './server/routes/pin.ts';
import { proRouter } from './server/routes/pro.ts';
import { merchantRouter } from './server/routes/merchant.ts';
import { publicStoreRouter } from './server/routes/publicStore.ts';
import { adminRouter } from './server/routes/admin.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'sellify' });
});

// Public Storefront & Uploaded Assets (CSRF header verified for state-changing checkout)
app.use('/api/public', verifyCsrfHeader, publicStoreRouter);

// Authenticated & Protected SaaS API Routes
app.use('/api/auth', verifyCsrfHeader, authRouter);
app.use('/api/pin', verifyCsrfHeader, pinRouter);
app.use('/api/pro', verifyCsrfHeader, proRouter);
app.use('/api/merchant', verifyCsrfHeader, merchantRouter);
app.use('/api/admin', verifyCsrfHeader, adminRouter);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SELLIFY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
