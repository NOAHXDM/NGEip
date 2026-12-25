import { AsyncPipe, DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  Inject,
  inject,
  Optional,
  signal,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  MatSnackBar,
  MatSnackBarModule,
  MatSnackBarVerticalPosition,
} from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTableDataSource } from '@angular/material/table';
import { MtxDatetimepickerModule } from '@ng-matero/extensions/datetimepicker';
import { provideDateFnsDatetimeAdapter } from '@ng-matero/extensions-date-fns-adapter';
import { Timestamp } from '@angular/fire/firestore';

import { startOfDay } from 'date-fns';
import { enUS } from 'date-fns/locale';
import {
  BehaviorSubject,
  catchError,
  concatMap,
  distinctUntilChanged,
  filter,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  take,
} from 'rxjs';

import { AnnualLeaveService } from '../services/annual-leave.service';
import { NotificationService } from '../services/notification.service';
import {
  normalizeTelegramUsername,
  TELEGRAM_USERNAME_PATTERN,
  User,
  UserService,
} from '../services/user.service';
import { findNicknameHolder, NICKNAME_HINT, nicknameFormatValidator } from '../services/nickname';
import { UserNamePipe } from '../pipes/user-name.pipe';
import { FirestoreTimestampPipe } from '../pipes/firestore-timestamp.pipe';
import { TimezoneService } from '../services/timezone.service';
import { StorageService } from '../services/storage.service';
import { SubsidyLimitService, UserSubsidyLimitStatus } from '../services/subsidy-limit.service';
import { SubsidyType } from '../services/subsidy.service';
import { openUserDetail } from '../user-detail/open-user-detail';
import { endorsedBy } from '../utils/remote-work-recommendation';
import { EndorsedState, RemoteEndorsedListComponent } from './remote-endorsed-list.component';
import { UserAttributeReportEmbedComponent } from '../evaluation/components/user-attribute-report-embed/user-attribute-report-embed.component';
import {
  changedFields,
  formatLeaveHours,
  ineligibleReasonLabel,
  limitDisplayName,
  limitRuleNote,
  notificationViewState,
  NotificationViewState,
  RecommenderOption,
  recommenderOptions,
} from './profile-view';

