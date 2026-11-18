import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

export interface MoreSheetData {
  isAdmin: boolean;
}

interface MoreLink {
  label: string;
  icon: string;
  link: string;
}

/**
 * v10 手機「更多功能」底部面板：依系統（僅管理員）、補助、個人分組，右上 ✕ 關閉。
 * 底部導覽已有出勤與同仁，因此不重複列出。
 */
@Component({
  selector: 'app-more-sheet',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatIconModule, RouterLink],
  template: `<div class="sheet-header">
      <h2 mat-dialog-title>更多功能</h2>
      <button mat-icon-button mat-dialog-close aria-label="關閉更多功能">
        <mat-icon>close</mat-icon>
      </button>
    </div>
    <mat-dialog-content>
      @for (group of groups; track group.title) {
        <section [attr.aria-labelledby]="'more-' + $index">
          <h3 [id]="'more-' + $index">{{ group.title }}</h3>
          <ul>
            @for (item of group.items; track item.link) {
              <li>
                <a [routerLink]="item.link" mat-dialog-close
                  ><mat-icon aria-hidden="true">{{ item.icon }}</mat-icon
                  >{{ item.label }}</a
                >
              </li>
            }
          </ul>
        </section>
      }
      <button class="logout" type="button" [mat-dialog-close]="'logout'">
        <mat-icon aria-hidden="true">logout</mat-icon>登出
      </button>
    </mat-dialog-content>`,
  styles: [
    `
      .sheet-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-right: 12px;
      }
      section + section {
        margin-top: 16px;
      }
      h3 {
        margin: 0 0 8px;
        font-size: 14px;
        font-weight: 600;
        color: var(--app-secondary);
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 4px;
      }
      a,
      .logout {
        display: flex;
        align-items: center;
        gap: 16px;
        min-height: 48px;
        padding: 0 16px;
        border: 0;
        border-radius: 16px;
        width: 100%;
        font: inherit;
        color: var(--app-text);
        background: transparent;
        text-decoration: none;
        cursor: pointer;
      }
      a:hover,
      .logout:hover {
        background: var(--app-background);
      }
      mat-icon {
        color: var(--app-secondary);
      }
      .logout {
        margin-top: 16px;
        border-top: 1px solid var(--app-divider);
        border-radius: 0;
        padding-top: 8px;
        min-height: 56px;
      }
    `,
  ],
})
export class MoreSheetComponent {
  readonly data = inject<MoreSheetData>(MAT_DIALOG_DATA);
  readonly groups: { title: string; items: MoreLink[] }[] = [
    ...(this.data.isAdmin
      ? [
          {
            title: '系統 · 僅管理員',
            items: [
              { label: '系統設定', icon: 'settings', link: '/SystemConfig' },
              { label: '考評週期管理', icon: 'manage_history', link: '/evaluation/admin/cycles' },
              { label: '考評總覽', icon: 'dashboard', link: '/evaluation/admin/overview' },
            ],
          },
        ]
      : []),
    {
      title: '補助',
      items: [
        { label: '補助申請', icon: 'request_quote', link: '/Subsidy/List' },
        { label: '餐費補助', icon: 'restaurant', link: '/Subsidy/Meals' },
        { label: '補助統計', icon: 'bar_chart', link: '/Subsidy/Stats' },
      ],
    },
    {
      title: '個人',
      items: [
        { label: '個人資料', icon: 'account_circle', link: '/MyProfile' },
        { label: '我的考評任務', icon: 'assignment', link: '/evaluation/tasks' },
        { label: '我的屬性報告', icon: 'insights', link: '/evaluation/my-report' },
      ],
    },
  ];
}
