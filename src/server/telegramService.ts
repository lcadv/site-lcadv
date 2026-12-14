import { publishArticleToBlog } from './blogPublisher.js';
import { generateEditorialArticle } from './geminiArticleEngine.js';
import { escapeHtml, safeFetchPublicUrlText } from './security.js';
import {
  getLastTelegramUpdateId,
  recordPublishedArticle,
  setLastTelegramUpdateId,
} from './stateStore.js';

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number | string; type?: string; title?: string; username?: string };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
    caption?: string;
  };
  channel_post?: {
    message_id: number;
    chat: { id: number | string; type?: string; title?: string };
    text?: string;
    caption?: string;
  };
}

let pollingActive = false;

export function getTelegramStatus() {
  return {
    botConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
    chatIdConfigured: Boolean((process.env.TELEGRAM_CHAT_ID || '').trim()),
    pollingActive,
  };
}

async function callTelegramApi<T>(method: string, body?: Record<string, unknown>): Promise<T> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN não configurado nas Secrets do servidor.');
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });

  const payload = (await res.json()) as { ok: boolean; description?: string; result: T };
  if (!res.ok || !payload.ok) {
    throw new Error(payload.description || `Falha na API do Telegram (${res.status})`);
  }
  return payload.result;
}

export async function sendTelegramHtmlMessage(
  htmlMessage: string,
  targetChatId?: string | number
): Promise<boolean> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(targetChatId || process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return false;

  await callTelegramApi('sendMessage', {
    chat_id: chatId,
    text: htmlMessage,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
  });
  return true;
}

export async function notifyTelegramNewPost(params: {
  sourceLabel: string;
  title: string;
  category: string;
  summary: string;
  liveUrl: string;
  canonicalUrl: string;
}): Promise<boolean> {
  const lines = [
    `<b>Novo Artigo Publicado — Lucas Cavalcante Advocacia</b>`,
    ``,
    `<b>Área:</b> ${escapeHtml(params.category)}`,
    `<b>Origem:</b> ${escapeHtml(params.sourceLabel)}`,
    `<b>Título:</b> ${escapeHtml(params.title)}`,
    ``,
    `${escapeHtml(params.summary)}`,
    ``,
    `<b>Acessar artigo:</b> <a href="${escapeHtml(params.liveUrl)}">${escapeHtml(params.liveUrl)}</a>`,
  ];

  if (params.canonicalUrl !== params.liveUrl) {
    lines.push(`<b>URL Canônica:</b> ${escapeHtml(params.canonicalUrl)}`);
  }

  return sendTelegramHtmlMessage(lines.join('\n'));
}

export async function sendTelegramTestMessage(): Promise<boolean> {
  const sent = await sendTelegramHtmlMessage(
    [
      `<b>Teste de Conexão — Lucas Cavalcante Advocacia</b>`,
      ``,
      `Seu bot do Telegram está conectado e pronto para enviar novos artigos e receber links ou textos para publicação automática.`,
    ].join('\n')
  );
  if (!sent) {
    throw new Error('Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas Secrets antes de testar.');
  }
  return sent;
}

export async function registerTelegramWebhook(webhookUrl: string): Promise<{
  webhookUrl: string;
  hasSecret: boolean;
}> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN não configurado nas Secrets.');
  }
  const secretToken = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ['message', 'channel_post'],
  };
  if (secretToken) {
    payload.secret_token = secretToken;
  }
  await callTelegramApi('setWebhook', payload);
  pollingActive = false;
  return {
    webhookUrl,
    hasSecret: Boolean(secretToken),
  };
}