const PROFILE_KEYS = ['name', 'phone', 'birthday', 'telegramUsername', 'nickname', 'remoteWorkEligibility', 'remoteWorkRecommender'] as const;
const ADVANCED_KEYS = ['jobTitle', 'jobRank', 'role', 'startDate', 'exitDate'] as const;

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    AsyncPipe,
    DatePipe,
    DecimalPipe,
    UserNamePipe,
    FirestoreTimestampPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MatTabsModule,
    MtxDatetimepickerModule,
    UserAttributeReportEmbedComponent,
    RemoteEndorsedListComponent,
  ],
  providers: [
    provideDateFnsDatetimeAdapter({
      parse: {
        dateInput: 'yyyy-MM-dd',
        monthInput: 'MMMM',
        yearInput: 'yyyy',
        timeInput: 'HH:mm:ss',
        datetimeInput: 'yyyy-MM-dd HH:mm:ss',
      },
      display: {
        dateInput: 'yyyy-MM-dd',
        monthInput: 'MMMM',
        yearInput: 'yyyy',
        timeInput: 'HH:mm:ss',
        datetimeInput: 'yyyy-MM-dd HH:mm:ss',
        monthYearLabel: 'yyyy MMMM',
        dateA11yLabel: 'PP',
        monthYearA11yLabel: 'MMMM yyyy',
        popupHeaderDateLabel: 'MMM dd, EEE',
      },
    }),
    { provide: MAT_DATE_LOCALE, useValue: enUS },
  ],
  templateUrl: './user-profile.component.html',
  styleUrl: './user-profile.component.scss',
})
export class UserProfileComponent {
  protected readonly subsidyType = SubsidyType;
  profileForm = new FormGroup({
    birthday: new FormControl(''),
    name: new FormControl('', [Validators.required]),
    phone: new FormControl(''),
    remoteWorkEligibility: new FormControl('N/A'),
    remoteWorkRecommender: new FormControl<string[]>([]),
    telegramUsername: new FormControl('', [
      Validators.pattern(TELEGRAM_USERNAME_PATTERN),
    ]),
    nickname: new FormControl('', [nicknameFormatValidator()]),
    uid: new FormControl('', [Validators.required]),
    photoUrl: new FormControl(''),
  });
  advancedForm = new FormGroup({
    jobRank: new FormControl(''),
    jobTitle: new FormControl(''),
    role: new FormControl('user'),
    startDate: new FormControl(''),
    exitDate: new FormControl(''),
    uid: new FormControl('', [Validators.required]),
  });
  remainingLeaveHoursForm = new FormGroup({
    actionBy: new FormControl('', [Validators.required]),
    hours: new FormControl('', [Validators.required]),
    reason: new FormControl('', [
      Validators.required,
      Validators.maxLength(400),
    ]),
    uid: new FormControl('', [Validators.required]),
  });
  @ViewChild('confirmationDialog', { static: true })
  readonly confirmationDialogTemplate!: TemplateRef<any>;
  readonly remoteWorkEligibilityOptions = ['N/A', 'WFH2', 'WFH4.5'];
  readonly roleOptions = ['user', 'admin'];
  readonly isAdmin$: Observable<boolean>;
  readonly userList$: Observable<User[]>;
  readonly recommenderOptions$: Observable<RecommenderOption[]>;
  /** v14：反查「{受編輯者}推薦的同仁」；與表單無關，不影響草稿與修改計數。 */
  readonly endorsedState$: Observable<EndorsedState>;
  /** 受編輯者姓名（即時），用於管理員模式的第三人稱標題。 */
  readonly endorsedTargetName$: Observable<string>;
  /** 「重新載入」觸發：重新訂閱同仁清單，表單、推薦名單與特休紀錄一併恢復。 */
  private readonly usersReload$ = new BehaviorSubject<void>(undefined);
  /** 已由伺服器資料建立過基準的表單。 */
  private readonly formsWithBaseline = new WeakSet<FormGroup>();
  /**
   * 表單建立時的初始值。首次基準以「初始值＋伺服器值」組成，
   * 避免舊資料缺少的欄位（例如 telegramUsername）把草稿誤當成原值。
   */
  private readonly formDefaults = new WeakMap<FormGroup, Record<string, unknown>>([
    [this.profileForm, { ...this.profileForm.getRawValue() }],
    [this.advancedForm, { ...this.advancedForm.getRawValue() }],
  ]);
  /**
   * 可重試的同仁清單狀態。`list$` 首次失敗時錯誤在 switchMap 內攔下，外層不終止，
   * 因此重試後所有衍生資料流（含表單同步）都會重新取得資料。
   */
  private readonly usersState$: Observable<EndorsedState>; // ready 時 users 為完整同仁清單
  readonly remainingLeaveHours = signal(0);
  /** 編輯對象已離職：暱稱不佔用唯一保留，復職時才重新檢查。 */
  readonly targetResigned = signal(false);
  readonly leaveTransactionHistory$: Observable<MatTableDataSource<any>>;
  readonly subsidyLimitStatus$: Observable<UserSubsidyLimitStatus | null>;
  readonly startDateMissing$: Observable<boolean>;
  displayedColumns: string[] = ['date', 'hours', 'reason', 'actionBy'];
  myProfileMode = true;
  title = 'My Profile';
  readonly avatarUploading = signal(false);
  readonly notificationSupported = signal(false);
  readonly notificationPermission = signal<
    NotificationPermission | 'unsupported'
  >('unsupported');
  readonly notificationOptIn = signal(false);
  readonly savingProfile = signal(false);
  readonly savingAdvanced = signal(false);
  readonly savingLeave = signal(false);
  readonly formatLeaveHours = formatLeaveHours;
  readonly limitDisplayName = limitDisplayName;
  readonly ineligibleReasonLabel = ineligibleReasonLabel;
  readonly limitRuleNote = limitRuleNote;
  readonly nicknameHint = NICKNAME_HINT;
  /** 最近一次同仁清單，供暱稱重複的存檔前檢查（伺服器另作最終判定）。 */
  private latestUsers: User[] = [];
  readonly notificationStateLabel: Record<NotificationViewState, string> = {
    default: '尚未啟用',
    enabled: '已啟用',
    paused: '已停用',
    denied: '已封鎖',
    unsupported: '不支援',
  };
  /** 最後一次自資料庫載入或儲存成功的表單值，用於「已修改」判斷與取消變更。 */
  private profileSnapshot: Record<string, unknown> = {};
  private advancedSnapshot: Record<string, unknown> = {};
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificationService = inject(NotificationService);

