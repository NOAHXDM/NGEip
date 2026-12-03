import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { User, UserService, telegramProfileUrl } from '../services/user.service';
import { FirestoreTimestampPipe } from '../pipes/firestore-timestamp.pipe';
import { map } from 'rxjs';
import { indexUsers, recommenderLabels } from '../utils/remote-work-recommendation';
/** 詳情 Dialog 以此值關閉時，代表管理員要求進入編輯。 */
export const USER_DETAIL_EDIT = 'edit';

@Component({
  selector: 'app-user-detail',
  standalone: true,
  imports: [
    AsyncPipe,
    MatDialogModule,
    MatButtonModule,
    FirestoreTimestampPipe,
  ],
  template: `<h2 mat-dialog-title>{{ user.name }}</h2>
    <mat-dialog-content
      >@if (user.exitDate) { <p class="app-status">已離職 · {{ $any(user.exitDate) | firestoreTimestamp: 'yyyy/MM/dd' }}</p> }<dl>
        <dt>職稱／職級</dt>
        <dd>{{ user.jobTitle }} · {{ user.jobRank }}</dd>
        <dt>入職日期</dt>
        <dd>{{ $any(user.startDate) | firestoreTimestamp: 'yyyy-MM-dd' }}</dd>
        <dt>剩餘特休</dt>
        <dd>{{ user.remainingLeaveHours }} 小時</dd>
        <dt>遠距資格</dt>
        <dd>{{ user.remoteWorkEligibility }}</dd>
        <dt>推薦人</dt>
        <dd class="recommenders">
          @for (label of recommenderLabels$ | async; track label.uid) {
            <span [class.self]="label.self" [class.resigned]="label.resigned && !label.self">{{ label.text }}</span
            >{{ $last ? '' : '、' }}
          } @empty {
            <span class="resigned">未設定推薦人</span>
          }
        </dd>
        @if (!user.exitDate) {
          <dt>電子郵件</dt>
          <dd>
            <a [href]="'mailto:' + user.email">{{ user.email }}</a>
          </dd>
          <dt>電話</dt>
          <dd>{{ user.phone || '未填寫' }}</dd>
          @if (telegramUrl(user.telegramUsername); as url) {
            <dt>Telegram</dt>
            <dd>
              <a [href]="url" target="_blank" rel="noopener noreferrer"
                >聯繫 {{ user.name }}</a
              >
            </dd>
          }
          <dt>生日</dt>
          <dd>{{ $any(user.birthday) | firestoreTimestamp: 'yyyy-MM-dd' }}</dd>
        } @else {
          <dt>聯絡資訊／生日</dt>
          <dd>已離職，資訊不顯示</dd>
          <dt>離職日期</dt>
          <dd>{{ $any(user.exitDate) | firestoreTimestamp: 'yyyy-MM-dd' }}</dd>
        }
      </dl></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>關閉</button>
      @if (isAdmin$ | async) { <button mat-flat-button [mat-dialog-close]="editResult">編輯資料</button> }</mat-dialog-actions
    >`,
  styles: [
    `
      dl {
        display: grid;
        grid-template-columns: 120px minmax(0, 1fr);
        gap: 20px;
      }
      dt {
        color: var(--app-secondary);
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .recommenders .self {
        font-weight: 700;
      }
      .recommenders .resigned {
        color: var(--app-secondary);
      }
    `,
  ],
})
export class UserDetailComponent {
  readonly user = inject<User>(MAT_DIALOG_DATA);
  private readonly userService = inject(UserService);
  readonly isAdmin$ = this.userService.isAdmin$;
  /** 推薦人標示「（我）」「（已離職）」；`list$` 第一筆固定是目前使用者。 */
  readonly recommenderLabels$ = this.userService.list$.pipe(
    map((users) => recommenderLabels(this.user, indexUsers(users), users[0]?.uid)),
  );
  readonly telegramUrl = telegramProfileUrl;
  readonly editResult = USER_DETAIL_EDIT;
}
