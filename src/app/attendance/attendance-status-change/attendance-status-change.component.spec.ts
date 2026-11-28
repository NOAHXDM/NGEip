import { of, Subject, throwError } from 'rxjs';
import { AttendanceStatusChangeComponent } from './attendance-status-change.component';

function create(
  newStatus: 'pending' | 'approved' | 'rejected',
  update: () => any = () => of(undefined),
  attendance: any = { status: 'pending', type: 1, attachments: [] },
) {
  const dialogRef = { close: jasmine.createSpy('close'), disableClose: false };
  const attendanceService = { updateStatus: jasmine.createSpy().and.callFake(update) };
  const component = new AttendanceStatusChangeComponent(
    dialogRef as any,
    { currentUser$: of({ uid: 'admin' }) } as any,
    attendanceService as any,
    { attendance, newStatus },
  );
  return { component, dialogRef, attendanceService };
}

describe('AttendanceStatusChangeComponent attachments', () => {
  it('retains attachments as readonly dialog data for the attachment list', () => {
    const attendance = { status: 'pending', type: 1, attachments: [{ id: 'a1' }] } as any;
    const component = new AttendanceStatusChangeComponent(
      {} as any, {} as any, {} as any, { attendance, newStatus: 'approved' }
    );
    expect((component as any).data.attendance.attachments).toEqual([{ id: 'a1' }]);
    expect('removeExisting' in component).toBeFalse();
  });
});

describe('AttendanceStatusChangeComponent v10／v11 確認 Dialog', () => {
  it('標題與主要動作直接說出要做的事', () => {
    expect(create('approved').component.copy).toEqual({ title: '確認核准這筆申請', action: '確認核准' });
    expect(create('rejected').component.copy).toEqual({ title: '確認拒絕這筆申請', action: '確認拒絕' });
    expect(create('pending', undefined, { status: 'approved', type: 1 }).component.copy.action).toBe('確認轉回');
  });

  it('成功時以中文訊息關閉', () => {
    const { component, dialogRef } = create('approved');
    component.updateStatus();
    expect(dialogRef.close).toHaveBeenCalledWith('申請已改為已核准');
  });

  it('送出期間防重送並禁止關閉，完成後恢復', () => {
    const request = new Subject<void>();
    const { component, dialogRef, attendanceService } = create('rejected', () => request);
    component.updateStatus();
    component.updateStatus();
    expect(attendanceService.updateStatus).toHaveBeenCalledTimes(1);
    expect(component.busy()).toBeTrue();
    expect(dialogRef.disableClose).toBeTrue();
    request.next();
    request.complete();
    expect(component.busy()).toBeFalse();
    expect(dialogRef.disableClose).toBeFalse();
  });

  it('失敗時保留 Dialog 並顯示原因，可再次送出', () => {
    const { component, dialogRef, attendanceService } = create('approved', () =>
      throwError(() => new Error('申請資料已變更，請重新整理後再審核。')),
    );
    component.updateStatus();
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('申請資料已變更，請重新整理後再審核。');
    expect(component.busy()).toBeFalse();
    component.updateStatus();
    expect(attendanceService.updateStatus).toHaveBeenCalledTimes(2);
  });

  it('特休核准或轉回待審時提示時數異動', () => {
    expect(create('approved', undefined, { status: 'pending', type: 4 }).component.warningVisible()).toBeTrue();
    expect(create('rejected', undefined, { status: 'pending', type: 4 }).component.warningVisible()).toBeFalse();
  });
});
