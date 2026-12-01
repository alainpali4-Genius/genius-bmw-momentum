import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function getAdminApp() {
  const existing = getApps().find(app => app.name === "[DEFAULT]");
  if (existing) return existing;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("Falta FIREBASE_SERVICE_ACCOUNT_JSON en las variables de entorno de Vercel.");
  const parsed = JSON.parse(raw);
  if (parsed.private_key) parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  return initializeApp({ credential: cert(parsed) });
}

// Lazy initialization prevents Next.js build analysis from requiring production
// secrets. Credentials are read only when an API request actually uses Firebase Admin.
export function getAdminAuth() {
  if (!cachedAuth) cachedAuth = getAuth(getAdminApp());
  return cachedAuth;
}

export function getAdminDb() {
  if (!cachedDb) cachedDb = getFirestore(getAdminApp());
  return cachedDb;
}
