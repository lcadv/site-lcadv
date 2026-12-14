import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FIREBASE_PROJECT_ID,
  formatFirebaseAuthError,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './firebaseAuth';

interface MatchedTopic {
  title: string;
  practiceArea: string;
  rationale: string;
  angleSummary: string;
  sourceExcerpt: string;
}

interface ScannedEmail {
  messageId: string;
  sender: string;
  sourceLabel: 'Lawletter' | 'The News';
  subject: string;
  date: string;
  alreadyProcessed: boolean;
  isRelevant: boolean;
  newsletterSummary: string;
  matchedTopics: MatchedTopic[];
  publishedPosts?: Array<{
    slug: string;
    title: string;
    category: string;
    liveUrl: string;
    telegramSent: boolean;
  }>;
}

interface HistoryEntry {
  slug: string;
  title: string;
  category: string;
  url: string;
  sourceType: 'gmail' | 'telegram' | 'manual';
  sourceLabel: string;
  createdAt: string;
  telegramSent: boolean;
}

interface EditorialStatusResponse {
  adminEmail: string;
  runtime?: 'vercel' | 'node';
  githubConfigured?: boolean;
  telegram: {
    botConfigured: boolean;
    chatIdConfigured: boolean;
    pollingActive: boolean;
  };
  state: {
    lastEmailScanAt: string | null;
    processedCount: number;
    history: HistoryEntry[];
  };
}

const PRACTICE_AREAS = [
  'Automático (IA decide)',
  'Direito Bancário',
  'Direito Tributário',
  'Direito Aéreo',
  'Direito Imobiliário',
  'Direito Sucessório',
  'Direito do Consumidor',
];

