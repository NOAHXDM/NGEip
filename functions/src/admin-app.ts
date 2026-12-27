import { getApps, initializeApp } from "firebase-admin/app";
import { Auth, getAuth } from "firebase-admin/auth";
import { Firestore, getFirestore } from "firebase-admin/firestore";

const DEFAULT_APP = "[DEFAULT]";

/**
 * 不可只用 `getApps().length` 判斷：firebase-functions 驗證 callable 登入時會先建立命名的內部 App
 * （`__FIREBASE_FUNCTIONS_SDK__`），此時清單非空但預設 App 仍不存在，getFirestore() 會拋錯。
 */
function ensureDefaultApp(): void {
  if (!getApps().some(app => app.name === DEFAULT_APP)) initializeApp();
}

export function adminFirestore(): Firestore {
  ensureDefaultApp();
  return getFirestore();
}

export function adminAuth(): Auth {
  ensureDefaultApp();
  return getAuth();
}
