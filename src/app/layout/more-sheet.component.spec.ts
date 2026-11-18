import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MoreSheetComponent } from './more-sheet.component';

describe('MoreSheetComponent 手機更多功能', () => {
  function render(isAdmin: boolean) {
    TestBed.configureTestingModule({
      imports: [MoreSheetComponent],
      providers: [provideRouter([]), { provide: MAT_DIALOG_DATA, useValue: { isAdmin } }],
    });
    const fixture = TestBed.createComponent(MoreSheetComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('管理員看到系統、補助、個人三組，且不重複底部導覽的同仁', () => {
    const el = render(true);
    const titles = Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(titles).toEqual(['系統 · 僅管理員', '補助', '個人']);
    expect(el.textContent).not.toContain('同仁');
    expect(el.querySelector('[aria-label="關閉更多功能"]')).not.toBeNull();
  });

  it('一般同仁不顯示系統分組', () => {
    const el = render(false);
    expect(el.textContent).not.toContain('系統設定');
    expect(el.querySelector('.logout')?.textContent).toContain('登出');
  });
});
