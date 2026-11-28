import { SubsidyStatusPipe } from './subsidy-status.pipe';

describe('SubsidyStatusPipe', () => {
  it('以繁體中文顯示補助狀態', () => {
    const pipe = new SubsidyStatusPipe();
    expect(pipe.transform('pending')).toBe('待審核');
    expect(pipe.transform('approved')).toBe('已核准');
    expect(pipe.transform('rejected')).toBe('已拒絕');
    expect(pipe.transform('unknown' as never)).toBe('-');
  });
});
