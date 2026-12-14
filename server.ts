import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { publishArticleToBlog } from './src/server/blogPublisher';
import {
  analyzeNewsletterForOffice,
  generateEditorialArticle,
  PRACTICE_AREAS,
  type PracticeArea,
} from './src/server/geminiArticleEngine';
import { fetchDailyNewsletterEmails } from './src/server/gmailService';
import {
  assertSafePublicUrl,
  AUTHORIZED_ADMIN_EMAIL,
  safeFetchPublicUrlText,
  timingSafeSecretMatch,
  verifyGoogleBearerUser,
} from './src/server/security';
import { loadState, markEmailProcessed, recordPublishedArticle } from './src/server/stateStore';
import {
  getTelegramStatus,
  notifyTelegramNewPost,
  pollTelegramOnce,
  processTelegramUpdate,
  registerTelegramWebhook,
  sendTelegramTestMessage,
  startTelegramPolling,
  type TelegramUpdate,
} from './src/server/telegramService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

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

  // =========================================================================
  // Editorial Automation API (Gmail Lawletter/The News + Gemini + Telegram)
  // =========================================================================
  app.get('/api/editorial/runtime-check', (_req, res) => {
    res.json({ apiOnline: true });
  });

  app.get('/api/editorial/status', async (req, res) => {
    try {
      await verifyGoogleBearerUser(req.headers.authorization);
      const state = loadState();
      res.json({
        adminEmail: AUTHORIZED_ADMIN_EMAIL,
        telegram: getTelegramStatus(),
        state: {
          lastEmailScanAt: state.lastEmailScanAt,
          processedCount: state.processedEmailIds.length,
          history: state.history,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não autorizado.';
      res.status(401).json({ error: msg });
    }
  });

  app.post('/api/editorial/scan-gmail', async (req, res) => {
    try {
      const { accessToken } = await verifyGoogleBearerUser(req.headers.authorization);
      const body = (req.body || {}) as {
        daysBack?: number;
        includeProcessed?: boolean;
        autoPublish?: boolean;
      };
      const daysBack = Math.min(14, Math.max(1, Number(body.daysBack) || 3));
      const includeProcessed = Boolean(body.includeProcessed);
      const autoPublish = Boolean(body.autoPublish);

      const state = loadState();
      const rawEmails = await fetchDailyNewsletterEmails(accessToken, daysBack);
      const filteredEmails = includeProcessed
        ? rawEmails
        : rawEmails.filter((e) => !state.processedEmailIds.includes(e.messageId));

      let publishedCount = 0;
      const scanned = [];

      for (const email of filteredEmails) {
        const analysis = await analyzeNewsletterForOffice({
          subject: email.subject,
          sender: email.sender,
          date: email.date,
          bodyText: email.bodyText,
        });

        const publishedPosts: Array<{
          slug: string;
          title: string;
          category: string;
          liveUrl: string;
          telegramSent: boolean;
        }> = [];

        if (autoPublish && analysis.isRelevant && analysis.matchedTopics.length > 0) {
          for (const topic of analysis.matchedTopics) {
            const articleData = await generateEditorialArticle({
              sourceLabel: `${email.sourceLabel} — ${email.subject}`,
              titleHint: topic.title,
              preferredArea: topic.practiceArea,
              sourceText: `TEMA IDENTIFICADO: ${topic.title}\nPOR QUE IMPORTA: ${topic.rationale}\nENFOQUE: ${topic.angleSummary}\nFATOS EXTRAÍDOS DO E-MAIL:\n${topic.sourceExcerpt}`,
            });

            const published = publishArticleToBlog(articleData);
            let telegramSent = false;
            try {
              telegramSent = await notifyTelegramNewPost({
                sourceLabel: `${email.sourceLabel} (${email.subject})`,
                title: published.title,
                category: published.category,
                summary: articleData.telegramSummary,
                liveUrl: published.liveUrl,
                canonicalUrl: published.canonicalUrl,
              });
            } catch {
              telegramSent = false;
            }

            recordPublishedArticle({
              slug: published.slug,
              title: published.title,
              category: published.category,
              url: published.liveUrl,
              sourceType: 'gmail',
              sourceLabel: `${email.sourceLabel}: ${email.subject}`,
              createdAt: new Date().toISOString(),
              telegramSent,
            });

            publishedPosts.push({
              slug: published.slug,
              title: published.title,
              category: published.category,
              liveUrl: published.liveUrl,
              telegramSent,
            });
            publishedCount += 1;
          }
          markEmailProcessed(email.messageId);
        } else if (!autoPublish) {
          markEmailProcessed(email.messageId);
        } else {
          markEmailProcessed(email.messageId);
        }

        scanned.push({
          messageId: email.messageId,
          sender: email.sender,
          sourceLabel: email.sourceLabel,
          subject: email.subject,
          date: email.date,
          alreadyProcessed: state.processedEmailIds.includes(email.messageId),
          isRelevant: analysis.isRelevant,
          newsletterSummary: analysis.newsletterSummary,
          matchedTopics: analysis.matchedTopics,
          publishedPosts,
        });
      }

      res.json({
        emails: scanned,
        publishedCount,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar Gmail.';
      const statusCode =
        msg.includes('Token') || msg.includes('Sessão') || msg.includes('restrito') ? 401 : 500;
      res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/editorial/publish-topic', async (req, res) => {
    try {
      await verifyGoogleBearerUser(req.headers.authorization);
      const body = (req.body || {}) as {
        sourceLabel?: string;
        titleHint?: string;
        sourceText?: string;
        sourceUrl?: string;
        preferredArea?: string;
        sourceType?: 'gmail' | 'telegram' | 'manual';
      };

      const rawText = String(body.sourceText || '').trim();
      const rawUrl = String(body.sourceUrl || '').trim();
      if (!rawText && !rawUrl) {
        res.status(400).json({ error: 'Informe um link ou texto-base para gerar o artigo.' });
        return;
      }

      let combinedText = rawText;
      let resolvedTitleHint = body.titleHint;

      if (rawUrl) {
        const fetched = await safeFetchPublicUrlText(rawUrl);
        if (!resolvedTitleHint) resolvedTitleHint = fetched.title;
        combinedText = [
          rawText && rawText !== rawUrl ? `OBSERVAÇÕES DO ESCRITÓRIO:\n${rawText}\n` : '',
          `CONTEÚDO DO LINK (${fetched.url}):\n${fetched.text}`,
        ]
          .filter(Boolean)
          .join('\n');
      }

      const preferredArea = PRACTICE_AREAS.includes(body.preferredArea as PracticeArea)
        ? (body.preferredArea as PracticeArea)
        : undefined;

      const articleData = await generateEditorialArticle({
        sourceLabel: body.sourceLabel || 'Redação Editorial Lucas Cavalcante Advocacia',
        titleHint: resolvedTitleHint,
        sourceText: combinedText,
        sourceUrl: rawUrl || undefined,
        preferredArea,
      });

      const published = publishArticleToBlog(articleData);
      let telegramSent = false;
      try {
        telegramSent = await notifyTelegramNewPost({
          sourceLabel: body.sourceLabel || 'Central Editorial',
          title: published.title,
          category: published.category,
          summary: articleData.telegramSummary,
          liveUrl: published.liveUrl,
          canonicalUrl: published.canonicalUrl,
        });
      } catch {
        telegramSent = false;
      }

      recordPublishedArticle({
        slug: published.slug,
        title: published.title,
        category: published.category,
        url: published.liveUrl,
        sourceType: body.sourceType || 'manual',
        sourceLabel: body.sourceLabel || rawUrl || 'Pauta Manual',
        createdAt: new Date().toISOString(),
        telegramSent,
      });

      res.json({
        ...published,
        telegramSent,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao publicar artigo.';
      const statusCode =
        msg.includes('Token') || msg.includes('Sessão') || msg.includes('restrito') ? 401 : 400;
      res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/editorial/telegram-sync', async (req, res) => {
    try {
      await verifyGoogleBearerUser(req.headers.authorization);
      const processedUpdates = await pollTelegramOnce();
      res.json({ processedUpdates });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar Telegram.';
      const statusCode =
        msg.includes('Token') || msg.includes('Sessão') || msg.includes('restrito') ? 401 : 500;
      res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/editorial/test-telegram', async (req, res) => {
    try {
      await verifyGoogleBearerUser(req.headers.authorization);
      await sendTelegramTestMessage();
      res.json({ sent: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar teste para o Telegram.';
      const statusCode =
        msg.includes('Token') || msg.includes('Sessão') || msg.includes('restrito') ? 401 : 400;
      res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/editorial/register-telegram-webhook', async (req, res) => {
    try {
      await verifyGoogleBearerUser(req.headers.authorization);
      const body = (req.body || {}) as { webhookUrl?: string };
      const rawUrl = String(body.webhookUrl || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'Informe a URL HTTPS pública do webhook.' });
        return;
      }
      const parsed = await assertSafePublicUrl(rawUrl);
      if (parsed.protocol !== 'https:') {
        res.status(400).json({ error: 'O Telegram exige URL HTTPS para registro de webhook.' });
        return;
      }
      const result = await registerTelegramWebhook(parsed.toString());
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar webhook no Telegram.';
      const statusCode =
        msg.includes('Token') || msg.includes('Sessão') || msg.includes('restrito') ? 401 : 400;
      res.status(statusCode).json({ error: msg });
    }
  });

  // Telegram Bot Webhook endpoint (verifies secret token if TELEGRAM_WEBHOOK_SECRET is configured)
  app.post('/api/telegram/webhook', async (req, res) => {
    const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    if (expectedSecret) {
      const headerSecret = req.header('x-telegram-bot-api-secret-token');
      if (!timingSafeSecretMatch(headerSecret, expectedSecret)) {
        res.status(401).json({ error: 'Invalid webhook secret' });
        return;
      }
    }

    const update = req.body as TelegramUpdate;
    if (!update || typeof update.update_id !== 'number') {
      res.status(400).json({ error: 'Invalid Telegram update payload' });
      return;
    }

    res.json({ ok: true });
    void processTelegramUpdate(update).catch((err) => {
      console.error('Telegram webhook processing error:', err);
    });
  });

  // Optional unattended daily webhook for external scheduler (e.g. Google Apps Script)
  app.post('/api/automacao/ingest-email', async (req, res) => {
    const expectedSecret = (process.env.AUTOMATION_WEBHOOK_SECRET || '').trim();
    const providedSecret = req.header('x-automation-secret');
    if (!expectedSecret || !timingSafeSecretMatch(providedSecret, expectedSecret)) {
      res.status(401).json({ error: 'Secret inválido ou não configurado.' });
      return;
    }

    try {
      const body = (req.body || {}) as {
        messageId?: string;
        sender?: string;
        subject?: string;
        date?: string;
        bodyText?: string;
      };
      const sender = String(body.sender || '');
      const subject = String(body.subject || '');
      const bodyText = String(body.bodyText || '');
      if (!bodyText || bodyText.length < 40) {
        res.status(400).json({ error: 'Conteúdo do e-mail insuficiente.' });
        return;
      }

      const combined = `${sender} ${subject}`.toLowerCase();
      const sourceLabel = combined.includes('lawletter')
        ? 'Lawletter'
        : combined.includes('the news') || combined.includes('thenews')
          ? 'The News'
          : null;

      if (!sourceLabel) {
        res.json({ ignored: true, reason: 'Remetente não corresponde a Lawletter ou The News.' });
        return;
      }

      const msgId = String(body.messageId || `${sourceLabel}:${subject}:${body.date || ''}`);
      const state = loadState();
      if (state.processedEmailIds.includes(msgId)) {
        res.json({ ignored: true, reason: 'E-mail já processado anteriormente.' });
        return;
      }

      const analysis = await analyzeNewsletterForOffice({
        subject,
        sender,
        date: String(body.date || new Date().toISOString()),
        bodyText,
      });

      const publishedPosts = [];
      if (analysis.isRelevant && analysis.matchedTopics.length > 0) {
        for (const topic of analysis.matchedTopics) {
          const articleData = await generateEditorialArticle({
            sourceLabel: `${sourceLabel} — ${subject}`,
            titleHint: topic.title,
            preferredArea: topic.practiceArea,
            sourceText: `TEMA IDENTIFICADO: ${topic.title}\nPOR QUE IMPORTA: ${topic.rationale}\nENFOQUE: ${topic.angleSummary}\nFATOS EXTRAÍDOS DO E-MAIL:\n${topic.sourceExcerpt}`,
          });

          const published = publishArticleToBlog(articleData);
          let telegramSent = false;
          try {
            telegramSent = await notifyTelegramNewPost({
              sourceLabel: `${sourceLabel} (${subject})`,
              title: published.title,
              category: published.category,
              summary: articleData.telegramSummary,
              liveUrl: published.liveUrl,
              canonicalUrl: published.canonicalUrl,
            });
          } catch {
            telegramSent = false;
          }

          recordPublishedArticle({
            slug: published.slug,
            title: published.title,
            category: published.category,
            url: published.liveUrl,
            sourceType: 'gmail',
            sourceLabel: `${sourceLabel}: ${subject}`,
            createdAt: new Date().toISOString(),
            telegramSent,
          });
          publishedPosts.push({ ...published, telegramSent });
        }
      }

      markEmailProcessed(msgId);
      res.json({
        processed: true,
        isRelevant: analysis.isRelevant,
        publishedPosts,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar e-mail.';
      res.status(500).json({ error: msg });
    }
  });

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
