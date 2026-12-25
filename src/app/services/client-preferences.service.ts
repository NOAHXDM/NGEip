import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ClientPreferencesService {
  private storageKey = 'PREFERENCES';

  constructor() {}

  getPreference(key: keyof Preferences): any {
    const preferences = this.getPreferences();
    return preferences[key];
  }

  setPreference(key: keyof Preferences, value: any) {
    const preferences = this.getPreferences();
    preferences[key] = value;
    localStorage.setItem(this.storageKey, JSON.stringify(preferences));
  }

  clearPreference(key: keyof Preferences) {
    const preferences = this.getPreferences();
    delete preferences[key];
    localStorage.setItem(this.storageKey, JSON.stringify(preferences));
  }

  clearAllPreferences() {
    localStorage.removeItem(this.storageKey);
  }

  private getPreferences() {
    const data = localStorage.getItem(this.storageKey);
    return data ? (JSON.parse(data) as Preferences) : {};
  }
}

interface Preferences {
  logsSearchOption?: string;
  statQuickPickOption?: string;
  filterRequesters?: string;
  filterTypes?: string;
  // v13 首頁加班通報篩選：通報人 UID 陣列（JSON），'__unset__' 代表未填通報人。
  filterCallouts?: string;
  clientTimezone?: string;
  notificationPromptDismissed?: boolean;
  // 此瀏覽器的通知偏好，不代表帳號或其他裝置的設定。
  // 必須與 Notification.permission 分開保存，才能尊重使用者在站內按下的「停用」。
  notificationOptIn?: boolean;
}
