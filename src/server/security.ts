import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import path from 'path';

export const AUTHORIZED_ADMIN_EMAIL =
  (process.env.ADMIN_EMAIL || 'adv.lucascavalcante@gmail.com').trim().toLowerCase();

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSlug(rawSlug: string): string {
  const normalized = String(rawSlug || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 88)
    .replace(/-+$/g, '');

  if (!normalized || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
    throw new Error('Slug inválido para publicação no blog.');
  }
  return normalized;
}

export function resolveSafePathWithin(baseDir: string, relativePath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Caminho fora do diretório permitido.');
  }
  return resolvedTarget;
}

export function timingSafeSecretMatch(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isPrivateOrDisallowedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    return isPrivateOrDisallowedIp(lower.replace('::ffff:', ''));
  }
  return false;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL inválida informada.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Apenas links HTTP ou HTTPS são aceitos.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Host não permitido.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrDisallowedIp(host)) {
      throw new Error('Endereço de rede interno não permitido.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateOrDisallowedIp(r.address))) {
    throw new Error('Destino de rede não permitido.');
  }

  return parsed;
}

export function stripHtmlToReadableText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/?(p|div|li|br|tr|h1|h2|h3|h4|blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function safeFetchPublicUrlText(rawUrl: string): Promise<{
  url: string;
  title: string;
  text: string;
}> {
  let currentUrl = await assertSafePublicUrl(rawUrl);
  let res: Response | null = null;

  for (let redirects = 0; redirects < 4; redirects += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'LucasCavalcanteEditorialBot/1.0 (+https://lucascavalcante.adv.br)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) break;
      const nextParsed = new URL(location, currentUrl);
      currentUrl = await assertSafePublicUrl(nextParsed.toString());
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    throw new Error(`Não foi possível ler o link informado (status ${res?.status ?? 'erro'}).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/') && !contentType.includes('html') && !contentType.includes('xml')) {
    throw new Error('O link informado não aponta para uma página de texto ou artigo HTML.');
  }

  const rawBody = (await res.text()).slice(0, 450_000);
  const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlToReadableText(titleMatch[1]).slice(0, 180) : currentUrl.hostname;
  const text = stripHtmlToReadableText(rawBody).slice(0, 18_000);

  return {
    url: currentUrl.toString(),
    title,
    text,
  };
}

export async function verifyGoogleBearerUser(authHeader: string | undefined): Promise<{
  accessToken: string;
  email: string;
}> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Token de autenticação Google ausente.');
  }
  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    throw new Error('Token de acesso inválido.');
  }

  // Verify token validity and scope via Google OAuth2 userinfo & tokeninfo
  const [tokenInfoRes, userInfoRes] = await Promise.all([
    fetch(`https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`),
    fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (!tokenInfoRes.ok) {
    throw new Error('Sessão Google expirada ou inválida. Faça login novamente.');
  }

  const tokenInfo = (await tokenInfoRes.json()) as {
    email?: string;
    email_verified?: string | boolean;
    scope?: string;
    expires_in?: string | number;
  };

  let email = (tokenInfo.email || '').toLowerCase().trim();
  let emailVerified = tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';

  if (userInfoRes.ok) {
    const userInfo = (await userInfoRes.json()) as {
      email?: string;
      email_verified?: boolean;
    };
    if (userInfo.email) {
      email = userInfo.email.toLowerCase().trim();
      emailVerified = Boolean(userInfo.email_verified);
    }
  }

  if (!email || !emailVerified || email !== AUTHORIZED_ADMIN_EMAIL) {
    throw new Error('Acesso restrito ao e-mail administrativo do escritório.');
  }

  const grantedScopes = (tokenInfo.scope || '').split(/\s+/);
  if (!grantedScopes.includes('https://www.googleapis.com/auth/gmail.readonly')) {
    throw new Error('Permissão de leitura do Gmail não concedida nesta sessão.');
  }

  return { accessToken, email };
}
