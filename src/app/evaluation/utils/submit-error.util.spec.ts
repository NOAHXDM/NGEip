import {
  GENERIC_SUBMIT_ERROR_MESSAGE,
  PERMISSION_DENIED_SUBMIT_MESSAGE,
  evaluationSubmitErrorMessage,
  isPermissionDeniedError,
} from './submit-error.util';

/** 模擬 FirestoreError：Error 子類，帶 code 屬性 */
function firestoreError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.name = 'FirebaseError';
  err.code = code;
  return err;
}

describe('submit-error.util（issue #51）', () => {
  describe('isPermissionDeniedError', () => {
    it('code 為 permission-denied → true', () => {
      expect(
        isPermissionDeniedError(
          firestoreError('permission-denied', 'Missing or insufficient permissions.'),
        ),
      ).toBeTrue();
    });

    it('code 帶 firestore/ 前綴 → true', () => {
      expect(
        isPermissionDeniedError({ code: 'firestore/permission-denied', message: 'denied' }),
      ).toBeTrue();
    });

    it('code 遺失、僅 message 含 SDK 原文 → true（被包裝的錯誤）', () => {
      expect(
        isPermissionDeniedError(new Error('FirebaseError: Missing or insufficient permissions.')),
      ).toBeTrue();
      expect(
        isPermissionDeniedError({ message: 'Missing or insufficient permissions.' }),
      ).toBeTrue();
    });

    it('已有其他 code 時以 code 為準，message 含 SDK 原文也不誤判 → false', () => {
      expect(
        isPermissionDeniedError(
          firestoreError('unavailable', 'Missing or insufficient permissions.'),
        ),
      ).toBeFalse();
    });

    it('其他 Firebase code → false', () => {
      expect(
        isPermissionDeniedError(firestoreError('unavailable', 'The service is unavailable.')),
      ).toBeFalse();
      expect(
        isPermissionDeniedError(firestoreError('unauthenticated', 'Unauthenticated.')),
      ).toBeFalse();
    });

    it('service 層中文驗證錯誤 → false', () => {
      expect(isPermissionDeniedError(new Error('整體評語需為 20–500 字'))).toBeFalse();
    });

    it('非物件／null／字串 → false', () => {
      expect(isPermissionDeniedError(null)).toBeFalse();
      expect(isPermissionDeniedError(undefined)).toBeFalse();
      expect(isPermissionDeniedError('permission-denied')).toBeFalse();
      expect(isPermissionDeniedError(42)).toBeFalse();
    });
  });

  describe('evaluationSubmitErrorMessage', () => {
    it('permission-denied → 重新整理提示，不露出 SDK 原始訊息', () => {
      const message = evaluationSubmitErrorMessage(
        firestoreError('permission-denied', 'Missing or insufficient permissions.'),
      );
      expect(message).toBe(PERMISSION_DENIED_SUBMIT_MESSAGE);
      expect(message).toContain('重新整理');
      expect(message).not.toContain('Missing or insufficient permissions');
    });

    it('service 層驗證錯誤 → 原中文訊息透傳（行為不變）', () => {
      expect(evaluationSubmitErrorMessage(new Error('整體評語需為 20–500 字'))).toBe(
        '整體評語需為 20–500 字',
      );
      expect(evaluationSubmitErrorMessage(new Error('使用者未登入，無法提交評核表單'))).toBe(
        '使用者未登入，無法提交評核表單',
      );
      expect(
        evaluationSubmitErrorMessage(new Error('此考評指派已逾期，無法提交或修改')),
      ).toBe('此考評指派已逾期，無法提交或修改');
    });

    it('其他 Firebase 錯誤 → 原訊息透傳（行為不變）', () => {
      expect(
        evaluationSubmitErrorMessage(
          firestoreError('unavailable', 'The service is unavailable.'),
        ),
      ).toBe('The service is unavailable.');
    });

    it('非 Error 但帶字串 message 的物件 → 透傳該 message', () => {
      expect(evaluationSubmitErrorMessage({ message: '自訂錯誤訊息' })).toBe('自訂錯誤訊息');
      expect(evaluationSubmitErrorMessage({ message: 42 })).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
    });

    it('非 Error／訊息為空 → 通用文字', () => {
      expect(evaluationSubmitErrorMessage(null)).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
      expect(evaluationSubmitErrorMessage('boom')).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
      expect(evaluationSubmitErrorMessage(new Error(''))).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
      expect(evaluationSubmitErrorMessage({})).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
    });
  });
});
