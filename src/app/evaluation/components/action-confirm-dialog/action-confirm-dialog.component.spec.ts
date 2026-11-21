import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';

import { ActionConfirmDialogComponent, ActionConfirmDialogData } from './action-confirm-dialog.component';

function create(action: () => Promise<unknown>) {
  const close = jasmine.createSpy('close');
  const data: ActionConfirmDialogData = {
    title: '重新結算加總平均分數',
    scope: '2026 下半年度',
    message: 'm',
    confirmLabel: '確認重算',
    errorMessage: '重新結算失敗。',
    action,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close, keydownEvents: () => EMPTY, backdropClick: () => EMPTY } },
    ],
  });
  const dialog = TestBed.runInInjectionContext(() => new ActionConfirmDialogComponent());
  return { dialog, close };
}

describe('ActionConfirmDialogComponent', () => {
  it('成功時以 action 結果關閉', async () => {
    const { dialog, close } = create(() => Promise.resolve(true));
    await dialog.confirm();
    expect(close).toHaveBeenCalledWith({ result: true });
  });

  it('失敗時保留 Dialog、顯示原因，可再次送出', async () => {
    let attempt = 0;
    const { dialog, close } = create(() =>
      ++attempt === 1 ? Promise.reject(new Error('網路中斷')) : Promise.resolve('ok'),
    );
    await dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    expect(dialog.error()).toContain('重新結算失敗');
    expect(dialog.error()).toContain('網路中斷');
    expect(dialog.busy()).toBeFalse();
    await dialog.confirm();
    expect(close).toHaveBeenCalledWith({ result: 'ok' });
  });

  it('執行中不可取消或重複送出', async () => {
    let resolve!: () => void;
    const action = jasmine.createSpy('action').and.returnValue(new Promise<void>((r) => (resolve = r)));
    const { dialog, close } = create(action);
    const pending = dialog.confirm();
    dialog.close();
    void dialog.confirm();
    expect(close).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledTimes(1);
    resolve();
    await pending;
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('未執行時可取消', () => {
    const { dialog, close } = create(() => Promise.resolve());
    dialog.close();
    expect(close).toHaveBeenCalledWith();
  });
});
