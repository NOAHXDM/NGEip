/**
 * 考核週期表單 Dialog 共用設定（新增週期、修改截止日期）。
 *
 * 兩個 Dialog 必須放在不同檔案：@angular/build 以「inline 樣式內容 hash + 檔名」作為
 * 元件樣式 esbuild context 的快取 key，同一檔案內兩個元件引用相同 inline 樣式時，
 * 併發建立會讓其中一個 context 未被 dispose，導致 `ng build` 完成後程序不結束。
 */

import { MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';

/** Datepicker 以 zh-TW 顯示 yyyy/MM/dd，與設計稿一致 */
export const DATE_PROVIDERS = [
  provideNativeDateAdapter(),
  { provide: MAT_DATE_LOCALE, useValue: 'zh-TW' },
];

export const FORM_DIALOG_STYLES = `
  :host { display: block; color: var(--app-text); }
  /* 與其他 Dialog 相同：保留 mat-dialog-title 內距，✕ 置於右上 */
  .dialog-header { display: flex; align-items: center; justify-content: space-between; padding-right: 12px; }
  .dialog-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 16px;
    row-gap: 4px;
    padding-top: 8px;
  }
  mat-form-field { width: 100%; }
  .context { display: grid; gap: 12px; margin: 4px 0 20px; }
  .context dt { font-size: 14px; font-weight: 400; color: var(--app-secondary); }
  .context dd { margin: 2px 0 0; font-weight: 600; }
  .submit-error { margin: 4px 0 0; color: var(--app-error); }
  mat-dialog-actions button { min-height: 48px; min-width: 88px; }
  @media (max-width: 599px) {
    .dialog-grid { grid-template-columns: minmax(0, 1fr); }
  }
`;
