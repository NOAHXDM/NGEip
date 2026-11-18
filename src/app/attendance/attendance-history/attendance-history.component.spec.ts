import { of, throwError } from 'rxjs';
import { AttendanceHistoryComponent } from './attendance-history.component';

describe('AttendanceHistoryComponent attachment audit', () => {
  it('renders structured add/remove audit content in Traditional Chinese', () => {
    const component = new AttendanceHistoryComponent({ getAuditTrail: () => of([]) } as any, { id: 'a' });
    const content = JSON.stringify({ attachments: [{ originalName: '證明.pdf', size: 1048576 }] });
    expect(component.getContentLabel(content, '新增附件')).toBe('證明.pdf（1.00 MiB）');
    expect(component.getContentLabel(content, '刪除附件')).toContain('證明.pdf');
  });

  it('keeps legacy structured content when attachments is not an array', () => {
    const component = new AttendanceHistoryComponent({ getAuditTrail: () => of([]) } as any, { id: '1' });
    const content = JSON.stringify({ attachments: null });
    expect(component.getContentLabel(content, '新增附件')).toBe(content);
  });
});

describe('AttendanceHistoryComponent 閱讀 Dialog 狀態', () => {
  it('載入失敗顯示錯誤，重試時先回到載入中並重新讀取', () => {
    const getAuditTrail = jasmine.createSpy().and.returnValues(
      throwError(() => new Error('offline')),
      of([{ id: 't1', action: 'create', actionBy: 'u1' }]),
    );
    const component = new AttendanceHistoryComponent({ getAuditTrail } as any, { id: 'a' });
    const states: any[] = [];
    component.state$.subscribe((state) => states.push(state));
    expect(states).toEqual([null, { items: [], error: true }]);
    component.reload();
    expect(getAuditTrail).toHaveBeenCalledTimes(2);
    expect(states.slice(2)).toEqual([
      null,
      { items: [{ id: 't1', action: 'create', actionBy: 'u1' }], error: false },
    ]);
  });
});

describe('AttendanceHistoryComponent 狀態變更內容', () => {
  const component = new AttendanceHistoryComponent({ getAuditTrail: () => of([]) } as any, { id: 'a' });

  it('只變更狀態時回傳狀態以 chip 呈現', () => {
    expect(component.statusChange('{"status":"approved"}')).toBe('approved');
  });

  it('其他內容、未知狀態或非 JSON 維持文字呈現', () => {
    expect(component.statusChange('{"status":"approved","hours":8}')).toBeNull();
    expect(component.statusChange('{"status":"unknown"}')).toBeNull();
    expect(component.statusChange('更新申請原因')).toBeNull();
    expect(component.statusChange(undefined)).toBeNull();
  });
});
