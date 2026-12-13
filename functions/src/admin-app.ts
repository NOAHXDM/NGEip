import { getApps, initializeApp } from "firebase-admin/app";
import { Firestore, getFirestore } from "firebase-admin/firestore";

const DEFAULT_APP = "[DEFAULT]";

/**
 * 取得預設 Firebase App 的 Firestore。
 * 不可只用 `getApps().length` 判斷：firebase-functions 驗證 callable 登入時會先建立命名的內部 App
 * （`__FIREBASE_FUNCTIONS_SDK__`），此時清單非空但預設 App 仍不存在，getFirestore() 會拋錯。
 */
export function adminFirestore(): Firestore {
  if (!getApps().some(app => app.name === DEFAULT_APP)) initializeApp();
  return getFirestore();
}
