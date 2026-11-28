import { SubsidyType } from '../../services/subsidy.service';
import { defaultDateLabel, getSubsidyRowActions } from './subsidy-list.component';

describe('getSubsidyRowActions（v11「⋯」選單權限）', () => {
  const pending = { status: 'pending', type: SubsidyType.Training } as const;
  const approvedLaptop = { status: 'approved', type: SubsidyType.Laptop } as const;
  const approvedOther = { status: 'approved', type: SubsidyType.HealthCheck } as const;
  const rejected = { status: 'rejected', type: SubsidyType.Laptop } as const;

  it('所有申請：只有管理員可對待審核編輯與核准／拒絕', () => {
    expect(getSubsidyRowActions(pending, 'all', true)).toEqual({
      history: true, installments: false, edit: true, decide: true,
    });
    expect(getSubsidyRowActions(pending, 'all', false)).toEqual({
      history: true, installments: false, edit: false, decide: false,
    });
  });

  it('已核准筆電才顯示分期記錄；已拒絕筆電不顯示', () => {
    expect(getSubsidyRowActions(approvedLaptop, 'all', false).installments).toBeTrue();
    expect(getSubsidyRowActions(approvedOther, 'all', true).installments).toBeFalse();
    expect(getSubsidyRowActions(rejected, 'mine', false).installments).toBeFalse();
  });

  it('我的申請：本人待審核可編輯但不可自行核准', () => {
    expect(getSubsidyRowActions(pending, 'mine', false)).toEqual({
      history: true, installments: false, edit: true, decide: false,
    });
    expect(getSubsidyRowActions(pending, 'mine', true).decide).toBeFalse();
    expect(getSubsidyRowActions(approvedOther, 'mine', false).edit).toBeFalse();
  });

  it('待審核分頁：管理員有完整審核操作，非管理員沒有', () => {
    expect(getSubsidyRowActions(pending, 'pending', true)).toEqual({
      history: true, installments: false, edit: true, decide: true,
    });
    expect(getSubsidyRowActions(pending, 'pending', false)).toEqual({
      history: true, installments: false, edit: false, decide: false,
    });
  });

  it('筆電分期未領完：固定為查看歷史與分期記錄', () => {
    expect(getSubsidyRowActions(approvedLaptop, 'outstanding', true)).toEqual({
      history: true, installments: true, edit: false, decide: false,
    });
  });
});

describe('defaultDateLabel（未選日期時的查詢範圍）', () => {
  it('所有申請預設本月，我的申請與待審核不限日期', () => {
    expect(defaultDateLabel(0)).toBe('本月');
    expect(defaultDateLabel(1)).toBe('不限日期');
    expect(defaultDateLabel(2)).toBe('不限日期');
  });
});
