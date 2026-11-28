import { Component, Input, OnChanges } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, SortDirection } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';

@Component({
  selector: 'app-mobile-table-sort',
  standalone: true,
  imports: [MatFormFieldModule, MatSelectModule],
  template: `
    <mat-form-field appearance="outline">
      <mat-label>排序欄位</mat-label>
      <mat-select [value]="sort.active" (selectionChange)="change($event.value, sort.direction || 'asc')">
        @for (option of options; track option.value) {
          <mat-option [value]="option.value">{{ option.label }}</mat-option>
        }
      </mat-select>
    </mat-form-field>
    <mat-form-field appearance="outline">
      <mat-label>排序方向</mat-label>
      <mat-select [value]="sort.direction" [disabled]="!sort.active" (selectionChange)="change(sort.active, $event.value)">
        <mat-option value="asc">由小到大</mat-option>
        <mat-option value="desc">由大到小</mat-option>
        <mat-option value="">原始順序</mat-option>
      </mat-select>
    </mat-form-field>
  `,
  styles: [`
    :host { display: none; }
    @media (max-width: 767px) {
      :host { display: flex; flex-wrap: wrap; gap: 12px; padding-top: 16px; }
      mat-form-field { flex: 1 1 130px; min-width: 0; }
    }
  `],
})
export class MobileTableSortComponent<T> implements OnChanges {
  @Input({ required: true }) source!: MatTableDataSource<T>;
  @Input({ required: true }) sort!: MatSort;
  @Input({ required: true }) options!: readonly { value: string; label: string }[];

  ngOnChanges() {
    // 每個頁籤使用自己的表格排序器；非同步換資料後也重新連接。
    this.source.sort = this.sort;
  }

  change(active: string, direction: SortDirection) {
    this.sort.active = active;
    this.sort.direction = direction;
    this.sort.sortChange.emit({ active, direction });
  }
}
