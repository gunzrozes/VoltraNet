import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

// Strictly in-memory OAuth access token for Google Sheets (never stored in Web Storage)
let inMemorySheetsToken: string | null = null;

export function getSheetsAccessToken(): string | null {
  return inMemorySheetsToken;
}

export function clearSheetsAccessToken(): void {
  inMemorySheetsToken = null;
}

export async function connectGoogleSheetsPopup(): Promise<{
  token: string;
  email: string;
}> {
  const sheetsProvider = new GoogleAuthProvider();
  sheetsProvider.addScope(SHEETS_SCOPE);
  sheetsProvider.setCustomParameters({ prompt: 'consent select_account' });
  const result = await signInWithPopup(auth, sheetsProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error('Izin akses Google Sheets tidak diberikan. Silakan coba lagi.');
  }
  inMemorySheetsToken = token;
  return {
    token,
    email: result.user.email || '',
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFirebase() {
  clearSheetsAccessToken();
  return signOut(auth);
}

// --- BIOMETRIC WEBAUTHN (FACE ID / FINGERPRINT) ---
const BIOMETRIC_STORAGE_KEY = 'gunz_biometric_meta_v1';

export interface StoredBiometricMeta {
  credentialId: string;
  uid: string;
  email: string;
  displayName: string;
  enrolledAt: string;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials !== 'undefined'
  );
}

export function getStoredBiometricMeta(): StoredBiometricMeta | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredBiometricMeta;
  } catch {
    return null;
  }
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(str: string): Uint8Array {
  const padding = '='.repeat((4 - (str.length % 4)) % 4);
  const base64 = (str + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export async function enrollBiometricPasskey(user: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<StoredBiometricMeta> {
  if (!isWebAuthnSupported()) {
    throw new Error('Perangkat/browser ini tidak mendukung Face ID / Sidik Jari (WebAuthn).');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(user.uid.slice(0, 64));

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'GUNZ BILLING ENTERPRISE' },
      user: {
        id: userIdBytes,
        name: user.email,
        displayName: user.displayName || user.email,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Pendaftaran Face ID / Sidik Jari dibatalkan.');
  }

  const meta: StoredBiometricMeta = {
    credentialId: bufferToBase64Url(credential.rawId),
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || user.email,
    enrolledAt: new Date().toISOString(),
  };
  localStorage.setItem(BIOMETRIC_STORAGE_KEY, JSON.stringify(meta));
  return meta;
}

export async function verifyBiometricPasskey(): Promise<StoredBiometricMeta> {
  const stored = getStoredBiometricMeta();
  if (!stored) {
    throw new Error('Belum ada Face ID / Sidik Jari terdaftar di perangkat ini.');
  }
  if (!isWebAuthnSupported()) {
    throw new Error('Perangkat tidak mendukung autentikasi biometrik.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(stored.credentialId).buffer as ArrayBuffer,
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  });

  if (!assertion) {
    throw new Error('Verifikasi Face ID / Sidik Jari gagal.');
  }
  return stored;
}

export function clearBiometricPasskey() {
  localStorage.removeItem(BIOMETRIC_STORAGE_KEY);
}
