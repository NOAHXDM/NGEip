import { of, throwError } from 'rxjs';
import {
  AttachmentService,
  buildCleanupFailureUpdate,
  exceedsAttachmentLimit,
  hasRequestFieldChanges,
  mergeAttachmentChanges,
} from './attachment.service';
import { EMPTY_ATTACHMENT_BATCH } from '../attachments/attachment.models';

describe('AttachmentService', () => {
  const attachment = (id: string) => ({ id } as any);
  function serviceWithStorage(storage: any): AttachmentService {
    const service = Object.create(AttachmentService.prototype) as AttachmentService;
    (service as any).storage = storage;
    return service;
  }

  it('loads a formal attachment using the bounded Storage primitive', (done) => {
    const blob = new Blob(['%PDF-']);
    const storage = { getAttachmentBlob: jasmine.createSpy().and.returnValue(of(blob)) };
    const service = serviceWithStorage(storage);
    service.loadPreview({ id: 'a' } as any).subscribe((result) => {
      expect(result).toBe(blob);
      expect(storage.getAttachmentBlob).toHaveBeenCalled();
      done();
    });
  });

  it('keeps preview errors observable to the fallback UI', (done) => {
    const service = serviceWithStorage({ getAttachmentBlob: () => throwError(() => new Error('denied')) });
    service.loadPreview({ id: 'a' } as any).subscribe({ error: (error) => { expect(error.message).toBe('denied'); done(); } });
  });

  it('merges removals and additions from the transaction snapshot', () => {
    const result = mergeAttachmentChanges(
      [attachment('keep'), attachment('remove')],
      ['remove'],
      [attachment('new')]
    );
    expect(result.finalItems.map((item) => item.id)).toEqual(['keep', 'new']);
    expect(result.removedItems.map((item) => item.id)).toEqual(['remove']);
  });

  it('rejects stale removals and concurrent additions beyond five', () => {
    expect(() => mergeAttachmentChanges([attachment('current')], ['missing'], []))
      .toThrowError('attachment-conflict');
    expect(() => mergeAttachmentChanges(
      Array.from({ length: 5 }, (_, index) => attachment(`${index}`)),
      [],
      [attachment('new')]
    )).toThrowError('attachment-count-conflict');
  });

  it('只在一般申請欄位有異動時寫入更新稽核', () => {
    expect(hasRequestFieldChanges({})).toBeFalse();
    expect(hasRequestFieldChanges(null)).toBeFalse();
    expect(hasRequestFieldChanges({ reason: '修正說明' })).toBeTrue();
  });

  it('在上傳前以現有、刪除與新增數量阻擋明顯超過五檔', () => {
    expect(exceedsAttachmentLimit({
      existingAttachmentIds: ['a', 'b', 'c'],
      removedAttachmentIds: [],
      newFiles: Array.from({ length: 3 }, (_, index) => new File(['x'], `${index}.pdf`)),
    })).toBeTrue();
    expect(exceedsAttachmentLimit({
      existingAttachmentIds: ['old', 'b', 'c', 'd', 'e'],
      removedAttachmentIds: ['old'],
      newFiles: [new File(['x'], 'replacement.pdf')],
    })).toBeFalse();
    expect(exceedsAttachmentLimit({
      existingAttachmentIds: ['a', 'b', 'c', 'd', 'e'],
      removedAttachmentIds: ['stale'],
      newFiles: [new File(['x'], 'extra.pdf')],
    })).toBeTrue();
  });

  it('rolls back only files uploaded before a later upload fails', async () => {
    const first = attachment('first');
    const second = attachment('second');
    const storage = {
      uploadAttachment: jasmine.createSpy()
        .and.returnValues(of(undefined), throwError(() => new Error('upload-failed'))),
    };
    const service = serviceWithStorage(storage);
    const rollback = spyOn<any>(service, 'rollbackPrepared').and.resolveTo();

    await expectAsync((service as any).uploadPreparedFiles(
      { sessionId: 'session', attachments: [first, second] },
      [new File(['1'], '1.pdf'), new File(['2'], '2.pdf')],
      { requestKind: 'attendance', requestId: 'request', ownerUid: 'owner' }
    )).toBeRejectedWithError('upload-failed');

    expect(rollback).toHaveBeenCalledWith({ sessionId: 'session', attachments: [first] });
  });

  it('returns the shared empty batch with a null session when no files are provided', async () => {
    const storage = { uploadAttachment: jasmine.createSpy() };
    const service = serviceWithStorage(storage);

    const prepared = await (service as any).prepareUploads('attendance', 'request', 'owner', 'actor', []);

    expect(prepared).toBe(EMPTY_ATTACHMENT_BATCH);
    expect(storage.uploadAttachment).not.toHaveBeenCalled();
  });

  it('freezes the shared empty batch so the singleton cannot be polluted at runtime', () => {
    expect(Object.isFrozen(EMPTY_ATTACHMENT_BATCH)).toBeTrue();
    expect(Object.isFrozen(EMPTY_ATTACHMENT_BATCH.attachments)).toBeTrue();
    expect(() => ((EMPTY_ATTACHMENT_BATCH as any).sessionId = 'leaked')).toThrowError(TypeError);
    expect(EMPTY_ATTACHMENT_BATCH.sessionId).toBeNull();
  });

  it('uploads every file of an attachment batch without rolling back on success', async () => {
    const first = attachment('first');
    const second = attachment('second');
    const storage = { uploadAttachment: jasmine.createSpy().and.returnValue(of(undefined)) };
    const service = serviceWithStorage(storage);
    const rollback = spyOn<any>(service, 'rollbackPrepared').and.resolveTo();

    await (service as any).uploadPreparedFiles(
      { sessionId: 'session', attachments: [first, second] },
      [new File(['1'], '1.pdf'), new File(['2'], '2.pdf')],
      { requestKind: 'attendance', requestId: 'request', ownerUid: 'owner' }
    );

    expect(storage.uploadAttachment).toHaveBeenCalledTimes(2);
    expect(rollback).not.toHaveBeenCalled();
  });

  it('builds attachment audit content without storage path or download URL', () => {
    const service = serviceWithStorage({});
    const audit = (service as any).audit('新增附件', 'admin', [{
      id: 'a', originalName: 'invoice.pdf', size: 123, contentType: 'application/pdf',
      storagePath: 'request-attachments/private', downloadUrl: 'https://secret', uploadedBy: 'admin',
    }]);
    expect(audit.actionBy).toBe('admin');
    expect(audit.content).toContain('invoice.pdf');
    expect(audit.content).not.toContain('storagePath');
    expect(audit.content).not.toContain('secret');
  });

  it('returns a specific message when the saved attachment count exceeds five', () => {
    const service = serviceWithStorage({});
    const message = (service as any).updateErrorMessage(new Error('too-many-files'));
    expect(message).toBe('每筆申請最多五個附件，請刪除部分附件後再試。');
  });

  it('distinguishes a concurrent count conflict from local selection validation', () => {
    const service = serviceWithStorage({});
    const message = (service as any).updateErrorMessage(new Error('attachment-count-conflict'));
    expect(message).toBe('另一個視窗已新增附件，請重新載入後再試。');
  });

  // GitHub issue #38：Security Rules 拒絕時若落到通用訊息，
  // 「原資料未變更」會被誤讀成「系統偵測不到變更」。
  it('names the permission problem instead of reporting an unchanged record', () => {
    const service = serviceWithStorage({});
    const message = (service as any).updateErrorMessage({ code: 'permission-denied' });
    expect(message).toBe('你沒有權限修改這筆申請，請聯繫管理員。');
  });

  it('keeps the generic update message for unrecognised failures', () => {
    const service = serviceWithStorage({});
    const message = (service as any).updateErrorMessage(new Error('boom'));
    expect(message).toBe('申請與附件未能更新，原資料未變更。');
  });

  it('extracts diagnostic codes without logging an error message or storage path', () => {
    const service = serviceWithStorage({});
    expect((service as any).errorCode({ code: 'storage/unauthorized', message: 'private/path' }))
      .toBe('storage/unauthorized');
    expect((service as any).errorCode(new Error('storage-delete-failed')))
      .toBe('storage-delete-failed');
    // 含斜線的 Firebase 錯誤碼可被解析（與 journey domain 一致，修正共用 cleanup helper 的冪等判斷）。
    expect((service as any).errorCode(new Error('storage/object-not-found')))
      .toBe('storage/object-not-found');
    // 真實 Storage 路徑含 Firestore ID／數字，不符純小寫 regex，仍回傳 name 不洩漏路徑。
    expect((service as any).errorCode(new Error('request-attachments/attendance/req-1/sess-1/att-1')))
      .toBe('Error');
    expect((service as any).errorCode(null)).toBe('unknown');
  });

  it('builds the cleanup failure payload with the injected field values (issue #32)', () => {
    // 以注入的假工廠精確驗證 payload，不依賴 Firestore FieldValue 的私有內部欄位。
    const fieldValues = {
      increment: (operand: number) => `increment(${operand})`,
      serverTimestamp: () => 'serverTimestamp',
    };
    for (const code of ['storage-delete-failed', 'queue-delete-failed'] as const) {
      expect(buildCleanupFailureUpdate(code, fieldValues)).toEqual({
        attemptCount: 'increment(1)',
        lastAttemptAt: 'serverTimestamp',
        lastErrorCode: code,
      });
    }
    // 預設（SDK）工廠只斷言可觀察的形狀：三欄 key 與錯誤碼。
    for (const code of ['storage-delete-failed', 'queue-delete-failed'] as const) {
      const payload = buildCleanupFailureUpdate(code);
      expect(payload['lastErrorCode']).toBe(code);
      expect(Object.keys(payload).sort()).toEqual(['attemptCount', 'lastAttemptAt', 'lastErrorCode']);
    }
  });

  it('writes queue-delete-failed back to the cleanup queue like storage-delete-failed (issue #32, plan A)', async () => {
    const service = serviceWithStorage({});
    // 執行 bestEffort 收到的 operation 閉包，證明寫入真的收到正確 payload。
    const write = spyOn<any>(service, 'writeCleanupFailure').and.resolveTo();
    const bestEffort = spyOn<any>(service, 'bestEffort').and.callFake(
      async (operation: () => Promise<void>) => { await operation(); }
    );
    const queueRef = { path: 'requestAttachmentCleanupQueue/a-1' } as any;

    await (service as any).recordCleanupFailure(queueRef, 'queue-delete-failed', { attachmentId: 'a-1' });
    await (service as any).recordCleanupFailure(queueRef, 'storage-delete-failed', { attachmentId: 'a-1' });

    // 兩種錯誤碼皆走 bestEffort(writeCleanupFailure(...)) 寫回，不再有 queue-delete-failed 僅記 log 的分支。
    expect(bestEffort).toHaveBeenCalledTimes(2);
    for (const call of bestEffort.calls.all()) {
      const [_operation, message, context] = call.args as unknown as [unknown, string, { attachmentId: string }];
      expect(message).toBe('附件清理佇列更新失敗');
      expect(context.attachmentId).toBe('a-1');
    }
    expect(write).toHaveBeenCalledTimes(2);
    const firstPayload = write.calls.argsFor(0)[1] as Record<string, unknown>;
    const secondPayload = write.calls.argsFor(1)[1] as Record<string, unknown>;
    expect(write.calls.argsFor(0)[0]).toBe(queueRef);
    expect(firstPayload['lastErrorCode']).toBe('queue-delete-failed');
    expect(Object.keys(firstPayload).sort()).toEqual(['attemptCount', 'lastAttemptAt', 'lastErrorCode']);
    expect(secondPayload['lastErrorCode']).toBe('storage-delete-failed');
  });

  it('keeps best-effort governance failures from rejecting the saved request flow', async () => {
    const service = serviceWithStorage({});
    const consoleSpy = spyOn(console, 'error');

    await expectAsync((service as any).bestEffort(
      () => Promise.reject({ code: 'unavailable' }),
      '治理更新失敗',
      { attachmentId: 'a-1' }
    )).toBeResolved();

    expect(consoleSpy).toHaveBeenCalledWith('治理更新失敗', {
      attachmentId: 'a-1',
      errorCode: 'unavailable',
    });
  });
});