export async function processTelegramUpdate(update: TelegramUpdate): Promise<void> {
  setLastTelegramUpdateId(update.update_id);

  const msg = update.message || update.channel_post;
  if (!msg) return;

  const rawText = (msg.text || msg.caption || '').trim();
  if (!rawText) return;

  const chatIdStr = String(msg.chat.id);
  const configuredChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (rawText === '/id' || rawText === '/start') {
    await sendTelegramHtmlMessage(
      [
        `<b>Assistente Editorial — Lucas Cavalcante Advocacia</b>`,
        ``,
        `<b>ID deste chat:</b> <code>${escapeHtml(chatIdStr)}</code>`,
        configuredChatId
          ? `Chat autorizado: <code>${escapeHtml(configuredChatId)}</code>`
          : `Configure a variável <code>TELEGRAM_CHAT_ID=${escapeHtml(
              chatIdStr
            )}</code> nas Secrets para ativar a publicação automática.`,
        ``,
        `Envie qualquer <b>link de notícia</b> ou <b>texto/pauta jurídica</b> neste chat para gerar e publicar automaticamente um artigo no blog do escritório.`,
      ].join('\n'),
      chatIdStr
    );
    return;
  }

  if (!configuredChatId || chatIdStr !== configuredChatId) {
    // Ignore messages from unauthorized chats
    return;
  }

  if (rawText === '/ajuda' || rawText === '/help') {
    await sendTelegramHtmlMessage(
      [
        `<b>Comandos Editoriais</b>`,
        `• Envie um <b>link (https://...)</b> com ou sem comentário para transformar em artigo SEO.`,
        `• Envie um <b>texto ou tese jurídica</b> (ou <code>/novo texto...</code>) para redigir e publicar um artigo completo.`,
        `• Envie <code>/id</code> para conferir o identificador do chat.`,
      ].join('\n'),
      chatIdStr
    );
    return;
  }

  const cleanedInput = rawText.replace(/^\/(novo|postar|artigo)\s+/i, '').trim();
  if (cleanedInput.length < 12) {
    await sendTelegramHtmlMessage(
      'Envie um link completo (https://...) ou um texto/pauta com mais detalhes para redigir o artigo.',
      chatIdStr
    );
    return;
  }

  await sendTelegramHtmlMessage(
    'Recebi sua solicitação. Analisando a pauta e redigindo o artigo no padrão SEO do escritório...',
    chatIdStr
  );

  try {
    const urlMatch = cleanedInput.match(/https?:\/\/[^\s<>()]+/i);
    let sourceText = cleanedInput;
    let titleHint = '';
    let sourceUrl = '';

    if (urlMatch) {
      sourceUrl = urlMatch[0];
      const fetched = await safeFetchPublicUrlText(sourceUrl);
      titleHint = fetched.title;
      const userNotes = cleanedInput.replace(sourceUrl, '').trim();
      sourceText = [
        userNotes ? `OBSERVAÇÃO DO ADVOGADO:\n${userNotes}\n` : '',
        `CONTEÚDO DA PÁGINA (${fetched.url}):\n${fetched.text}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    const articleData = await generateEditorialArticle({
      sourceLabel: sourceUrl ? 'Pauta enviada por link no Telegram' : 'Pauta enviada por texto no Telegram',
      titleHint: titleHint || undefined,
      sourceText,
      sourceUrl: sourceUrl || undefined,
    });

    const published = await publishArticleToBlog(articleData);
    recordPublishedArticle({
      slug: published.slug,
      title: published.title,
      category: published.category,
      url: published.liveUrl,
      sourceType: 'telegram',
      sourceLabel: sourceUrl || 'Mensagem no Telegram',
      createdAt: new Date().toISOString(),
      telegramSent: true,
    });

    await notifyTelegramNewPost({
      sourceLabel: sourceUrl ? 'Link enviado no Telegram' : 'Texto enviado no Telegram',
      title: published.title,
      category: published.category,
      summary: articleData.telegramSummary,
      liveUrl: published.liveUrl,
      canonicalUrl: published.canonicalUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido ao gerar artigo.';
    await sendTelegramHtmlMessage(
      `Não foi possível concluir a publicação automática: ${escapeHtml(message)}`,
      chatIdStr
    );
  }
}

export async function pollTelegramOnce(): Promise<number> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) return 0;

  const offset = getLastTelegramUpdateId() + 1;
  const updates = await callTelegramApi<TelegramUpdate[]>('getUpdates', {
    offset,
    limit: 10,
    timeout: 0,
  });

  for (const update of updates) {
    await processTelegramUpdate(update);
  }
  return updates.length;
}

export async function startTelegramPolling(): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || pollingActive) return;

  try {
    const webhookInfo = await callTelegramApi<{ url?: string }>('getWebhookInfo');
    if (webhookInfo && webhookInfo.url) {
      // External webhook is configured; avoid conflicting getUpdates calls
      return;
    }
  } catch {
    return;
  }

  pollingActive = true;

  const loop = async () => {
    while (pollingActive) {
      try {
        const currentToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
        if (!currentToken) {
          pollingActive = false;
          break;
        }
        const offset = getLastTelegramUpdateId() + 1;
        const updates = await callTelegramApi<TelegramUpdate[]>('getUpdates', {
          offset,
          limit: 10,
          timeout: 20,
        });
        for (const update of updates) {
          await processTelegramUpdate(update);
        }
      } catch {
        await new Promise((r) => setTimeout(r, 8000));
      }
    }
  };

  void loop();
}
