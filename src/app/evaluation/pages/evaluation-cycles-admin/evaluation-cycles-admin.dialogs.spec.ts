import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';

import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import {
  CyclePublishConfirmDialogComponent,
  publishWarning,
} from './cycle-publish-confirm-dialog.component';
import { CreateCycleDialogComponent } from './evaluation-cycles-admin.component';
import { UpdateDeadlineDialogComponent } from './update-deadline-dialog.component';

function setup(service: Partial<EvaluationCycleService>, data?: unknown) {
  const close = jasmine.createSpy('close');
  TestBed.configureTestingModule({
    providers: [
      { provide: EvaluationCycleService, useValue: service },
      {
        provide: MatDialogRef,
        useValue: { close, keydownEvents: () => EMPTY, backdropClick: () => EMPTY },
      },
      { provide: MAT_DIALOG_DATA, useValue: data ?? {} },
    ],
  });
  return { close };
}

describe('CreateCycleDialogComponent', () => {
  it('截止日早於開始日時不送出，並標示在截止日欄位', async () => {
    const createCycle = jasmine.createSpy('createCycle').and.resolveTo('id');
    setup({ createCycle });
    const dialog = TestBed.runInInjectionContext(() => new CreateCycleDialogComponent());
    dialog.form.patchValue({
      name: '2026 下半年度',
      year: 2026,
      type: 'H2',
      startDate: new Date(2026, 11, 31),
      deadline: new Date(2026, 0, 1),
    });
    await dialog.submit();
    expect(createCycle).not.toHaveBeenCalled();
    expect(dialog.form.controls.deadline.hasError('deadlineBeforeStart')).toBeTrue();
  });

  it('開始日期不在所選年份時不送出', async () => {
    const createCycle = jasmine.createSpy('createCycle').and.resolveTo('id');
    setup({ createCycle });
    const dialog = TestBed.runInInjectionContext(() => new CreateCycleDialogComponent());
    dialog.form.patchValue({
      name: '2026 上半年度',
      year: 2026,
      startDate: new Date(2025, 11, 1),
      deadline: new Date(2026, 5, 30),
    });
    await dialog.submit();
    expect(createCycle).not.toHaveBeenCalled();
    expect(dialog.form.controls.startDate.hasError('startOutsideYear')).toBeTrue();
  });

  it('修正期間後錯誤會清除', () => {
    setup({ createCycle: jasmine.createSpy() });
    const dialog = TestBed.runInInjectionContext(() => new CreateCycleDialogComponent());
    dialog.form.patchValue({ year: 2026, startDate: new Date(2026, 6, 1), deadline: new Date(2026, 5, 1) });
    expect(dialog.form.controls.deadline.hasError('deadlineBeforeStart')).toBeTrue();
    dialog.form.patchValue({ deadline: new Date(2026, 11, 15) });
    expect(dialog.form.controls.deadline.hasError('deadlineBeforeStart')).toBeFalse();
  });

  it('成功時以名稱關閉，截止日存為當天 23:59:59.999', async () => {
    const createCycle = jasmine.createSpy('createCycle').and.resolveTo('id');
    const { close } = setup({ createCycle });
    const dialog = TestBed.runInInjectionContext(() => new CreateCycleDialogComponent());
    dialog.form.patchValue({
      name: '  2026 下半年度考核 ',
      year: 2026,
      type: 'H2',
      startDate: new Date(2026, 6, 1),
      deadline: new Date(2026, 11, 15),
    });
    await dialog.submit();
    const payload = createCycle.calls.mostRecent().args[0];
    expect(payload.name).toBe('2026 下半年度考核');
    const deadline: Date = payload.deadline.toDate();
    expect([deadline.getMonth(), deadline.getDate(), deadline.getHours(), deadline.getMinutes()]).toEqual([11, 15, 23, 59]);
    expect(close).toHaveBeenCalledWith('2026 下半年度考核');
  });

  it('失敗時保留 Dialog 與輸入並顯示原因', async () => {
    const createCycle = jasmine.createSpy('createCycle').and.rejectWith(new Error('denied'));
    const { close } = setup({ createCycle });
    const dialog = TestBed.runInInjectionContext(() => new CreateCycleDialogComponent());
    dialog.form.patchValue({
      name: 'X',
      year: 2026,
      startDate: new Date(2026, 6, 1),
      deadline: new Date(2026, 11, 15),
    });
    await dialog.submit();
    expect(close).not.toHaveBeenCalled();
    expect(dialog.submitError()).toContain('建立失敗');
    expect(dialog.form.controls.name.value).toBe('X');
    expect(dialog.isSubmitting()).toBeFalse();
  });
});

