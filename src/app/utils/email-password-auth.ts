import { getApp } from '@angular/fire/app';
import {
  Auth,
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from '@angular/fire/auth';

export const authPersistence = [
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
];

export function initializeEmailPasswordAuth(useEmulators: boolean): Auth {
  const auth = initializeAuth(getApp(), { persistence: authPersistence });
  auth.languageCode = 'zh-TW';
  if (useEmulators) {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
  }
  return auth;
}
