import {
  DEADLINE_PASSED_SUBMIT_MESSAGE,
  DISMISS_ACTION_LABEL,
  GENERIC_SUBMIT_ERROR_MESSAGE,
  PERMISSION_DENIED_SUBMIT_DURATION_MS,
  PERMISSION_DENIED_SUBMIT_MESSAGE,
  RELOAD_ACTION_LABEL,
  SUBMIT_ERROR_DURATION_MS,
  evaluationSubmitErrorMessage,
  evaluationSubmitErrorPresentation,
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

    it('未映射的 Firebase 錯誤 → 原訊息透傳（行為不變）', () => {
      expect(
        evaluationSubmitErrorMessage(firestoreError('internal', 'Internal error.')),
      ).toBe('Internal error.');
      expect(
        evaluationSubmitErrorMessage(firestoreError('cancelled', 'The operation was cancelled.')),
      ).toBe('The operation was cancelled.');
    });

    it('已知 Firebase code → 中文可行動訊息（issue #55）', () => {
      expect(
        evaluationSubmitErrorMessage(
          firestoreError('unavailable', 'The service is unavailable.'),
        ),
      ).toBe('連線暫時無法使用，請確認網路連線後再試一次。');
      expect(
        evaluationSubmitErrorMessage(firestoreError('unauthenticated', 'Unauthenticated.')),
      ).toBe('登入狀態已失效，請重新登入後再試一次（可先複製評語留存）。');
      expect(
        evaluationSubmitErrorMessage(
          firestoreError('deadline-exceeded', 'Deadline exceeded.'),
        ),
      ).toBe('連線逾時，請確認網路連線後再試一次。');
      expect(
        evaluationSubmitErrorMessage(
          firestoreError('resource-exhausted', 'Resource exhausted.'),
        ),
      ).toBe('服務暫時忙碌，請稍後再試一次。');
    });

    it('code 為原型鏈鍵名（constructor／toString）→ 不誤命中映射、維持透傳', () => {
      expect(
        evaluationSubmitErrorMessage({ code: 'constructor', message: '自訂錯誤訊息' }),
      ).toBe('自訂錯誤訊息');
      expect(evaluationSubmitErrorMessage({ code: 'toString', message: '自訂錯誤訊息' })).toBe(
        '自訂錯誤訊息',
      );
      expect(evaluationSubmitErrorMessage({ code: '__proto__', message: '自訂錯誤訊息' })).toBe(
        '自訂錯誤訊息',
      );
    });

    it('帶 firestore/ 前綴的未映射 code → 仍透傳原訊息', () => {
      expect(
        evaluationSubmitErrorMessage({
          code: 'firestore/internal',
          message: 'Internal error.',
        }),
      ).toBe('Internal error.');
    });

    it('已知 Firebase code 帶 firestore/ 前綴 → 同樣映射（issue #55）', () => {
      expect(
        evaluationSubmitErrorMessage({
          code: 'firestore/unavailable',
          message: 'The service is unavailable.',
        }),
      ).toBe('連線暫時無法使用，請確認網路連線後再試一次。');
      expect(
        evaluationSubmitErrorMessage({
          code: 'firestore/unauthenticated',
          message: 'Unauthenticated.',
        }),
      ).toBe('登入狀態已失效，請重新登入後再試一次（可先複製評語留存）。');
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

  describe('evaluationSubmitErrorPresentation（issue #54／#58）', () => {
    const BEFORE_DEADLINE = { deadlinePassed: false };
    const AFTER_DEADLINE = { deadlinePassed: true };

    it('action 按鈕文字常數與提示文案的關鍵字固定（避免常數比對測不到文案漂移）', () => {
      expect(RELOAD_ACTION_LABEL).toBe('重新整理');
      expect(DISMISS_ACTION_LABEL).toBe('關閉');
      expect(PERMISSION_DENIED_SUBMIT_MESSAGE).toContain('重新整理將清除目前填寫內容');
      expect(PERMISSION_DENIED_SUBMIT_MESSAGE).toContain('可先複製評語留存');
    });

    it('permission-denied → 重新整理提示＋「重新整理」action＋加長顯示', () => {
      const presentation = evaluationSubmitErrorPresentation(
        firestoreError('permission-denied', 'Missing or insufficient permissions.'),
        BEFORE_DEADLINE,
      );
      expect(presentation).toEqual({
        message: PERMISSION_DENIED_SUBMIT_MESSAGE,
        actionLabel: '重新整理',
        action: 'reload',
        durationMs: PERMISSION_DENIED_SUBMIT_DURATION_MS,
      });
      expect(presentation.durationMs).toBeGreaterThan(SUBMIT_ERROR_DURATION_MS);
    });

    it('permission-denied（firestore/ 前綴）→ 同樣為 reload 呈現', () => {
      const presentation = evaluationSubmitErrorPresentation(
        { code: 'firestore/permission-denied', message: 'denied' },
        BEFORE_DEADLINE,
      );
      expect(presentation.action).toBe('reload');
      expect(presentation.actionLabel).toBe('重新整理');
    });

    it('service 層驗證錯誤 → 原訊息＋「關閉」＋一般顯示時間（行為不變）', () => {
      expect(
        evaluationSubmitErrorPresentation(
          new Error('此考評指派已逾期，無法提交或修改'),
          BEFORE_DEADLINE,
        ),
      ).toEqual({
        message: '此考評指派已逾期，無法提交或修改',
        actionLabel: '關閉',
        action: 'dismiss',
        durationMs: SUBMIT_ERROR_DURATION_MS,
      });
    });

    it('已知 Firebase code → 中文映射訊息＋「關閉」（issue #55；action 與顯示時間不變）', () => {
      const presentation = evaluationSubmitErrorPresentation(
        firestoreError('unavailable', 'The service is unavailable.'),
        BEFORE_DEADLINE,
      );
      expect(presentation.message).toBe('連線暫時無法使用，請確認網路連線後再試一次。');
      expect(presentation.action).toBe('dismiss');
      expect(presentation.durationMs).toBe(SUBMIT_ERROR_DURATION_MS);
    });

    it('deadline-exceeded → 中文映射訊息＋「關閉」＋一般顯示時間（issue #55）', () => {
      const presentation = evaluationSubmitErrorPresentation(
        firestoreError('deadline-exceeded', 'Deadline exceeded.'),
        BEFORE_DEADLINE,
      );
      expect(presentation.message).toBe('連線逾時，請確認網路連線後再試一次。');
      expect(presentation.action).toBe('dismiss');
      expect(presentation.durationMs).toBe(SUBMIT_ERROR_DURATION_MS);
    });

    it('未映射的 Firebase 錯誤 → 原訊息透傳＋「關閉」', () => {
      const presentation = evaluationSubmitErrorPresentation(
        firestoreError('internal', 'Internal error.'),
        BEFORE_DEADLINE,
      );
      expect(presentation.message).toBe('Internal error.');
      expect(presentation.action).toBe('dismiss');
    });

    it('非 Error → 通用文字＋「關閉」', () => {
      const presentation = evaluationSubmitErrorPresentation(null, BEFORE_DEADLINE);
      expect(presentation.message).toBe(GENERIC_SUBMIT_ERROR_MESSAGE);
      expect(presentation.action).toBe('dismiss');
    });

    it('週期已截止的 permission-denied → 截止說明＋「關閉」＋一般顯示時間', () => {
      expect(
        evaluationSubmitErrorPresentation(
          firestoreError('permission-denied', 'Missing or insufficient permissions.'),
          AFTER_DEADLINE,
        ),
      ).toEqual({
        message: DEADLINE_PASSED_SUBMIT_MESSAGE,
        actionLabel: DISMISS_ACTION_LABEL,
        action: 'dismiss',
        durationMs: SUBMIT_ERROR_DURATION_MS,
      });
    });

    it('週期已截止但非 permission-denied → 仍依錯誤本身呈現', () => {
      const presentation = evaluationSubmitErrorPresentation(
        firestoreError('unavailable', 'The service is unavailable.'),
        AFTER_DEADLINE,
      );
      expect(presentation.message).toBe('連線暫時無法使用，請確認網路連線後再試一次。');
      expect(presentation.action).toBe('dismiss');
    });
  });
});
