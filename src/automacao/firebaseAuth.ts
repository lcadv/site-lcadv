import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
provider.setCustomParameters({
  prompt: 'consent',
  login_hint: 'adv.lucascavalcante@gmail.com',
});

let isSigningIn = false;
// Token cached strictly in memory (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string } | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter a permissão de acesso ao Gmail.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export interface FormattedAuthError {
  code: string;
  message: string;
  isUnauthorizedDomain: boolean;
}

export function formatFirebaseAuthError(err: unknown): FormattedAuthError {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const combined = `${rawCode} ${rawMsg}`;

  if (combined.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'este endereço';
    return {
      code: 'auth/unauthorized-domain',
      isUnauthorizedDomain: true,
      message: `O domínio "${host}" não está autorizado no login Google deste projeto. Abra o painel pelo endereço do servidor publicado ou adicione "${host}" nos domínios autorizados do Firebase Authentication.`,
    };
  }

  if (combined.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      isUnauthorizedDomain: false,
      message: 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este endereço e tente novamente.',
    };
  }

  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return {
      code: 'auth/popup-closed-by-user',
      isUnauthorizedDomain: false,
      message: 'A janela de login foi fechada antes de concluir a autenticação.',
    };
  }

  if (combined.includes('auth/network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      isUnauthorizedDomain: false,
      message: 'Falha de conexão ao autenticar com o Google. Verifique sua internet e tente novamente.',
    };
  }

  return {
    code: rawCode || 'auth/unknown',
    isUnauthorizedDomain: false,
    message: rawMsg || 'Falha na autenticação Google.',
  };
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}