  constructor(
    private userService: UserService,
    private annualLeaveService: AnnualLeaveService,
    private timezoneService: TimezoneService,
    private storageService: StorageService,
    private subsidyLimitService: SubsidyLimitService,
    private _dialog: MatDialog,
    private _snackBar: MatSnackBar,
    @Optional() @Inject(MAT_DIALOG_DATA) protected data: any
  ) {
    this.myProfileMode = !this.data;
    if (this.myProfileMode) {
      this.refreshNotificationState();
    }
    this.isAdmin$ = this.userService.isAdmin$;
    this.usersState$ = this.usersReload$.pipe(
      switchMap(() =>
        this.userService.list$.pipe(
          map((users): EndorsedState => ({ status: 'ready', users })),
          startWith<EndorsedState>({ status: 'loading' }),
          catchError(() => of<EndorsedState>({ status: 'error' }))
        )
      ),
      shareReplay({ bufferSize: 1, refCount: true })
    );
    const readyUsers$ = this.usersState$.pipe(
      filter((state): state is Extract<EndorsedState, { status: 'ready' }> => state.status === 'ready'),
      map((state) => state.users)
    );
    this.userList$ = readyUsers$.pipe(
      map((users) => {
        this.title = this.myProfileMode ? 'My Profile' : 'User Profile';
        this.latestUsers = users;
        const currentUser = users[0];
        const editUser: any = this.myProfileMode
          ? { ...currentUser }
          : { ...users.find((user) => user.uid == this.data.user.uid) };

        if (editUser.birthday) {
          editUser.birthday = this.timezoneService.convertDateByClientTimezone(
            editUser.birthday as Timestamp
          );
        }

        if (editUser.startDate) {
          editUser.startDate = this.timezoneService.convertDateByClientTimezone(
            editUser.startDate as Timestamp
          );
        }

        if (editUser.exitDate) {
          editUser.exitDate = this.timezoneService.convertDateByClientTimezone(
            editUser.exitDate as Timestamp
          );
        }

        // 使用者正在編輯時不以即時資料覆蓋輸入；未修改才同步並更新基準值。
        // 首次載入前（例如載入失敗後）已輸入的草稿，仍需在首次成功時建立完整基準。
        const profileSnapshot = this.syncFormWithServer(this.profileForm, editUser);
        if (profileSnapshot) this.profileSnapshot = profileSnapshot;
        const advancedSnapshot = this.syncFormWithServer(this.advancedForm, editUser);
        if (advancedSnapshot) this.advancedSnapshot = advancedSnapshot;
        // Update remainingLeaveHours
        this.remainingLeaveHours.set(editUser.remainingLeaveHours);
        this.targetResigned.set(!!editUser.exitDate);
        // Set uid for remainingLeaveHoursForm
        this.remainingLeaveHoursForm.get('uid')?.setValue(editUser.uid);
        // Set actionBy for leave transaction
        this.remainingLeaveHoursForm
          .get('actionBy')
          ?.setValue(currentUser.uid!);
        return users;
      })
    );

    // 推薦人選單是 userList$ 在模板中唯一的訂閱，需由其衍生以保留表單同步的副作用。
    this.recommenderOptions$ = this.userList$.pipe(
      map((users) => this.buildRecommenderOptions(users))
    );

    // 由同一份可重試狀態推導，不經 userList$ 的表單同步副作用，也不另開 Firestore 查詢；
    // 其他同仁變更推薦人時會隨 list$ 即時更新。
    this.endorsedState$ = this.usersState$.pipe(
      map((state): EndorsedState =>
        state.status === 'ready'
          ? { status: 'ready', users: endorsedBy(state.users, this.endorsedTargetUid(state.users)) }
          : state
      )
    );
    this.endorsedTargetName$ = readyUsers$.pipe(
      map((users) => {
        const uid = this.endorsedTargetUid(users);
        return users.find((user) => user.uid === uid)?.name ?? this.data?.user?.name ?? '';
      }),
      startWith(this.data?.user?.name ?? '')
    );

    this.leaveTransactionHistory$ = readyUsers$.pipe(
      map((users) => (this.myProfileMode ? users[0].uid : this.data.user.uid)),
      distinctUntilChanged(),
      switchMap((uid) => this.userService.leaveTransactionHistory(uid)),
      map((data) => new MatTableDataSource(data))
    );

    const subsidyTargetUser$ = readyUsers$.pipe(
      map((users) =>
        this.myProfileMode
          ? users[0]
          : users.find((u) => u.uid === this.data.user.uid)
      )
    );
    this.startDateMissing$ = subsidyTargetUser$.pipe(
      map((targetUser) => !targetUser?.startDate)
    );
    this.subsidyLimitStatus$ = subsidyTargetUser$.pipe(
      switchMap((targetUser) => {
        if (!targetUser?.startDate) {
          return of(null);
        }

        return this.subsidyLimitService.getUserSubsidyLimitStatus(
          targetUser.uid!,
          targetUser.startDate as Timestamp
        );
      })
    );
  }

