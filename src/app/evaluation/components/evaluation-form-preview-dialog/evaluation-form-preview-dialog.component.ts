import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';
import { EvaluationForm } from '../../models/evaluation.models';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { QUESTIONS } from '../evaluation-form-questions/evaluation-form-questions.component';

export interface EvaluationFormPreviewData {
  cycleId: string;
  evaluateeUid: string;
  evaluateeName: string;
  cycleName: string;
}

@Component({
  selector: 'app-evaluation-form-preview-dialog',
  standalone: true,
  imports: [DatePipe, MatDialogModule, MatButtonModule, MatProgressSpinnerModule],
  template: `
    <h2 mat-dialog-title>已提交的考評內容</h2>
    <mat-dialog-content [attr.aria-busy]="loading()">
      <p class="context">{{ data.evaluateeName }} · {{ data.cycleName }}</p>
      @if (loading()) {
        <div class="state" role="status">
          <mat-spinner diameter="32" aria-label="載入考評內容" />
          <p>載入考評內容中…</p>
        </div>
      } @else if (error()) {
        <div class="state" role="alert">
          <p>{{ error() }}</p>
          <button mat-stroked-button (click)="load()">重新載入</button>
        </div>
      } @else if (form(); as submitted) {
        <p class="context">提交時間：{{ submitted.submittedAt.toDate() | date:'yyyy/MM/dd HH:mm' }} · 唯讀</p>
        @for (question of questions; track question.key) {
          <section class="question">
            <h3>Q{{ question.index }} · {{ question.text }}</h3>
            <p class="score">分數：{{ submitted.scores[question.key] }} / 10</p>
            <p class="answer">{{ submitted.feedbacks[question.key] || '（無補充說明）' }}</p>
          </section>
        }
        <section class="question">
          <h3>整體評語</h3>
          <p class="answer">{{ submitted.overallComment || '（無整體評語）' }}</p>
        </section>
      } @else {
        <p class="state" role="status">找不到已提交的考評內容。</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>關閉</button>
    </mat-dialog-actions>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; min-height: 0; }
    mat-dialog-content { color: var(--mat-sys-on-surface); }
    .context { color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .state { display: flex; flex-direction: column; align-items: center; padding: 24px 0; text-align: center; }
    .question { padding: 16px 0; border-top: 1px solid var(--mat-sys-outline-variant); }
    h3 { margin: 0; font-size: 1rem; line-height: 1.6; }
    .score { color: var(--mat-sys-primary); font-weight: 600; margin: 8px 0; }
    .answer { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; margin: 8px 0 0; }
  `],
})
export class EvaluationFormPreviewDialogComponent implements OnInit {
  readonly data = inject<EvaluationFormPreviewData>(MAT_DIALOG_DATA);
  private readonly formService = inject(EvaluationFormService);
  readonly questions = QUESTIONS;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly form = signal<EvaluationForm | null>(null);

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.form.set(null);
    try {
      this.form.set(await firstValueFrom(
        this.formService.getMyForm(this.data.cycleId, this.data.evaluateeUid),
      ));
    } catch {
      this.error.set('載入考評內容失敗，請稍後重試。');
    } finally {
      this.loading.set(false);
    }
  }
}
