import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { User } from '../services/user.service';
import { hasRemoteEligibility, isResigned } from '../utils/remote-work-recommendation';

/** 「推薦的同仁」區塊的資料狀態；由個人資料元件自 `UserService.list$` 推導。 */
export type EndorsedState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; users: User[] };

let nextId = 0;

/**
 * v14「我推薦的同仁」／「{姓名}推薦的同仁」唯讀清單。
 * - self：個人資料，整列可點擊開啟該同仁詳情。
 * - admin：管理員編輯同仁 Dialog，只呈現、不可點擊（避免 Dialog 疊層中斷未儲存修改）。
 * 不含任何表單控制項，不計入「已修改 N 個欄位」。
 */
@Component({
  selector: 'app-remote-endorsed-list',
  standalone: true,
  imports: [NgTemplateOutlet, MatButtonModule, MatIconModule],
  template: `
    <section class="endorsed" [attr.aria-labelledby]="headingId" [attr.aria-busy]="state().status === 'loading'">
      <div class="endorsed-head">
        <h4 [id]="headingId">
          {{ heading() }}@if (count() > 0) {<span class="count"> · {{ count() }} 人</span>}
        </h4>
        <span class="readonly"><mat-icon aria-hidden="true">lock</mat-icon>唯讀</span>
      </div>
      <p class="endorsed-desc">{{ description() }}</p>

      @switch (state().status) {
        @case ('loading') {
          <div class="endorsed-list skeleton" role="status" aria-label="推薦名單載入中">
            @for (i of [0, 1]; track i) {
              <div class="endorsed-row" aria-hidden="true">
                <span class="avatar"></span><span class="bar"></span>
              </div>
            }
          </div>
        }
        @case ('error') {
          <div class="endorsed-error" role="alert">
            <span>暫時無法載入推薦名單</span>
            <button mat-button type="button" class="tonal" (click)="retry.emit()">重新載入</button>
          </div>
        }
        @default {
          @if (users().length === 0) {
            <div class="endorsed-empty" role="status">
              <mat-icon aria-hidden="true">group_off</mat-icon>
              <span>{{ emptyText() }}</span>
            </div>
          } @else {
            <ul class="endorsed-list" [class.interactive]="mode() === 'self'" [class.static]="mode() === 'admin'">
              @for (user of users(); track user.uid) {
                <li>
                  @if (mode() === 'self') {
                    <button
                      type="button"
                      class="endorsed-row"
                      [class.resigned]="resigned(user)"
                      [attr.aria-label]="'查看' + user.name + '的資料' + (resigned(user) ? '（已離職）' : '')"
                      (click)="openUser.emit(user)"
                    >
                      <ng-container *ngTemplateOutlet="row; context: { $implicit: user }" />
                      <mat-icon class="chevron" aria-hidden="true">chevron_right</mat-icon>
                    </button>
                  } @else {
                    <div class="endorsed-row" [class.resigned]="resigned(user)">
                      <ng-container *ngTemplateOutlet="row; context: { $implicit: user }" />
                    </div>
                  }
                </li>
              }
            </ul>
          }
        }
      }
    </section>

    <ng-template #row let-user>
      @if (user.photoUrl) {
        <img class="avatar" loading="lazy" [src]="user.photoUrl" alt="" />
      } @else {
        <span class="avatar" aria-hidden="true">{{ (user.name || '').slice(0, 1) || '人' }}</span>
      }
      <span class="who">
        <strong>{{ user.name }}</strong>
        <span class="meta"
          >{{ user.jobTitle || '—' }} · {{ user.jobRank || '—' }}@if (resigned(user)) {<span class="exit-tag">已離職</span>}</span
        >
      </span>
      @if (eligible(user.remoteWorkEligibility)) {
        <span class="eligibility-tag">{{ user.remoteWorkEligibility }}</span>
      } @else {
        <span class="eligibility-na">N/A</span>
      }
    </ng-template>
  `,
  styleUrl: './remote-endorsed-list.component.scss',
})
export class RemoteEndorsedListComponent {
  readonly state = input.required<EndorsedState>();
  readonly mode = input<'self' | 'admin'>('self');
  /** admin 模式的受編輯者姓名，用於第三人稱標題與說明。 */
  readonly targetName = input('');
  readonly openUser = output<User>();
  readonly retry = output<void>();

  readonly headingId = `endorsed-heading-${nextId++}`;
  readonly eligible = hasRemoteEligibility;
  readonly resigned = (user: User) => isResigned(user);

  readonly users = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.users : [];
  });
  readonly count = computed(() => this.users().length);

  readonly heading = computed(() => (this.mode() === 'self' ? '我推薦的同仁' : `${this.targetName() || '同仁'}推薦的同仁`));
  readonly description = computed(() =>
    this.mode() === 'self'
      ? '同仁在自己的個人資料把你選為「遠距工作推薦人」後會列在這裡；名單由對方維護，這裡無法新增或移除。'
      : `同仁在自己的個人資料把${this.targetName() || '這位同仁'}選為遠距工作推薦人後會列在這裡；名單由對方維護，這裡無法新增或移除。`,
  );
  readonly emptyText = computed(() =>
    this.mode() === 'self'
      ? '目前沒有同仁把你選為遠距工作推薦人'
      : `目前沒有同仁把${this.targetName() || '這位同仁'}選為遠距工作推薦人`,
  );
}
