import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const IS_SERVERLESS =
  process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS ? path.join('/tmp', 'lc-editorial') : path.join(ROOT_DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'editorial-state.json');

export interface PublishedHistoryEntry {
  slug: string;
  title: string;
  category: string;
  url: string;
  sourceType: 'gmail' | 'telegram' | 'manual';
  sourceLabel: string;
  createdAt: string;
  telegramSent: boolean;
}

export interface EditorialState {
  processedEmailIds: string[];
  lastTelegramUpdateId: number;
  lastEmailScanAt: string | null;
  history: PublishedHistoryEntry[];
}

const DEFAULT_STATE: EditorialState = {
  processedEmailIds: [],
  lastTelegramUpdateId: 0,
  lastEmailScanAt: null,
  history: [],
};

export function loadState(): EditorialState {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return { ...DEFAULT_STATE, processedEmailIds: [], history: [] };
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<EditorialState>;
    return {
      processedEmailIds: Array.isArray(parsed.processedEmailIds)
        ? parsed.processedEmailIds.slice(-300)
        : [],
      lastTelegramUpdateId:
        typeof parsed.lastTelegramUpdateId === 'number' ? parsed.lastTelegramUpdateId : 0,
      lastEmailScanAt: parsed.lastEmailScanAt ?? null,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 100) : [],
    };
  } catch {
    return { ...DEFAULT_STATE, processedEmailIds: [], history: [] };
  }
}

export function saveState(state: EditorialState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const trimmed: EditorialState = {
    processedEmailIds: state.processedEmailIds.slice(-300),
    lastTelegramUpdateId: state.lastTelegramUpdateId,
    lastEmailScanAt: state.lastEmailScanAt,
    history: state.history.slice(0, 100),
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
}

export function markEmailProcessed(messageId: string): void {
  const state = loadState();
  if (!state.processedEmailIds.includes(messageId)) {
    state.processedEmailIds.push(messageId);
  }
  state.lastEmailScanAt = new Date().toISOString();
  saveState(state);
}

export function recordPublishedArticle(entry: PublishedHistoryEntry): void {
  const state = loadState();
  state.history = [
    entry,
    ...state.history.filter((item) => item.slug !== entry.slug),
  ].slice(0, 100);
  saveState(state);
}

export function getLastTelegramUpdateId(): number {
  return loadState().lastTelegramUpdateId;
}

export function setLastTelegramUpdateId(updateId: number): void {
  const state = loadState();
  if (updateId > state.lastTelegramUpdateId) {
    state.lastTelegramUpdateId = updateId;
    saveState(state);
  }
}
