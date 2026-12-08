import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FileText,
  FolderOpen,
  Table2,
  Mail,
  Calendar,
  CheckSquare,
  Sparkles,
  LogOut,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import {
  initWorkspaceAuth,
  googleSignIn,
  logoutWorkspace,
} from './lib/workspaceAuth';
import { ConfirmModal } from './components/ConfirmModal';

type TabKey = 'drive' | 'docs' | 'sheets' | 'gmail' | 'calendar' | 'tasks' | 'gemini';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

interface GmailSummary {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

interface CalendarEvent {
  id: string;
  summary: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  location?: string;
}

interface TaskList {
  id: string;
  title: string;
}

interface TaskItem {
  id: string;
  title: string;
  status: 'needsAction' | 'completed';
  due?: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  action: () => Promise<void>;
}

const MIME_LABELS: Record<string, string> = {
  'application/vnd.google-apps.document': 'Google Docs',
  'application/vnd.google-apps.spreadsheet': 'Google Sheets',
  'application/vnd.google-apps.folder': 'Pasta',
  'application/pdf': 'PDF',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('drive');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [driveQuery, setDriveQuery] = useState<string>('');
  const [loadingDrive, setLoadingDrive] = useState<boolean>(false);

  // Docs state
  const [docIdInput, setDocIdInput] = useState<string>('');
  const [docTitle, setDocTitle] = useState<string>('');
  const [docText, setDocText] = useState<string>('');
  const [docAppendText, setDocAppendText] = useState<string>('');
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);

  // Sheets state
  const [sheetIdInput, setSheetIdInput] = useState<string>('');
  const [sheetTitle, setSheetTitle] = useState<string>('');
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [selectedSheetTab, setSelectedSheetTab] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState<boolean>(false);

  // Gmail state
  const [gmailMessages, setGmailMessages] = useState<GmailSummary[]>([]);
  const [loadingGmail, setLoadingGmail] = useState<boolean>(false);
  const [emailTo, setEmailTo] = useState<string>('');
  const [emailSubject, setEmailSubject] = useState<string>('');
  const [emailBody, setEmailBody] = useState<string>('');

  // Calendar state
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [loadingCalendar, setLoadingCalendar] = useState<boolean>(false);
  const [eventTitle, setEventTitle] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>('2026-12-10');
  const [eventTime, setEventTime] = useState<string>('14:00');
  const [eventLocation, setEventLocation] = useState<string>('Av. Gov. Flávio Ribeiro Coutinho, 500, Sala 438 — João Pessoa/PB');

  // Tasks state
  const [taskLists, setTaskLists] = useState<TaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState<string>('');
  const [loadingTasks, setLoadingTasks] = useState<boolean>(false);

  // Gemini AI Workbench state (works both with Workspace data or standalone legal text)
  const [geminiPromptInput, setGeminiPromptInput] = useState<string>('');
  const [geminiMode, setGeminiMode] = useState<'artigo_seo' | 'roteiro_video' | 'resumo' | 'resposta_email'>('artigo_seo');
  const [geminiOutput, setGeminiOutput] = useState<string>('');
  const [loadingGemini, setLoadingGemini] = useState<boolean>(false);

  // Mandatory confirmation dialog for any Workspace mutation
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = initWorkspaceAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      await loadDriveFiles(result.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Falha ao autenticar com o Google Workspace.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutWorkspace();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setDriveFiles([]);
    setGmailMessages([]);
    setCalendarEvents([]);
    setTasks([]);
  };

  const clearBanners = () => {
    setStatusMessage(null);
    setErrorMessage(null);
  };

