import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Component, inject, signal } from '@angular/core';
import { FirebaseError } from '@angular/fire/app';
import {
  Auth,
  authState,
  createUserWithEmailAndPassword,
  User,
  signOut,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from '@angular/fire/auth';
import {
  FormGroup,
  FormControl,
  Validators,
  ReactiveFormsModule,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Firestore,
  setDoc,
  doc,
  collection,
  addDoc,
  serverTimestamp,
  Timestamp,
  getDocs,
  query,
  where,
  getDoc,
} from '@angular/fire/firestore';
import { Observable, from, take } from 'rxjs';

@Component({
  selector: 'app-codelab',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatTabsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './codelab.component.html',
  styleUrl: './codelab.component.scss',
})
export class CodelabComponent {
  readonly auth = inject(Auth);
  readonly authState$: Observable<User | null> = authState(this.auth);
  readonly loggedIn = signal<boolean>(false);
  registerForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
  });
  loginForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
  });
  forgotPasswordForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
  });
  // Firestore
  readonly firestore: Firestore = inject(Firestore);

  busy = false;
  feedback = '';
  failed = false;
  constructor() {
    this.authState$
      .pipe(takeUntilDestroyed())
      .subscribe((user) => this.loggedIn.set(!!user));
  }
  private async perform(action: () => Promise<unknown>, message: string) {
    if (this.busy) return;
    this.busy = true;
    this.feedback = '';
    this.failed = false;
    try {
      await action();
      this.feedback = message;
    } catch {
      this.failed = true;
      this.feedback = '操作未完成，請確認資料與連線後重試。';
    } finally {
      this.busy = false;
    }
  }
  register() {
    if (this.registerForm.invalid) return;
    const { email, password } = this.registerForm.getRawValue();
    return this.perform(async () => {
      const credential = await createUserWithEmailAndPassword(
        this.auth,
        email!,
        password!,
      );
      await setDoc(doc(this.firestore, 'users', credential.user.uid), {
        email: credential.user.email,
        role: 'user',
      });
    }, '帳號已建立。');
  }
  login() {
    if (this.loginForm.invalid) return;
    const { email, password } = this.loginForm.getRawValue();
    return this.perform(async () => {
      const credential = await signInWithEmailAndPassword(
        this.auth,
        email!,
        password!,
      );
      await addDoc(collection(this.firestore, 'loginLogs'), {
        uid: credential.user.uid,
        timestamp: serverTimestamp(),
      });
    }, '已登入。');
  }
  logout() {
    return this.perform(() => signOut(this.auth), '已登出。');
  }
  forgotPassword() {
    if (this.forgotPasswordForm.invalid) return;
    return this.perform(
      () =>
        sendPasswordResetEmail(this.auth, this.forgotPasswordForm.value.email!),
      '密碼重設郵件已送出，請查看信箱。',
    );
  }
}
