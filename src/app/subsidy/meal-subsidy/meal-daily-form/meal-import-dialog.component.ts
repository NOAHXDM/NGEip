import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
@Component({
  selector: 'app-meal-import-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `<h2 mat-dialog-title>匯入餐費資料</h2>
    <mat-dialog-content
      ><p>
        {{
          limited ? '每筆餐費上限 $150。' : '此匯入不限制餐費金額。'
        }}匯入會替換表單中的餐點，按儲存後才寫入。
      </p>
      <mat-form-field appearance="outline"
        ><mat-label>Google Sheet GID</mat-label
        ><input matInput [formControl]="gid" inputmode="numeric" /><mat-error
          >請輸入數字 GID</mat-error
        ></mat-form-field
      ></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>取消</button
      ><button
        mat-flat-button
        [mat-dialog-close]="gid.value"
        [disabled]="gid.invalid"
      >
        匯入
      </button></mat-dialog-actions
    >`,
  styles: [
    `
      mat-form-field {
        width: 100%;
      }
    `,
  ],
})
export class MealImportDialogComponent {
  readonly limited = inject<boolean>(MAT_DIALOG_DATA);
  readonly gid = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d+$/)],
  });
}