  // --- Google Drive ---
  const loadDriveFiles = async (activeToken = token, query = driveQuery) => {
    if (!activeToken) {
      setNeedsAuth(true);
      return;
    }
    setLoadingDrive(true);
    clearBanners();
    try {
      const qParts = ['trashed = false'];
      if (query.trim()) {
        const escaped = query.trim().replace(/'/g, "\\'");
        qParts.push(`name contains '${escaped}'`);
      }
      const params = new URLSearchParams({
        pageSize: '20',
        fields: 'files(id,name,mimeType,modifiedTime)',
        q: qParts.join(' and '),
        orderBy: 'modifiedTime desc',
      });
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (!res.ok) {
        if (res.status === 401) setNeedsAuth(true);
        throw new Error(`Erro ao listar arquivos do Google Drive (${res.status}).`);
      }
      const data = await res.json();
      setDriveFiles(data.files || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao consultar o Google Drive.');
    } finally {
      setLoadingDrive(false);
    }
  };

  // --- Google Docs ---
  const loadGoogleDoc = async (targetDocId = docIdInput) => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    if (!targetDocId.trim()) {
      setErrorMessage('Informe o ID de um Google Doc ou selecione um documento na aba Drive.');
      return;
    }
    setLoadingDoc(true);
    clearBanners();
    try {
      const res = await fetch(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(targetDocId.trim())}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        if (res.status === 401) setNeedsAuth(true);
        throw new Error(`Não foi possível abrir o documento (${res.status}).`);
      }
      const doc = await res.json();
      setDocTitle(doc.title || 'Documento sem título');

      const paragraphs: string[] = [];
      for (const el of doc.body?.content || []) {
        if (el.paragraph?.elements) {
          const line = el.paragraph.elements
            .map((p: { textRun?: { content?: string } }) => p.textRun?.content || '')
            .join('');
          if (line.trim()) paragraphs.push(line.trim());
        }
      }
      const fullText = paragraphs.join('\n\n');
      setDocText(fullText || '(Documento vazio)');
      setGeminiPromptInput(fullText);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao ler o Google Doc.');
    } finally {
      setLoadingDoc(false);
    }
  };