export default function App() {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [status, setStatus] = useState<EditorialStatusResponse | null>(null);
  const [emails, setEmails] = useState<ScannedEmail[]>([]);
  const [loadingScan, setLoadingScan] = useState(false);
  const [publishingKey, setPublishingKey] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [manualArea, setManualArea] = useState('Automático (IA decide)');
  const [includeProcessed, setIncludeProcessed] = useState(false);
  const [autoDailyEnabled, setAutoDailyEnabled] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [unauthorizedDomainHost, setUnauthorizedDomainHost] = useState<string | null>(null);
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null);

  const authFetch = async <T = Record<string, unknown>>(
    url: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      throw new Error('Sessão expirada. Entre novamente com sua conta Google.');
    }
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(url, { ...options, headers });
    const rawBody = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch {
      throw new Error(
        'O servidor de automação não respondeu neste domínio. Acesse /automacao pelo endereço do aplicativo publicado (Node.js).'
      );
    }
    if (!res.ok) {
      if (res.status === 401) {
        setNeedsAuth(true);
      }
      throw new Error(
        typeof data.error === 'string' ? data.error : 'Erro ao comunicar com o servidor.'
      );
    }
    return data as unknown as T;
  };

  const loadStatus = async () => {
    try {
      const data = await authFetch<EditorialStatusResponse>('/api/editorial/status');
      setStatus(data);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao carregar painel.',
      });
    }
  };

  useEffect(() => {
    fetch('/api/editorial/runtime-check')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { apiOnline?: boolean } | null) => {
        setApiAvailable(Boolean(data?.apiOnline));
      })
      .catch(() => {
        setApiAvailable(false);
      });
  }, []);

  useEffect(() => {
    const unsub = initAuth(
      (loggedUser) => {
        setUser(loggedUser);
        setNeedsAuth(false);
        setUnauthorizedDomainHost(null);
        void loadStatus();
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!autoDailyEnabled || needsAuth) return;
    const timer = window.setInterval(() => {
      void handleScanGmail(true);
    }, 6 * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [autoDailyEnabled, needsAuth]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setNotice(null);
    setUnauthorizedDomainHost(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setNeedsAuth(false);
        await loadStatus();
      }
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      if (formatted.isUnauthorizedDomain && typeof window !== 'undefined') {
        setUnauthorizedDomainHost(window.location.hostname);
      }
      setNotice({
        type: 'err',
        text: formatted.message,
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setStatus(null);
    setEmails([]);
    setNeedsAuth(true);
  };

  const handleScanGmail = async (autoPublish = false) => {
    setLoadingScan(true);
    setNotice(null);
    try {
      const data = (await authFetch('/api/editorial/scan-gmail', {
        method: 'POST',
        body: JSON.stringify({
          daysBack: 3,
          includeProcessed,
          autoPublish,
        }),
      })) as { emails: ScannedEmail[]; publishedCount?: number };

      setEmails(data.emails || []);
      await loadStatus();

      if (autoPublish) {
        setNotice({
          type: 'ok',
          text: `${data.emails.length} e-mail(s) verificados e ${
            data.publishedCount || 0
          } artigo(s) publicados e enviados ao Telegram.`,
        });
      } else {
        setNotice({
          type: 'ok',
          text: `Leitura concluída: ${data.emails.length} e-mail(s) de Lawletter / The News analisados.`,
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao ler o Gmail.',
      });
    } finally {
      setLoadingScan(false);
    }
  };

  const handlePublishTopic = async (email: ScannedEmail, topic: MatchedTopic, index: number) => {
    const key = `${email.messageId}-${index}`;
    setPublishingKey(key);
    setNotice(null);
    try {
      const data = (await authFetch('/api/editorial/publish-topic', {
        method: 'POST',
        body: JSON.stringify({
          sourceLabel: `${email.sourceLabel} (${email.subject})`,
          titleHint: topic.title,
          preferredArea: topic.practiceArea,
          sourceText: `TEMA IDENTIFICADO: ${topic.title}\nPOR QUE IMPORTA: ${topic.rationale}\nENFOQUE: ${topic.angleSummary}\nFATOS DA NEWSLETTER:\n${topic.sourceExcerpt}`,
          sourceType: 'gmail',
        }),
      })) as { title: string; liveUrl: string; telegramSent: boolean };

      await loadStatus();
      setNotice({
        type: 'ok',
        text: `Artigo "${data.title}" publicado com sucesso${
          data.telegramSent ? ' e enviado ao Telegram' : ''
        }.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao publicar artigo.',
      });
    } finally {
      setPublishingKey(null);
    }
  };

  const handleManualPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    setPublishingKey('manual');
    setNotice(null);
    try {
      const urlMatch = manualInput.trim().match(/https?:\/\/[^\s<>()]+/i);
      const data = (await authFetch('/api/editorial/publish-topic', {
        method: 'POST',
        body: JSON.stringify({
          sourceLabel: urlMatch ? 'Link enviado no Painel' : 'Pauta em texto no Painel',
          sourceUrl: urlMatch ? urlMatch[0] : undefined,
          sourceText: manualInput.trim(),
          preferredArea: manualArea === 'Automático (IA decide)' ? undefined : manualArea,
          sourceType: 'manual',
        }),
      })) as { title: string; liveUrl: string; telegramSent: boolean };

      setManualInput('');
      await loadStatus();
      setNotice({
        type: 'ok',
        text: `Artigo "${data.title}" publicado${
          data.telegramSent ? ' e enviado ao Telegram' : ''
        }.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao publicar pauta.',
      });
    } finally {
      setPublishingKey(null);
    }
  };

  const handleTelegramSync = async () => {
    setPublishingKey('tg-sync');
    setNotice(null);
    try {
      const data = (await authFetch('/api/editorial/telegram-sync', {
        method: 'POST',
      })) as { processedUpdates: number };
      await loadStatus();
      setNotice({
        type: 'ok',
        text: `Telegram verificado: ${data.processedUpdates} mensagem(ns) processada(s).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao sincronizar Telegram.',
      });
    } finally {
      setPublishingKey(null);
    }
  };

  const handleTestTelegram = async () => {
    setPublishingKey('tg-test');
    setNotice(null);
    try {
      await authFetch('/api/editorial/test-telegram', { method: 'POST' });
      setNotice({
        type: 'ok',
        text: 'Mensagem de teste enviada para o seu chat no Telegram com sucesso.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao testar o Telegram.',
      });
    } finally {
      setPublishingKey(null);
    }
  };

  const handleRegisterWebhook = async () => {
    setPublishingKey('tg-webhook');
    setNotice(null);
    try {
      const origin = window.location.origin;
      const data = (await authFetch('/api/editorial/register-telegram-webhook', {
        method: 'POST',
        body: JSON.stringify({
          webhookUrl: `${origin}/api/telegram/webhook`,
        }),
      })) as { webhookUrl: string; hasSecret: boolean };
      await loadStatus();
      setNotice({
        type: 'ok',
        text: `Webhook 24h ativado no Telegram em ${data.webhookUrl}. Agora qualquer link ou texto enviado no chat gera artigo mesmo com o site fechado.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao registrar webhook no Telegram.',
      });
    } finally {
      setPublishingKey(null);
    }
  };

  const appsScriptCode = `function enviarNewslettersDiarias() {
  var ENDPOINT = '${typeof window !== 'undefined' ? window.location.origin : 'https://SEU-DOMINIO-OU-SHARED-APP'}/api/automacao/ingest-email';
  var SECRET = 'COLE_AQUI_O_VALOR_DE_AUTOMATION_WEBHOOK_SECRET';

  var threads = GmailApp.search('(from:lawletter OR from:"the news" OR subject:lawletter OR subject:"the news") newer_than:2d', 0, 10);
  for (var i = 0; i < threads.length; i++) {
    var messages = threads[i].getMessages();
    for (var j = 0; j < messages.length; j++) {
      var msg = messages[j];
      var payload = {
        messageId: msg.getId(),
        sender: msg.getFrom(),
        subject: msg.getSubject(),
        date: msg.getDate().toISOString(),
        bodyText: (msg.getPlainBody() || msg.getBody() || '').slice(0, 18000)
      };
      UrlFetchApp.fetch(ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'X-Automation-Secret': SECRET },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
    }
  }
}`;

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      setNotice({
        type: 'ok',
        text: 'Script diário copiado! Cole no Google Apps Script (script.google.com), substitua o AUTOMATION_WEBHOOK_SECRET e crie um acionador diário.',
      });
    } catch {
      setNotice({
        type: 'err',
        text: 'Não foi possível copiar automaticamente. Selecione e copie o código manualmente abaixo.',
      });
    }
  };

  if (needsAuth) {
    return (
      <section className="section">
        <div className="container">
          <div className="sidebar-box" style={{ maxWidth: '580px', marginInline: 'auto' }}>
            <span className="section-kicker">Painel Restrito · Redação e Automação</span>
            <h1 className="mt-1">Automação Editorial (Gmail & Telegram)</h1>
            <p className="mt-1">
              Entre com a conta Google administrativa do escritório (
              <strong>adv.lucascavalcante@gmail.com</strong>) para ler os informativos diários de{' '}
              <strong>Lawletter</strong> e <strong>The News</strong>, gerar novos artigos no padrão
              do blog e enviar os links automaticamente para o Telegram.
            </p>
            {apiAvailable === false && (
              <div className="article-callout mt-1" style={{ borderLeftColor: '#000000' }}>
                <p>
                  <strong>Hospedagem estática detectada neste endereço:</strong> o painel de
                  automação, o recebimento do Telegram e o endpoint do Gmail funcionam apenas no
                  servidor Node.js do aplicativo (URL pública do app), não na hospedagem estática.
                </p>
              </div>
            )}
            {notice && (
              <div
                className="article-callout mt-1"
                style={{
                  borderLeftColor: notice.type === 'err' ? '#000000' : '#FFD800',
                }}
              >
                <p>{notice.text}</p>
                {unauthorizedDomainHost && (
                  <div className="mt-1">
                    <p>
                      <strong>Como autorizar seu domínio na Vercel + Firebase:</strong>
                    </p>
                    <ul>
                      <li>
                        1. Abra{' '}
                        <a
                          href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <strong>Firebase Authentication → Domínios Autorizados</strong>
                        </a>{' '}
                        e adicione <code>{unauthorizedDomainHost}</code> (e também{' '}
                        <code>lucascavalcante.adv.br</code> /{' '}
                        <code>www.lucascavalcante.adv.br</code>).
                      </li>
                      <li>
                        2. No{' '}
                        <a
                          href={`https://console.cloud.google.com/apis/credentials?project=${FIREBASE_PROJECT_ID}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <strong>Google Cloud → Credenciais OAuth</strong>
                        </a>
                        , confirme que <code>https://{unauthorizedDomainHost}</code> está em{' '}
                        <strong>Origens JavaScript autorizadas</strong>.
                      </li>
                    </ul>
                  </div>
                )}
              </div>
            )}
            <div className="mt-2">
              <button
                type="button"
                className="gsi-material-button"
                onClick={handleLogin}
                disabled={isLoggingIn}
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isLoggingIn ? 'Conectando...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="container">
        <div className="section-header section-header--split">
          <div>
            <span className="section-kicker">
              Conectado como {user?.email || 'adv.lucascavalcante@gmail.com'}
            </span>
            <h1>Central Editorial Automatizada</h1>
          </div>
          <div className="hero__actions">
            <button type="button" className="btn btn--secondary" onClick={handleLogout}>
              Sair da Sessão
            </button>
          </div>
        </div>

        {notice && (
          <div
            className="article-callout mb-2"
            style={{
              borderLeftColor: notice.type === 'err' ? '#000000' : '#FFD800',
            }}
          >
            <p>{notice.text}</p>
          </div>
        )}

        <div className="areas-grid mb-2">
          <div className="area-card">
            <div className="area-card__top">
              <span className="area-card__index">01 · GMAIL</span>
            </div>
            <h3>Lawletter & The News</h3>
            <p className="area-card__desc">
              Lê os informativos recentes, cruza com as 6 áreas de atuação do escritório e gera
              artigos SEO automaticamente.
            </p>
            <label className="doc-checklist__label">
              <input
                type="checkbox"
                className="doc-checklist__checkbox"
                checked={includeProcessed}
                onChange={(e) => setIncludeProcessed(e.target.checked)}
              />
              <span>Incluir e-mails já analisados</span>
            </label>
            <label className="doc-checklist__label">
              <input
                type="checkbox"
                className="doc-checklist__checkbox"
                checked={autoDailyEnabled}
                onChange={(e) => setAutoDailyEnabled(e.target.checked)}
              />
              <span>Reverificar automaticamente enquanto esta aba estiver aberta</span>
            </label>
            <div className="contact-actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={loadingScan}
                onClick={() => void handleScanGmail(true)}
              >
                {loadingScan
                  ? 'Analisando e Publicando...'
                  : 'Ler E-mails, Publicar e Enviar ao Telegram'}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={loadingScan}
                onClick={() => void handleScanGmail(false)}
              >
                Somente Analisar Temas (Revisão Prévia)
              </button>
            </div>
          </div>

          <div className="area-card">
            <div className="area-card__top">
              <span className="area-card__index">02 · TELEGRAM BOT</span>
            </div>
            <h3>Envio e Recebimento no Chat</h3>
            <p className="area-card__desc">
              {status?.telegram.botConfigured && status?.telegram.chatIdConfigured
                ? 'Bot e Chat ID configurados no servidor. Envie qualquer link ou texto diretamente no Telegram para publicar um novo artigo.'
                : 'Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas Secrets do servidor. Envie /id ao seu bot no Telegram para descobrir seu Chat ID.'}
            </p>
            <div className="office-list">
              <div className="office-list__item">
                <span className="office-list__label">Token do Bot</span>
                <span className="office-list__value">
                  {status?.telegram.botConfigured ? 'Configurado' : 'Pendente nas Secrets'}
                </span>
              </div>
              <div className="office-list__item">
                <span className="office-list__label">Chat ID Autorizado</span>
                <span className="office-list__value">
                  {status?.telegram.chatIdConfigured ? 'Configurado' : 'Pendente nas Secrets'}
                </span>
              </div>
              <div className="office-list__item">
                <span className="office-list__label">Commit GitHub (Vercel)</span>
                <span className="office-list__value">
                  {status?.githubConfigured ? 'Ativo' : 'Pendente (GITHUB_TOKEN / GITHUB_REPO)'}
                </span>
              </div>
              <div className="office-list__item">
                <span className="office-list__label">Última Varredura</span>
                <span className="office-list__value">
                  {status?.state.lastEmailScanAt
                    ? new Date(status.state.lastEmailScanAt).toLocaleString('pt-BR')
                    : 'Ainda não executada'}
                </span>
              </div>
            </div>
            <div className="contact-actions mt-1">
              <button
                type="button"
                className="btn btn--primary"
                disabled={publishingKey === 'tg-test'}
                onClick={() => void handleTestTelegram()}
              >
                {publishingKey === 'tg-test' ? 'Enviando Teste...' : 'Testar Envio no Telegram'}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={publishingKey === 'tg-webhook'}
                onClick={() => void handleRegisterWebhook()}
              >
                {publishingKey === 'tg-webhook'
                  ? 'Ativando Webhook...'
                  : 'Ativar Webhook 24h neste Endereço'}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={publishingKey === 'tg-sync'}
                onClick={() => void handleTelegramSync()}
              >
                {publishingKey === 'tg-sync'
                  ? 'Verificando Telegram...'
                  : 'Verificar Mensagens no Telegram Agora'}
              </button>
            </div>
          </div>

          <div className="area-card">
            <div className="area-card__top">
              <span className="area-card__index">03 · PAUTA RÁPIDA</span>
            </div>
            <h3>Criar Artigo por Link ou Texto</h3>
            <form onSubmit={handleManualPublish} className="contact-actions">
              <div className="form-field">
                <label className="form-label" htmlFor="manual-area">
                  Área de Atuação
                </label>
                <select
                  id="manual-area"
                  className="form-select"
                  value={manualArea}
                  onChange={(e) => setManualArea(e.target.value)}
                >
                  {PRACTICE_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="manual-input">
                  Link de Notícia ou Texto-Base
                </label>
                <textarea
                  id="manual-input"
                  className="form-textarea"
                  placeholder="Cole uma URL (https://...) ou escreva o resumo da decisão/tema jurídico..."
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  required
                />
              </div>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={publishingKey === 'manual'}
              >
                {publishingKey === 'manual'
                  ? 'Redigindo e Publicando...'
                  : 'Gerar Artigo e Enviar no Telegram'}
              </button>
            </form>
          </div>
        </div>

        <div className="sidebar-box mb-2">
          <h3>Rotina Diária 100% Automática (Sem Acessar o Site)</h3>
          <p className="mt-1">
            Para ler <strong>Lawletter</strong> e <strong>The News</strong> todos os dias mesmo com
            o navegador fechado, abra{' '}
            <a href="https://script.google.com" target="_blank" rel="noopener noreferrer">
              <strong>script.google.com</strong>
            </a>{' '}
            com sua conta <strong>adv.lucascavalcante@gmail.com</strong>, cole o script abaixo e
            configure um <strong>Acionador Diário</strong> (por exemplo, entre 8h e 9h da manhã).
            Para ativar o Telegram 24h também sem abrir o site, clique em{' '}
            <strong>Ativar Webhook 24h neste Endereço</strong> usando a URL pública do aplicativo.
          </p>
          <pre
            style={{
              marginTop: '1rem',
              padding: '1rem',
              border: '1px solid #000000',
              backgroundColor: '#FFFFFF',
              overflowX: 'auto',
              fontSize: '0.78rem',
              lineHeight: 1.5,
            }}
          >
            <code>{appsScriptCode}</code>
          </pre>
          <div className="mt-1">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void handleCopyAppsScript()}
            >
              Copiar Script Diário do Gmail
            </button>
          </div>
        </div>

        {emails.length > 0 && (
          <div className="mt-2">
            <h2>E-mails Analisados ({emails.length})</h2>
            <div className="blog-archive mt-1">
              {emails.map((email) => (
                <article key={email.messageId} className="archive-item">
                  <div className="archive-item__meta">
                    <span className="archive-item__cat">{email.sourceLabel}</span>
                    <span>{email.date}</span>
                    <span>{email.isRelevant ? 'Tema Relevante' : 'Sem tema do escritório'}</span>
                  </div>
                  <div>
                    <h3>{email.subject}</h3>
                    <p className="mt-1">{email.newsletterSummary}</p>

                    {email.matchedTopics.map((topic, idx) => {
                      const key = `${email.messageId}-${idx}`;
                      return (
                        <div key={key} className="article-callout mt-1">
                          <h4 className="article-callout__title">
                            {topic.practiceArea} · {topic.title}
                          </h4>
                          <p>{topic.rationale}</p>
                          <p className="mt-1">
                            <strong>Enfoque:</strong> {topic.angleSummary}
                          </p>
                          <button
                            type="button"
                            className="btn btn--primary mt-1"
                            disabled={publishingKey === key}
                            onClick={() => void handlePublishTopic(email, topic, idx)}
                          >
                            {publishingKey === key
                              ? 'Publicando...'
                              : 'Publicar Este Artigo + Enviar ao Telegram'}
                          </button>
                        </div>
                      );
                    })}

                    {email.publishedPosts && email.publishedPosts.length > 0 && (
                      <div className="mt-1">
                        <strong>Artigos publicados automaticamente:</strong>
                        <ul>
                          {email.publishedPosts.map((p) => (
                            <li key={p.slug}>
                              <a href={`/blog/${p.slug}`} target="_blank" rel="noopener noreferrer">
                                {p.title}
                              </a>{' '}
                              ({p.category}) {p.telegramSent ? '· Enviado ao Telegram' : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {status?.state.history && status.state.history.length > 0 && (
          <div className="mt-2">
            <h2>Histórico de Publicações Automáticas</h2>
            <div className="article-table-wrap mt-1">
              <table className="article-table">
                <thead>
                  <tr>
                    <th>Artigo</th>
                    <th>Área / Origem</th>
                    <th>Telegram e Data</th>
                  </tr>
                </thead>
                <tbody>
                  {status.state.history.map((item) => (
                    <tr key={item.slug}>
                      <td data-label="Artigo">
                        <a
                          href={`/blog/${item.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <strong>{item.title}</strong>
                        </a>
                      </td>
                      <td data-label="Área / Origem">
                        {item.category} · {item.sourceType.toUpperCase()} ({item.sourceLabel})
                      </td>
                      <td data-label="Telegram e Data">
                        {item.telegramSent ? 'Enviado' : 'Somente Blog'} ·{' '}
                        {new Date(item.createdAt).toLocaleString('pt-BR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
