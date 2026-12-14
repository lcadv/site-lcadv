import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  app.get('/robots.txt', (_req, res) => {
    const filePath = path.resolve(
      __dirname,
      isProduction ? 'dist/robots.txt' : 'robots.txt'
    );
    if (fs.existsSync(filePath)) {
      res.type('text/plain').sendFile(filePath);
    } else {
      res.status(404).send('Not found');
    }
  });

  app.get('/sitemap.xml', (_req, res) => {
    const filePath = path.resolve(
      __dirname,
      isProduction ? 'dist/sitemap.xml' : 'sitemap.xml'
    );
    if (fs.existsSync(filePath)) {
      res.type('application/xml').sendFile(filePath);
    } else {
      res.status(404).send('Not found');
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { extensions: ['html'] }));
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
      if (pathname === '/politica-de-privacidade' || pathname === '/politica-de-privacidade/') {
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
