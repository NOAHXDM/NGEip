import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MobileTableSortComponent } from './mobile-table-sort.component';

@Component({
  imports: [MobileTableSortComponent, MatSortModule, MatTableModule],
  template: `@for (source of sources; track $index) {
    <app-mobile-table-sort [source]="source" [sort]="tableSort" [options]="options" />
    <table mat-table [dataSource]="source" matSort #tableSort="matSort">
      <ng-container matColumnDef="amount">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>金額</th>
        <td mat-cell *matCellDef="let row">{{ row.amount }}</td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="['amount']"></tr>
      <tr mat-row *matRowDef="let row; columns: ['amount']"></tr>
    </table>
  }`,
})
class Host {
  options = [{ value: 'amount', label: '金額' }];
  sources = [new MatTableDataSource([{ amount: 20 }, { amount: 5 }]),
    new MatTableDataSource([{ amount: 30 }, { amount: 10 }])];
}

describe('Mobile table sorting', () => {
  it('sorts rendered rows independently, synchronizes headers, and reconnects replacement data', async () => {
    await TestBed.configureTestingModule({ imports: [Host, NoopAnimationsModule] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const controls = fixture.debugElement.queryAll(By.directive(MobileTableSortComponent));
    const first = controls[0].componentInstance as MobileTableSortComponent<{amount: number}>;
    const second = controls[1].componentInstance as MobileTableSortComponent<{amount: number}>;
    const rows = (index: number) => Array.from(fixture.nativeElement.querySelectorAll('table')[index].querySelectorAll('td')).map((cell: any) => cell.textContent.trim());
    first.change('amount', 'asc');
    second.change('amount', 'desc');
    fixture.detectChanges();
    expect(rows(0)).toEqual(['5', '20']);
    expect(rows(1)).toEqual(['30', '10']);
    fixture.nativeElement.querySelector('th').click();
    fixture.detectChanges();
    expect(first.sort.direction).toBe('desc');
    expect(rows(0)).toEqual(['20', '5']);
    fixture.componentInstance.sources[0] = new MatTableDataSource([{ amount: 2 }, { amount: 8 }]);
    fixture.detectChanges();
    expect(rows(0)).toEqual(['8', '2']);
    first.change('amount', '');
    fixture.detectChanges();
    expect(rows(0)).toEqual(['2', '8']);
    expect(rows(1)).toEqual(['30', '10']);
  });
});
