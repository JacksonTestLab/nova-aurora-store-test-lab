import { initializeApp, getApps } from 'firebase/app';
import {
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

setPersistence(auth, browserSessionPersistence).catch(() => {
  // Ignore persistence errors during SSR/restricted contexts
});

export async function ensureFirebaseSessionPersistence(): Promise<void> {
  await setPersistence(auth, browserSessionPersistence);
}

export async function firebaseSignOut(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
}