  /**
   * 以伺服器資料同步表單，回傳新的基準值；不需更新基準時回傳 null。
   * - 未修改：整份套用伺服器值。
   * - 已修改且已有基準：保留草稿，不覆蓋（即時更新不打斷編輯）。
   * - 已修改但尚未有基準（首筆資料前就輸入，例如載入失敗後）：以「初始值＋伺服器值」建立完整基準
   *   （含必填的 UID；伺服器缺少的欄位取初始值），再還原使用者改過的欄位，保留草稿與「已修改」計數。
   */
  private syncFormWithServer(form: FormGroup, editUser: Record<string, unknown>): Record<string, unknown> | null {
    const hadBaseline = this.formsWithBaseline.has(form);
    this.formsWithBaseline.add(form);
    if (!form.dirty) {
      form.patchValue(editUser);
      form.markAsPristine();
      return { ...form.getRawValue() };
    }
    if (hadBaseline) return null;

    const drafts = Object.entries(form.controls)
      .filter(([, control]) => control.dirty)
      .map(([key, control]) => [key, control.value] as const);
    // 先回到初始值再套伺服器值：伺服器缺少的欄位以初始值為基準，而非使用者的草稿。
    form.reset(this.formDefaults.get(form));
    form.patchValue(editUser);
    const snapshot = { ...form.getRawValue() };
    for (const [key, value] of drafts) {
      const control = form.get(key)!;
      control.setValue(value);
      control.markAsDirty();
    }
    return snapshot;
  }

  changedProfileFields(): string[] {
    return changedFields(this.profileForm.getRawValue(), this.profileSnapshot, PROFILE_KEYS);
  }

  changedAdvancedFields(): string[] {
    return changedFields(this.advancedForm.getRawValue(), this.advancedSnapshot, ADVANCED_KEYS);
  }

  /** 以受編輯者已儲存的推薦人為基準，避免使用者取消勾選離職者後該選項立即消失。 */
  buildRecommenderOptions(users: User[]): RecommenderOption[] {
    const target = this.myProfileMode
      ? users[0]
      : users.find((user) => user.uid === this.data?.user?.uid);
    return recommenderOptions(users, target?.uid, target?.remoteWorkRecommender);
  }

  /** 個人資料模式為目前使用者（list$ 第一筆）；管理員編輯為受編輯者。 */
  endorsedTargetUid(users: readonly User[]): string | undefined {
    return this.myProfileMode ? users[0]?.uid : this.data?.user?.uid;
  }

  /** 重新訂閱同仁清單；表單與推薦名單共用同一來源，一併恢復。 */
  reloadUsers() {
    this.usersReload$.next();
  }

  /** 與同仁清單同一入口；Dialog 關閉後 MatDialog 會把焦點還給觸發的列。 */
  openEndorsedUser(user: User) {
    openUserDetail(this._dialog, this._snackBar, user);
  }

  resetProfile() {
    this.profileForm.reset(this.profileSnapshot as never);
  }

  resetAdvanced() {
    this.advancedForm.reset(this.advancedSnapshot as never);
  }

  identityMeta(): string {
    const { jobTitle, jobRank, startDate } = this.advancedForm.getRawValue() as Record<string, unknown>;
    const parts = [[jobTitle, jobRank].filter(Boolean).join(' · ')];
    const start = startDate as unknown as Date | null;
    if (start instanceof Date && !isNaN(start.getTime())) {
      const pad = (n: number) => String(n).padStart(2, '0');
      parts.push(`到職 ${start.getFullYear()}/${pad(start.getMonth() + 1)}/${pad(start.getDate())}`);
    }
    return parts.filter(Boolean).join(' · ');
  }

  notificationState(): NotificationViewState {
    return notificationViewState(this.notificationSupported(), this.notificationPermission(), this.notificationOptIn());
  }