  const requestAppendToDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !docIdInput.trim() || !docAppendText.trim()) return;
    setPendingConfirm({
      title: 'Inserir Texto no Google Docs',
      description: `Deseja acrescentar o texto redigido ao final do documento "${docTitle || docIdInput}"?`,
      details: [
        `Documento: ${docTitle || docIdInput}`,
        `Trecho a inserir (${docAppendText.trim().length} caracteres): "${docAppendText.trim().slice(0, 120)}${docAppendText.trim().length > 120 ? '...' : ''}"`,
      ],
      confirmLabel: 'Inserir no Documento',
      action: async () => {
        const res = await fetch(
          `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docIdInput.trim())}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              requests: [
                {
                  insertText: {
                    endOfSegmentLocation: { segmentId: '' },
                    text: `\n\n${docAppendText.trim()}`,
                  },
                },
              ],
            }),
          }
        );
        if (!res.ok) {
          throw new Error(`Falha ao atualizar o Google Doc (${res.status}).`);
        }
        setDocAppendText('');
        setStatusMessage('Texto inserido no Google Doc com sucesso.');
        await loadGoogleDoc(docIdInput);
      },
    });
  };

  // --- Google Sheets ---
  const loadSpreadsheet = async (targetSheetId = sheetIdInput) => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    if (!targetSheetId.trim()) {
      setErrorMessage('Informe o ID de uma planilha ou selecione uma na aba Drive.');
      return;
    }
    setLoadingSheet(true);
    clearBanners();
    try {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSheetId.trim())}?fields=properties.title,sheets.properties.title`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!metaRes.ok) {
        if (metaRes.status === 401) setNeedsAuth(true);
        throw new Error(`Erro ao obter metadados da planilha (${metaRes.status}).`);
      }
      const meta = await metaRes.json();
      setSheetTitle(meta.properties?.title || 'Planilha');
      const tabs: string[] = (meta.sheets || []).map(
        (s: { properties?: { title?: string } }) => s.properties?.title || ''
      ).filter(Boolean);
      setSheetTabs(tabs);

      const firstTab = tabs[0];
      if (firstTab) {
        setSelectedSheetTab(firstTab);
        await loadSheetTabValues(targetSheetId.trim(), firstTab);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao ler o Google Sheets.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const loadSheetTabValues = async (spreadsheetId: string, tabName: string) => {
    if (!token) return;
    setLoadingSheet(true);
    try {
      const range = encodeURIComponent(`'${tabName}'!A1:H25`);
      const valRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!valRes.ok) {
        throw new Error(`Erro ao carregar dados da aba ${tabName} (${valRes.status}).`);
      }
      const valData = await valRes.json();
      setSheetRows(valData.values || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao carregar células da planilha.');
    } finally {
      setLoadingSheet(false);
    }
  };

  // --- Gmail ---
  const loadGmail = async () => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingGmail(true);
    clearBanners();
    try {
      const listRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8',
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!listRes.ok) {
        if (listRes.status === 401) setNeedsAuth(true);
        throw new Error(`Erro ao listar mensagens do Gmail (${listRes.status}).`);
      }
      const listData = await listRes.json();
      const ids: string[] = (listData.messages || []).map((m: { id: string }) => m.id);

      const summaries = await Promise.all(
        ids.map(async (id) => {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const msg = await msgRes.json();
          const headers: { name: string; value: string }[] = msg.payload?.headers || [];
          const findHeader = (name: string) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
          return {
            id,
            subject: findHeader('Subject') || '(Sem assunto)',
            from: findHeader('From') || 'Remetente desconhecido',
            date: findHeader('Date') || '',
            snippet: msg.snippet || '',
          };
        })
      );
      setGmailMessages(summaries);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao carregar mensagens do Gmail.');
    } finally {
      setLoadingGmail(false);
    }
  };

  const requestSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !emailTo.trim() || !emailSubject.trim() || !emailBody.trim()) return;
    setPendingConfirm({
      title: 'Enviar E-mail pelo Gmail',
      description: 'Confirme o envio desta correspondência eletrônica em nome da sua conta conectada.',
      details: [
        `Destinatário: ${emailTo.trim()}`,
        `Assunto: ${emailSubject.trim()}`,
        `Conteúdo: ${emailBody.trim().slice(0, 140)}${emailBody.trim().length > 140 ? '...' : ''}`,
      ],
      confirmLabel: 'Enviar E-mail',
      action: async () => {
        const rawEmail = [
          `To: ${emailTo.trim()}`,
          `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(emailSubject.trim())))}?=`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          emailBody.trim(),
        ].join('\r\n');

        const encoded = btoa(unescape(encodeURIComponent(rawEmail)))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw: encoded }),
        });
        if (!res.ok) {
          throw new Error(`Falha ao enviar e-mail (${res.status}).`);
        }
        setEmailTo('');
        setEmailSubject('');
        setEmailBody('');
        setStatusMessage('E-mail enviado com sucesso via Gmail.');
      },
    });
  };

  // --- Google Calendar ---
  const loadCalendarEvents = async () => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingCalendar(true);
    clearBanners();
    try {
      const nowIso = new Date().toISOString();
      const params = new URLSearchParams({
        timeMin: nowIso,
        maxResults: '10',
        singleEvents: 'true',
        orderBy: 'startTime',
      });
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        if (res.status === 401) setNeedsAuth(true);
        throw new Error(`Erro ao consultar a agenda (${res.status}).`);
      }
      const data = await res.json();
      setCalendarEvents(data.items || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao listar eventos do Google Calendar.');
    } finally {
      setLoadingCalendar(false);
    }
  };

  const requestCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !eventTitle.trim()) return;
    const startDateTime = `${eventDate}T${eventTime}:00-03:00`;
    const [h, m] = eventTime.split(':').map(Number);
    const endHour = String((h + 1) % 24).padStart(2, '0');
    const endDateTime = `${eventDate}T${endHour}:${String(m).padStart(2, '0')}:00-03:00`;

    setPendingConfirm({
      title: 'Agendar Compromisso no Google Calendar',
      description: 'Deseja criar este evento na agenda principal do escritório?',
      details: [
        `Título: ${eventTitle.trim()}`,
        `Data e Hora: ${eventDate} às ${eventTime} (Brasília)`,
        `Local: ${eventLocation.trim()}`,
      ],
      confirmLabel: 'Agendar Evento',
      action: async () => {
        const res = await fetch(
          'https://www.googleapis.com/calendar/v3/calendars/primary/events',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              summary: eventTitle.trim(),
              location: eventLocation.trim(),
              start: { dateTime: startDateTime },
              end: { dateTime: endDateTime },
            }),
          }
        );
        if (!res.ok) {
          throw new Error(`Falha ao criar evento no Calendar (${res.status}).`);
        }
        setEventTitle('');
        setStatusMessage('Evento agendado no Google Calendar.');
        await loadCalendarEvents();
      },
    });
  };

  // --- Google Tasks ---
  const loadTasks = async () => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingTasks(true);
    clearBanners();
    try {
      const listsRes = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listsRes.ok) {
        if (listsRes.status === 401) setNeedsAuth(true);
        throw new Error(`Erro ao obter listas de tarefas (${listsRes.status}).`);
      }
      const listsData = await listsRes.json();
      const lists: TaskList[] = listsData.items || [];
      setTaskLists(lists);
      const targetId = selectedTaskListId || lists[0]?.id;
      if (targetId) {
        setSelectedTaskListId(targetId);
        await loadTaskItems(targetId);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao carregar Google Tasks.');
    } finally {
      setLoadingTasks(false);
    }
  };

  const loadTaskItems = async (listId: string) => {
    if (!token) return;
    setLoadingTasks(true);
    try {
      const res = await fetch(
        `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks?maxResults=20`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error(`Erro ao carregar tarefas (${res.status}).`);
      const data = await res.json();
      setTasks(data.items || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao ler tarefas.');
    } finally {
      setLoadingTasks(false);
    }
  };

  const requestCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedTaskListId || !newTaskTitle.trim()) return;
    setPendingConfirm({
      title: 'Criar Tarefa no Google Tasks',
      description: 'Deseja adicionar este prazo ou atividade à sua lista selecionada?',
      details: [`Tarefa: ${newTaskTitle.trim()}`],
      confirmLabel: 'Criar Tarefa',
      action: async () => {
        const res = await fetch(
          `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(selectedTaskListId)}/tasks`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ title: newTaskTitle.trim() }),
          }
        );
        if (!res.ok) throw new Error(`Erro ao criar tarefa (${res.status}).`);
        setNewTaskTitle('');
        setStatusMessage('Tarefa adicionada ao Google Tasks.');
        await loadTaskItems(selectedTaskListId);
      },
    });
  };

  const requestToggleTask = (task: TaskItem) => {
    if (!token || !selectedTaskListId) return;
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    setPendingConfirm({
      title: nextStatus === 'completed' ? 'Concluir Tarefa' : 'Reabrir Tarefa',
      description: `Confirmar alteração de status para "${task.title}"?`,
      details: [
        `Novo status: ${nextStatus === 'completed' ? 'Concluída' : 'Pendente'}`,
      ],
      confirmLabel: 'Atualizar Tarefa',
      action: async () => {
        const res = await fetch(
          `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(selectedTaskListId)}/tasks/${encodeURIComponent(task.id)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: nextStatus }),
          }
        );
        if (!res.ok) throw new Error(`Erro ao atualizar tarefa (${res.status}).`);
        setStatusMessage('Status da tarefa atualizado.');
        await loadTaskItems(selectedTaskListId);
      },
    });
  };

  // --- Gemini AI Editorial & Legal Workbench ---
  const handleRunGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!geminiPromptInput.trim()) {
      setErrorMessage('Insira um texto, ementa ou assunto jurídico para análise.');
      return;
    }
    setLoadingGemini(true);
    clearBanners();
    try {
      const res = await fetch('/api/gemini/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: geminiMode,
          content: geminiPromptInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Erro no processamento Gemini (${res.status}).`);
      }
      setGeminiOutput(data.result || '');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao consultar o assistente Gemini.');
    } finally {
      setLoadingGemini(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setIsMutating(true);
    clearBanners();
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao executar operação.');
      setPendingConfirm(null);
    } finally {
      setIsMutating(false);
    }
  };

  const tabItems: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'drive', label: 'Google Drive', icon: <FolderOpen className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'docs', label: 'Google Docs', icon: <FileText className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'sheets', label: 'Google Sheets', icon: <Table2 className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'gmail', label: 'Gmail', icon: <Mail className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'calendar', label: 'Calendar', icon: <Calendar className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'tasks', label: 'Tasks', icon: <CheckSquare className="h-4 w-4" strokeWidth={1.35} /> },
    { key: 'gemini', label: 'Redação Gemini', icon: <Sparkles className="h-4 w-4" strokeWidth={1.35} /> },
  ];

  const handleSelectTab = (key: TabKey) => {
    setActiveTab(key);
    clearBanners();
    if (!token) return;
    if (key === 'drive' && driveFiles.length === 0) void loadDriveFiles();
    if (key === 'gmail' && gmailMessages.length === 0) void loadGmail();
    if (key === 'calendar' && calendarEvents.length === 0) void loadCalendarEvents();
    if (key === 'tasks' && taskLists.length === 0) void loadTasks();
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1A1A1A]">
      {/* Pure Black Header */}
      <header className="bg-black text-[#FFD800] border-b border-[#222222]">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4 md:px-10">
          <a
            href="/index.html"
            className="font-cinzel text-lg font-bold tracking-[0.14em] text-[#FFD800] whitespace-nowrap shrink-0"
          >
            Lucas Cavalcante
          </a>

          <nav className="hidden md:flex items-center gap-6" aria-label="Portal Navigation">
            <a
              href="/index.html"
              className="font-cinzel text-xs tracking-[0.1em] text-[#FFD800] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Site Institucional
            </a>
            <a
              href="/blog/index.html"
              className="font-cinzel text-xs tracking-[0.1em] text-[#FFD800] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Blog Jurídico
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user && !needsAuth ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 border border-[#FFD800] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                Sair ({user.email?.split('@')[0]})
              </button>
            ) : (
              <a
                href="/index.html"
                className="inline-flex items-center gap-2 border border-[#FFD800] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Voltar ao Site
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1200px] px-6 py-12 md:px-10">
        {/* Title & Connection Bar */}
        <section className="border-b border-black pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#525252]">
            Ambiente Interno · Gestão Documental &amp; Editorial
          </p>
          <div className="mt-3 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-cinzel text-3xl font-semibold text-black md:text-4xl">
                Portal do Escritório
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#525252]">
                Integração direta com Google Drive, Docs, Sheets, Gmail, Calendar e Tasks, aliada à
                redação e revisão jurídica assistida por Gemini.
              </p>
            </div>

            {needsAuth && (
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg viewBox="0 0 48 48" style={{ display: 'block' }}>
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
                      </svg>
                    </div>
                    <span>{isLoggingIn ? 'Conectando...' : 'Sign in with Google'}</span>
                  </div>
                </button>
              </div>
            )}
          </div>

          {authError && (
            <div className="mt-6 border border-black p-4 text-sm text-black">
              <strong>Erro de autenticação:</strong> {authError}
            </div>
          )}
        </section>

        {/* Functional Tabs */}
        <div className="mt-8 flex flex-wrap gap-2 border-b border-[#E5E5E5] pb-6" role="tablist">
          {tabItems.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.key)}
                className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] border transition-colors whitespace-nowrap ${
                  active
                    ? 'border-black bg-black text-[#FFD800]'
                    : 'border-[#E5E5E5] bg-white text-[#1A1A1A] hover:border-black'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Status / Error Feedback */}
        {statusMessage && (
          <div className="mt-6 border border-black bg-white p-4 text-sm text-black" role="status">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="mt-6 border border-black bg-white p-4 text-sm text-black" role="alert">
            <strong>Aviso:</strong> {errorMessage}
          </div>
        )}

        {/* Workspace Unauthenticated Prompt for Workspace Tabs */}
        {needsAuth && activeTab !== 'gemini' ? (
          <section className="mt-8 border border-[#E5E5E5] p-10 text-center">
            <h2 className="font-cinzel text-xl font-semibold text-black">
              Conexão com Google Workspace Necessária
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-[#525252]">
              Para listar documentos do Drive, consultar planilhas, ler e enviar e-mails, agendar
              audiências ou gerenciar prazos no Tasks, conecte sua conta Google acima. Você também
              pode usar a aba <strong>Redação Gemini</strong> imediatamente.
            </p>
          </section>
        ) : null}

        {/* TAB: GOOGLE DRIVE */}
        {!needsAuth && activeTab === 'drive' && (
          <section className="mt-8 space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-cinzel text-xl font-semibold text-black">
                Arquivos no Google Drive
              </h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Filtrar por nome..."
                  className="border border-black px-3 py-2 text-sm text-[#1A1A1A]"
                />
                <button
                  type="button"
                  onClick={() => loadDriveFiles()}
                  disabled={loadingDrive}
                  className="inline-flex items-center gap-2 border border-black bg-black px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {loadingDrive ? 'Buscando...' : 'Atualizar'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E5E5E5]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-black text-xs uppercase tracking-[0.08em] text-[#525252]">
                    <th className="p-4 font-semibold">Documento</th>
                    <th className="p-4 font-semibold">Tipo</th>
                    <th className="p-4 font-semibold">Modificado</th>
                    <th className="p-4 font-semibold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {driveFiles.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-[#525252]">
                        {loadingDrive ? 'Carregando arquivos...' : 'Nenhum arquivo encontrado.'}
                      </td>
                    </tr>
                  ) : (
                    driveFiles.map((file) => (
                      <tr key={file.id} className="border-b border-[#E5E5E5]">
                        <td className="p-4 font-medium text-black">{file.name}</td>
                        <td className="p-4 text-[#525252]">
                          {MIME_LABELS[file.mimeType] || file.mimeType}
                        </td>
                        <td className="p-4 tabular-nums text-[#525252]">
                          {file.modifiedTime
                            ? new Date(file.modifiedTime).toLocaleDateString('pt-BR')
                            : '—'}
                        </td>
                        <td className="p-4 text-right">
                          {file.mimeType === 'application/vnd.google-apps.document' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDocIdInput(file.id);
                                setActiveTab('docs');
                                void loadGoogleDoc(file.id);
                              }}
                              className="border border-black px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                            >
                              Abrir no Docs
                            </button>
                          )}
                          {file.mimeType === 'application/vnd.google-apps.spreadsheet' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSheetIdInput(file.id);
                                setActiveTab('sheets');
                                void loadSpreadsheet(file.id);
                              }}
                              className="border border-black px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                            >
                              Abrir no Sheets
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: GOOGLE DOCS */}
        {!needsAuth && activeTab === 'docs' && (
          <section className="mt-8 space-y-6">
            <h2 className="font-cinzel text-xl font-semibold text-black">
              Leitura e Edição em Google Docs
            </h2>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={docIdInput}
                onChange={(e) => setDocIdInput(e.target.value)}
                placeholder="Cole o ID do Google Doc (ou selecione na aba Drive)"
                className="flex-1 border border-black px-4 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => loadGoogleDoc()}
                disabled={loadingDoc}
                className="border border-black bg-black px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
              >
                {loadingDoc ? 'Carregando...' : 'Carregar Documento'}
              </button>
            </div>

            {docTitle && (
              <div className="grid gap-8 lg:grid-cols-2">
                <div className="border border-[#E5E5E5] p-6">
                  <div className="flex items-center justify-between border-b border-black pb-3">
                    <h3 className="font-cinzel text-base font-semibold text-black">{docTitle}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setGeminiPromptInput(docText);
                        setActiveTab('gemini');
                      }}
                      className="border border-black px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                    >
                      Analisar com Gemini
                    </button>
                  </div>
                  <pre className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap font-montserrat text-sm leading-relaxed text-[#1A1A1A]">
                    {docText}
                  </pre>
                </div>

                <form onSubmit={requestAppendToDoc} className="border border-black p-6 space-y-4">
                  <h3 className="font-cinzel text-base font-semibold text-black">
                    Acrescentar Parecer / Cláusula ao Documento
                  </h3>
                  <textarea
                    value={docAppendText}
                    onChange={(e) => setDocAppendText(e.target.value)}
                    rows={8}
                    required
                    placeholder="Escreva o texto jurídico a ser inserido ao final do Google Doc..."
                    className="w-full border border-black p-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="border border-black bg-black px-6 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
                  >
                    Solicitar Inserção no Documento
                  </button>
                </form>
              </div>
            )}
          </section>
        )}

        {/* TAB: GOOGLE SHEETS */}
        {!needsAuth && activeTab === 'sheets' && (
          <section className="mt-8 space-y-6">
            <h2 className="font-cinzel text-xl font-semibold text-black">
              Consulta de Planilhas — Google Sheets
            </h2>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={sheetIdInput}
                onChange={(e) => setSheetIdInput(e.target.value)}
                placeholder="Cole o ID da Planilha (ou selecione na aba Drive)"
                className="flex-1 border border-black px-4 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => loadSpreadsheet()}
                disabled={loadingSheet}
                className="border border-black bg-black px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
              >
                {loadingSheet ? 'Carregando...' : 'Abrir Planilha'}
              </button>
            </div>

            {sheetTabs.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black pb-3">
                  <h3 className="font-cinzel text-base font-semibold text-black">{sheetTitle}</h3>
                  <div className="flex flex-wrap gap-2">
                    {sheetTabs.map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => {
                          setSelectedSheetTab(tab);
                          void loadSheetTabValues(sheetIdInput, tab);
                        }}
                        className={`border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] ${
                          selectedSheetTab === tab
                            ? 'border-black bg-black text-[#FFD800]'
                            : 'border-[#E5E5E5] bg-white text-black'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#E5E5E5]">
                  <table className="w-full border-collapse text-left text-sm tabular-nums">
                    <tbody>
                      {sheetRows.length === 0 ? (
                        <tr>
                          <td className="p-6 text-[#525252]">Aba sem registros no intervalo A1:H25.</td>
                        </tr>
                      ) : (
                        sheetRows.map((row, rowIdx) => (
                          <tr
                            key={rowIdx}
                            className={`border-b border-[#E5E5E5] ${
                              rowIdx === 0 ? 'font-semibold text-black border-b-black' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {row.map((cell, cellIdx) => (
                              <td key={cellIdx} className="p-3 border-r border-[#E5E5E5] last:border-r-0">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB: GMAIL */}
        {!needsAuth && activeTab === 'gmail' && (
          <section className="mt-8 grid gap-8 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-cinzel text-xl font-semibold text-black">
                  Caixa de Entrada (Gmail)
                </h2>
                <button
                  type="button"
                  onClick={loadGmail}
                  disabled={loadingGmail}
                  className="border border-black px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                >
                  {loadingGmail ? 'Carregando...' : 'Atualizar'}
                </button>
              </div>

              <div className="border-t border-black">
                {gmailMessages.length === 0 ? (
                  <p className="py-6 text-sm text-[#525252]">
                    {loadingGmail ? 'Buscando mensagens...' : 'Nenhuma mensagem carregada.'}
                  </p>
                ) : (
                  gmailMessages.map((msg) => (
                    <div key={msg.id} className="border-b border-[#E5E5E5] py-4 space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#525252]">
                        {msg.from}
                      </p>
                      <h3 className="font-cinzel text-sm font-semibold text-black">{msg.subject}</h3>
                      <p className="text-sm text-[#1A1A1A]">{msg.snippet}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setGeminiPromptInput(`Assunto: ${msg.subject}\nDe: ${msg.from}\nResumo: ${msg.snippet}`);
                          setGeminiMode('resposta_email');
                          setActiveTab('gemini');
                        }}
                        className="mt-1 inline-block text-xs font-semibold uppercase tracking-[0.08em] text-black underline underline-offset-4"
                      >
                        Redigir Resposta com Gemini
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <form onSubmit={requestSendEmail} className="border border-black p-6 space-y-4 h-fit">
              <h2 className="font-cinzel text-xl font-semibold text-black">
                Enviar Correspondência
              </h2>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                  Destinatário
                </label>
                <input
                  type="email"
                  required
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="cliente@empresa.com.br"
                  className="w-full border border-black px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                  Assunto
                </label>
                <input
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="Parecer Jurídico — Análise Preliminar"
                  className="w-full border border-black px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                  Mensagem
                </label>
                <textarea
                  required
                  rows={6}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  placeholder="Prezado(a)..."
                  className="w-full border border-black p-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="border border-black bg-black px-6 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
              >
                Revisar e Enviar E-mail
              </button>
            </form>
          </section>
        )}

        {/* TAB: GOOGLE CALENDAR */}
        {!needsAuth && activeTab === 'calendar' && (
          <section className="mt-8 grid gap-8 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-cinzel text-xl font-semibold text-black">
                  Agenda do Escritório
                </h2>
                <button
                  type="button"
                  onClick={loadCalendarEvents}
                  disabled={loadingCalendar}
                  className="border border-black px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                >
                  {loadingCalendar ? 'Carregando...' : 'Atualizar'}
                </button>
              </div>

              <div className="border-t border-black">
                {calendarEvents.length === 0 ? (
                  <p className="py-6 text-sm text-[#525252]">
                    {loadingCalendar ? 'Consultando eventos...' : 'Nenhum compromisso futuro encontrado.'}
                  </p>
                ) : (
                  calendarEvents.map((ev) => (
                    <div key={ev.id} className="border-b border-[#E5E5E5] py-4 space-y-1">
                      <h3 className="font-cinzel text-sm font-semibold text-black">
                        {ev.summary || '(Sem título)'}
                      </h3>
                      <p className="text-xs tabular-nums text-[#525252]">
                        {ev.start?.dateTime
                          ? new Date(ev.start.dateTime).toLocaleString('pt-BR')
                          : ev.start?.date || ''}
                      </p>
                      {ev.location && <p className="text-xs text-[#1A1A1A]">{ev.location}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>

            <form onSubmit={requestCreateEvent} className="border border-black p-6 space-y-4 h-fit">
              <h2 className="font-cinzel text-xl font-semibold text-black">
                Agendar Reunião ou Audiência
              </h2>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                  Título do Compromisso
                </label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Reunião — Estruturação de Holding"
                  className="w-full border border-black px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                    Data
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full border border-black px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                    Horário
                  </label>
                  <input
                    type="time"
                    required
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full border border-black px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-1.5">
                  Local / Link
                </label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  className="w-full border border-black px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="border border-black bg-black px-6 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
              >
                Confirmar Agendamento
              </button>
            </form>
          </section>
        )}

        {/* TAB: GOOGLE TASKS */}
        {!needsAuth && activeTab === 'tasks' && (
          <section className="mt-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-cinzel text-xl font-semibold text-black">
                Prazos e Tarefas — Google Tasks
              </h2>
              <div className="flex items-center gap-3">
                {taskLists.length > 0 && (
                  <select
                    value={selectedTaskListId}
                    onChange={(e) => {
                      setSelectedTaskListId(e.target.value);
                      void loadTaskItems(e.target.value);
                    }}
                    className="border border-black px-3 py-2 text-sm bg-white"
                  >
                    {taskLists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.title}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={loadTasks}
                  disabled={loadingTasks}
                  className="border border-black px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                >
                  {loadingTasks ? 'Atualizando...' : 'Atualizar'}
                </button>
              </div>
            </div>

            <form onSubmit={requestCreateTask} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Novo prazo ou pauta editorial (ex.: Revisar artigo sobre ITCMD)..."
                className="flex-1 border border-black px-4 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="border border-black bg-black px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black"
              >
                Adicionar Tarefa
              </button>
            </form>

            <div className="border-t border-black">
              {tasks.length === 0 ? (
                <p className="py-6 text-sm text-[#525252]">Nenhuma tarefa nesta lista.</p>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-4 border-b border-[#E5E5E5] py-4"
                  >
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          task.status === 'completed' ? 'line-through text-[#525252]' : 'text-black'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-[#525252]">
                        Status: {task.status === 'completed' ? 'Concluída' : 'Pendente'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => requestToggleTask(task)}
                      className="border border-black px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                    >
                      {task.status === 'completed' ? 'Reabrir' : 'Concluir'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* TAB: GEMINI AI WORKBENCH */}
        {activeTab === 'gemini' && (
          <section className="mt-8 grid gap-8 lg:grid-cols-2">
            <form onSubmit={handleRunGemini} className="border border-black p-6 space-y-5 h-fit">
              <div className="border-b border-black pb-3">
                <h2 className="font-cinzel text-xl font-semibold text-black">
                  Assistente Editorial e Jurídico (Gemini)
                </h2>
                <p className="mt-1 text-xs text-[#525252]">
                  Redija artigos otimizados para SEO, resuma peças de Google Docs ou elabore respostas
                  formais para clientes.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-2">
                  Modo de Trabalho
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'artigo_seo', label: 'Artigo SEO' },
                    { id: 'roteiro_video', label: 'Roteiro 9:16' },
                    { id: 'resumo', label: 'Resumo Técnico' },
                    { id: 'resposta_email', label: 'Minuta E-mail' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setGeminiMode(m.id as typeof geminiMode)}
                      className={`border px-3 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
                        geminiMode === m.id
                          ? 'border-black bg-black text-[#FFD800]'
                          : 'border-[#E5E5E5] bg-white text-black'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.08em] mb-2">
                  Tema, Texto Base ou Ementa
                </label>
                <textarea
                  rows={9}
                  required
                  value={geminiPromptInput}
                  onChange={(e) => setGeminiPromptInput(e.target.value)}
                  placeholder="Informe o tema (ex.: Busca e apreensão de veículo, juros abusivos no cartão, transação tributária ou adjudicação compulsória) ou cole o texto importado do Google Docs..."
                  className="w-full border border-black p-3 text-sm leading-relaxed"
                />
              </div>

              <button
                type="submit"
                disabled={loadingGemini}
                className="w-full border border-black bg-black px-6 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black transition-colors"
              >
                {loadingGemini ? 'Processando Análise...' : 'Gerar Conteúdo Jurídico'}
              </button>
            </form>

            <div className="border border-[#E5E5E5] p-6 flex flex-col">
              <div className="flex items-center justify-between border-b border-black pb-3">
                <h3 className="font-cinzel text-base font-semibold text-black">
                  Resultado Estruturado
                </h3>
                {geminiOutput && !needsAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      if (geminiMode === 'resposta_email') {
                        setEmailBody(geminiOutput);
                        setActiveTab('gmail');
                      } else {
                        setDocAppendText(geminiOutput);
                        setActiveTab('docs');
                      }
                    }}
                    className="border border-black px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] hover:bg-black hover:text-[#FFD800]"
                  >
                    {geminiMode === 'resposta_email' ? 'Enviar para Gmail' : 'Enviar para Google Docs'}
                  </button>
                )}
              </div>

              {geminiOutput ? (
                <pre className="mt-4 flex-1 max-h-[520px] overflow-y-auto whitespace-pre-wrap font-montserrat text-sm leading-relaxed text-[#1A1A1A]">
                  {geminiOutput}
                </pre>
              ) : (
                <p className="mt-6 text-sm text-[#525252]">
                  O parecer, resumo ou rascunho de artigo com metadados SEO será exibido aqui após o
                  processamento.
                </p>
              )}
            </div>
          </section>
        )}
      </main>

      <footer className="bg-black text-[#A3A3A3] border-t border-[#222222] py-6">
        <div className="mx-auto flex max-w-[1200px] flex-col justify-between gap-2 px-6 text-xs md:flex-row md:px-10">
          <span>© 2026 Lucas Cavalcante Advocacia · Portal Interno do Escritório</span>
          <span>OAB/PB 25.851 · João Pessoa/PB</span>
        </div>
      </footer>

      <ConfirmModal
        isOpen={pendingConfirm !== null}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        details={pendingConfirm?.details}
        confirmLabel={pendingConfirm?.confirmLabel}
        isProcessing={isMutating}
        onConfirm={executeConfirmedAction}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
