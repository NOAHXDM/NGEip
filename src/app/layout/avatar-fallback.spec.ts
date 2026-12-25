import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { LayoutComponent } from './layout.component';
import { UserCardEasyComponent } from '../user-card-easy/user-card-easy.component';
import { User, UserService } from '../services/user.service';
import { NotificationService } from '../services/notification.service';
import { ClientPreferencesService } from '../services/client-preferences.service';

describe('Avatar fallback for incomplete profiles', () => {
  for (const name of [undefined, null, '']) {
    it(`renders layout and colleague avatars for name=${name}`, async () => {
      const user = { uid: 'nameless-user', email: 'test@example.test', role: 'user', name } as unknown as User;
      await TestBed.configureTestingModule({
        imports: [LayoutComponent, UserCardEasyComponent],
        providers: [provideRouter([]),
          { provide: UserService, useValue: { currentUser$: of(user), isAdmin$: of(false) } },
          { provide: NotificationService, useValue: { isMessagingSupported: async () => false } },
          { provide: ClientPreferencesService, useValue: {} },
        ],
      }).compileComponents();
      const layout = TestBed.createComponent(LayoutComponent);
      const card = TestBed.createComponent(UserCardEasyComponent);
      card.componentRef.setInput('user', user);
      layout.detectChanges();
      card.detectChanges();
      expect(layout.nativeElement.querySelector('.avatar').textContent.trim()).toBe('人');
      expect(card.nativeElement.querySelector('.avatar').textContent.trim()).toBe('人');
    });
  }
});
