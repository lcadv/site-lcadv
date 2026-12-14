import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createEditorialApp } from './src/server/createApp.js';
import { startTelegramPolling } from './src/server/telegramService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createEditorialApp({ serverless: false, isProduction });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { extensions: ['html'] }));
    app.get('/automacao', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'automacao.html'));
    });
    app.get('/politica-de-privacidade', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'politica-de-privacidade.html'));
    });
    app.get('/blog', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'blog/index.html'));
    });
    app.get('/', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    app.use('/assets', express.static(path.resolve(__dirname, 'assets')));
    app.use((req, _res, next) => {
      const [pathname, query] = req.url.split('?');
      const suffix = query ? `?${query}` : '';
      if (pathname === '/automacao' || pathname === '/automacao/') {
        req.url = `/automacao.html${suffix}`;
      } else if (pathname === '/politica-de-privacidade' || pathname === '/politica-de-privacidade/') {
        req.url = `/politica-de-privacidade.html${suffix}`;
      } else if (pathname === '/blog' || pathname === '/blog/') {
        req.url = `/blog/index.html${suffix}`;
      } else if (pathname.startsWith('/blog/') && !pathname.endsWith('.html')) {
        const candidate = path.resolve(__dirname, `${pathname.slice(1)}.html`);
        if (fs.existsSync(candidate)) {
          req.url = `${pathname}.html${suffix}`;
        }
      }
      next();
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lucas Cavalcante Advocacia server listening on http://0.0.0.0:${PORT}`);
    void startTelegramPolling();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