  normalFieldsUpdate() {
    if (this.savingProfile()) return;
    const raw = this.profileForm.getRawValue();
    const nicknameControl = this.profileForm.get('nickname')!;
    const holder = findNicknameHolder(this.latestUsers, raw.nickname, raw.uid);
    if (holder) {
      nicknameControl.setErrors({ nicknameTaken: holder.name || '其他同仁' });
      nicknameControl.markAsTouched();
      this.openSnackBar(`暱稱已由 ${holder.name || '其他同仁'} 使用，請換一個`);
      return;
    }
    if (nicknameControl.invalid) {
      nicknameControl.markAsTouched();
      return;
    }
    const data: any = { ...raw };
    data.telegramUsername = normalizeTelegramUsername(data.telegramUsername);
    data.nickname = (data.nickname ?? '').trim();
    if (data.birthday) {
      data.birthday = this.timezoneService.convertTimestampByClientTimezone(
        startOfDay(data.birthday)
      );
    }

    this.savingProfile.set(true);
    this.userService
      .updateUser(data)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.savingProfile.set(false);
          const saved = { ...raw, nickname: data.nickname };
          this.profileForm.get('nickname')?.setValue(data.nickname);
          this.profileSnapshot = saved;
          this.profileForm.markAsPristine();
          this.openSnackBar('個人資料已儲存');
        },
        // 失敗時保留輸入，讓使用者可直接重試；暱稱重複／格式錯誤標在欄位上
        error: (error) => {
          this.savingProfile.set(false);
          const reason = profileErrorReason(error);
          if (reason === 'NICKNAME_TAKEN') {
            const who = /由 (.+?) 使用/.exec(String(error?.message ?? ''))?.[1] ?? '其他同仁';
            nicknameControl.setErrors({ nicknameTaken: who });
            nicknameControl.markAsTouched();
            this.openSnackBar(`暱稱已由 ${who} 使用，請換一個`);
          } else if (reason === 'INVALID_NICKNAME') {
            nicknameControl.setErrors({ nicknameFormat: true });
            nicknameControl.markAsTouched();
            this.openSnackBar('暱稱格式不正確');
          } else {
            this.openSnackBar('儲存失敗，請稍後再試');
          }
        },
      });
  }

  advancedFieldsUpdate() {
    if (this.savingAdvanced()) return;
    const raw = this.advancedForm.getRawValue();
    const data: any = { ...raw };
    if (data.startDate) {
      data.startDate = this.timezoneService.convertTimestampByClientTimezone(
        startOfDay(data.startDate)
      );
    }
    if (data.exitDate) {
      data.exitDate = this.timezoneService.convertTimestampByClientTimezone(
        startOfDay(data.exitDate)
      );
    }

    this.savingAdvanced.set(true);
    this.userService
      .updateUserAdvanced(data)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.savingAdvanced.set(false);
          this.advancedSnapshot = { ...raw };
          this.advancedForm.markAsPristine();
          this.openSnackBar('進階資料已儲存');
        },
        error: (error) => {
          this.savingAdvanced.set(false);
          if (profileErrorReason(error) === 'REHIRE_NICKNAME_TAKEN') {
            const who = /由 (.+?) 使用/.exec(String(error?.message ?? ''))?.[1] ?? '其他同仁';
            this.openSnackBar(`無法復職：此同仁的暱稱已由 ${who} 使用，請先修改或清空暱稱`);
          } else {
            this.openSnackBar('儲存失敗，請稍後再試');
          }
        },
      });
  }

  openSnackBar(
    message: string,
    verticalPosition: MatSnackBarVerticalPosition = 'top'
  ) {
    this._snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: verticalPosition,
      duration: 5000,
    });
  }

  leaveTransaction() {
    if (this.savingLeave()) return;
    const data: any = this.remainingLeaveHoursForm.value;

    this.savingLeave.set(true);
    this.userService
      .updateRemainingLeaveHours(data)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.savingLeave.set(false);
          this.remainingLeaveHoursForm.get('hours')?.reset();
          this.remainingLeaveHoursForm.get('reason')?.reset();
          this.openSnackBar('特休異動已新增', 'bottom');
        },
        error: () => {
          this.savingLeave.set(false);
          this.openSnackBar('新增失敗，請稍後再試', 'bottom');
        },
      });
  }

  settlement() {
    const startDate: Date = this.advancedForm.get('startDate')?.getRawValue();
    const leaveDaysAndYearsCompleted =
      this.annualLeaveService.calculateLeaveDaysAndYearsCompleted(startDate);
    const { yearCompleted, leaveDays } = leaveDaysAndYearsCompleted;
    if (leaveDays == 0) {
      this.openSnackBar('目前沒有可結算的特休時數。');
      return;
    }

    const reasonIdentity =
      this.annualLeaveService.reasonIdentity(yearCompleted);

    this.leaveTransactionHistory$
      .pipe(
        take(1),
        concatMap((matTableDataSource) => {
          const existed = matTableDataSource.data.some(
            (val) => val.reason == reasonIdentity
          );

          if (existed)
            throw new Error(
              '此年度特休已結算過，無需重複結算。'
            );

          const dialogRef = this._dialog.open(this.confirmationDialogTemplate, {
            data: { yearCompleted, leaveDays },
          });

          return dialogRef.afterClosed();
        }),
        concatMap((manual) => {
          if (!manual) throw new Error();

          let formValue: any = this.remainingLeaveHoursForm.value;
          formValue.hours = leaveDays * 8;
          formValue.reason = reasonIdentity;
          return this.userService.updateRemainingLeaveHours(formValue);
        })
      )
      .subscribe({
        next: () => {
          this.openSnackBar('年度特休已結算');
        },
        error: (err) => {
          if (err.message) this.openSnackBar(err.message);
        },
      });
  }

  onAvatarSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // 允許再次選同一檔案觸發 change
    input.value = '';
    if (!file) {
      return;
    }

    const uid = this.profileForm.get('uid')?.value;
    if (!uid) {
      this.openSnackBar('無法取得使用者資訊，請重新整理後再試');
      return;
    }

    this.avatarUploading.set(true);
    // 以 switchMap 串接「上傳 → 寫入 photoUrl」，避免巢狀 subscribe；
    // takeUntilDestroyed 確保元件銷毀後自動取消，不對已銷毀元件寫入。
    this.storageService
      .uploadAvatar(uid, file)
      .pipe(
        switchMap((downloadUrl) => {
          const userData = { uid, photoUrl: downloadUrl } as User;
          // 寫入成功後才回傳 downloadUrl 供更新表單，避免 Firestore 寫入失敗時
          // 表單已顯示新 URL 但資料庫未更新的狀態不一致。
          return this.userService
            .updateUserPhotoUrl(userData)
            .pipe(map(() => downloadUrl));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (downloadUrl) => {
          this.profileForm.get('photoUrl')?.setValue(downloadUrl);
          // 頭像已直接寫入資料庫，同步更新基準值，避免「取消變更」把頭像還原成舊圖。
          this.profileSnapshot = { ...this.profileSnapshot, photoUrl: downloadUrl };
          this.avatarUploading.set(false);
          this.openSnackBar('頭像更新成功');
        },
        // 固定顯示友善訊息，避免將 Firebase 內部錯誤（如 bucket 路徑）洩漏給使用者；
        // 原始錯誤改以 console.error 記錄供除錯。
        error: (err) => {
          console.error('[UserProfile] avatar pipeline error:', err);
          this.avatarUploading.set(false);
          this.openSnackBar('頭像上傳失敗，請稍後再試');
        },
      });
  }

  getProgressPercentage(used: number, total: number): number {
    return total > 0 ? (used / total) * 100 : 0;
  }


  async refreshNotificationState() {
    this.notificationSupported.set(
      await this.notificationService.isMessagingSupported()
    );
    this.notificationPermission.set(
      this.notificationService.getPermissionState()
    );
    this.notificationOptIn.set(this.notificationService.isOptedIn());
  }

  async enableNotifications() {
    const enabled = await this.notificationService.enableNotifications();
    await this.refreshNotificationState();
    this.openSnackBar(enabled ? '推播通知已啟用' : '推播通知啟用失敗或遭拒絕');
  }

  async disableNotifications() {
    await this.notificationService.disableNotifications();
    await this.refreshNotificationState();
    this.openSnackBar('已停用此裝置的推播通知');
  }

}

/** callable 錯誤的 `details.reason`（例如 NICKNAME_TAKEN）。 */
export function profileErrorReason(error: unknown): string | undefined {
  const reason = (error as { details?: { reason?: unknown } } | null)?.details?.reason;
  return typeof reason === 'string' ? reason : undefined;
}