describe('UpdateDeadlineDialogComponent', () => {
  const data = {
    cycleId: 'c1',
    cycleName: '2026 下半年度',
    startDate: new Date(2026, 6, 1),
    currentDeadline: new Date(2026, 11, 15, 23, 59, 59, 999),
  };

  it('新截止日不可早於開始日', async () => {
    const updateDeadline = jasmine.createSpy('updateDeadline').and.resolveTo();
    setup({ updateDeadline }, data);
    const dialog = TestBed.runInInjectionContext(() => new UpdateDeadlineDialogComponent());
    dialog.form.controls.deadline.setValue(new Date(2026, 5, 30));
    expect(dialog.form.controls.deadline.hasError('deadlineBeforeStart')).toBeTrue();
    await dialog.submit();
    expect(updateDeadline).not.toHaveBeenCalled();
  });

  it('成功時以當天結束時間更新並關閉', async () => {
    const updateDeadline = jasmine.createSpy('updateDeadline').and.resolveTo();
    const { close } = setup({ updateDeadline }, data);
    const dialog = TestBed.runInInjectionContext(() => new UpdateDeadlineDialogComponent());
    dialog.form.controls.deadline.setValue(new Date(2026, 11, 20));
    await dialog.submit();
    const [cycleId, ts] = updateDeadline.calls.mostRecent().args;
    expect(cycleId).toBe('c1');
    expect(ts.toDate().getHours()).toBe(23);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('失敗時顯示原因且不關閉', async () => {
    const updateDeadline = jasmine.createSpy('updateDeadline').and.rejectWith(new Error('x'));
    const { close } = setup({ updateDeadline }, data);
    const dialog = TestBed.runInInjectionContext(() => new UpdateDeadlineDialogComponent());
    await dialog.submit();
    expect(close).not.toHaveBeenCalled();
    expect(dialog.submitError()).toContain('更新失敗');
  });
});

describe('CyclePublishConfirmDialogComponent', () => {
  const data = { cycleId: 'c1', cycleName: 'C', completedAssignments: 18, totalAssignments: 24 };

  it('publishWarning：無指派、未完成、全部完成', () => {
    expect(publishWarning(0, 0)).toContain('沒有任何指派');
    expect(publishWarning(18, 24)).toContain('尚有 6 份');
    expect(publishWarning(24, 24)).toBeNull();
  });

  it('成功發布後以 true 關閉', async () => {
    const closeAndPublish = jasmine.createSpy('closeAndPublish').and.resolveTo();
    const { close } = setup({ closeAndPublish }, data);
    const dialog = TestBed.runInInjectionContext(() => new CyclePublishConfirmDialogComponent());
    expect(dialog.warning).toContain('尚有 6 份');
    await dialog.publish();
    expect(closeAndPublish).toHaveBeenCalledWith('c1');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('失敗時保留 Dialog 並顯示原因，可直接再按一次；發布中不可取消', async () => {
    let reject!: (e: Error) => void;
    const closeAndPublish = jasmine
      .createSpy('closeAndPublish')
      .and.returnValue(new Promise<void>((_, r) => (reject = r)));
    const { close } = setup({ closeAndPublish }, data);
    const dialog = TestBed.runInInjectionContext(() => new CyclePublishConfirmDialogComponent());
    const pending = dialog.publish();
    expect(dialog.busy()).toBeTrue();
    dialog.close(false);
    expect(close).not.toHaveBeenCalled();
    reject(new Error('network'));
    await pending;
    expect(dialog.busy()).toBeFalse();
    expect(dialog.error()).toContain('若週期尚未關閉，再按一次');
    expect(close).not.toHaveBeenCalled();
    closeAndPublish.and.resolveTo();
    await dialog.publish();
    expect(closeAndPublish).toHaveBeenCalledTimes(2);
    expect(dialog.error()).toBe('');
    expect(close).toHaveBeenCalledOnceWith(true);
  });

  it('週期已被其他管理者關閉時，不宣稱發布失敗或週期尚未關閉', async () => {
    const closeAndPublish = jasmine
      .createSpy('closeAndPublish')
      .and.rejectWith(new Error("評核週期狀態為 'closed'，無法關閉發布（僅允許 active 或 expired_pending）"));
    setup({ closeAndPublish }, data);
    const dialog = TestBed.runInInjectionContext(() => new CyclePublishConfirmDialogComponent());
    await dialog.publish();
    expect(dialog.error()).toBe(
      '無法確認發布是否完成，報告可能已更新。請確認連線與週期狀態，若週期尚未關閉，再按一次「結束並發布」。',
    );
  });
});
