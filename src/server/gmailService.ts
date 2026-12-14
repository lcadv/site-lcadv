import { stripHtmlToReadableText } from './security.js';

export interface NewsletterEmail {
  messageId: string;
  sender: string;
  sourceLabel: 'Lawletter' | 'The News';
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
}

interface GmailMessageHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessagePayload {
  id: string;
  snippet?: string;
  payload?: {
    headers?: GmailMessageHeader[];
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

function decodeBase64Url(data: string | undefined): string {
  if (!data) return '';
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base64, 'base64').toString('utf8');
}

function extractBodyFromParts(part: GmailMessagePart | undefined): { plain: string; html: string } {
  if (!part) return { plain: '', html: '' };
  let plain = '';
  let html = '';

  if (part.mimeType === 'text/plain' && part.body?.data) {
    plain += '\n' + decodeBase64Url(part.body.data);
  } else if (part.mimeType === 'text/html' && part.body?.data) {
    html += '\n' + decodeBase64Url(part.body.data);
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const sub = extractBodyFromParts(child);
      if (sub.plain) plain += '\n' + sub.plain;
      if (sub.html) html += '\n' + sub.html;
    }
  }

  return { plain: plain.trim(), html: html.trim() };
}

function classifyNewsletterSender(sender: string, subject: string): 'Lawletter' | 'The News' | null {
  const combined = `${sender} ${subject}`.toLowerCase();
  if (combined.includes('lawletter')) return 'Lawletter';
  if (combined.includes('the news') || combined.includes('thenews')) return 'The News';
  return null;
}

export async function fetchDailyNewsletterEmails(
  accessToken: string,
  daysBack = 3
): Promise<NewsletterEmail[]> {
  const query = `(from:lawletter OR from:"the news" OR from:thenews OR subject:lawletter OR subject:"the news") newer_than:${daysBack}d`;
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(
    query
  )}&maxResults=10`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Erro ao consultar Gmail (${listRes.status}): ${errText.slice(0, 160)}`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const messageRefs = listData.messages || [];
  if (!messageRefs.length) return [];

  const results: NewsletterEmail[] = [];

  for (const ref of messageRefs) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
        ref.id
      )}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!msgRes.ok) continue;

    const msg = (await msgRes.json()) as GmailMessagePayload;
    const headers = msg.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => (h.name || '').toLowerCase() === name.toLowerCase())?.value || '';

    const sender = getHeader('From');
    const subject = getHeader('Subject') || '(Sem assunto)';
    const date = getHeader('Date');
    const sourceLabel = classifyNewsletterSender(sender, subject);
    if (!sourceLabel) continue;

    const extracted = extractBodyFromParts(msg.payload);
    const bodyText =
      extracted.plain.length > 180
        ? extracted.plain
        : stripHtmlToReadableText(extracted.html || msg.snippet || '');

    results.push({
      messageId: msg.id,
      sender,
      sourceLabel,
      subject,
      date,
      snippet: msg.snippet || bodyText.slice(0, 180),
      bodyText: bodyText.slice(0, 18_000),
    });
  }

  return results;
}
