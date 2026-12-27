import { routes } from './app.routes';
import { adminGuard } from './guards/admin.guard';
import { DutyMonthlyComponent } from './duty/duty-monthly.component';
import { HomeComponent } from './home/home.component';
import { LayoutComponent } from './layout/layout.component';
import { SystemConfigComponent } from './system-config/system-config.component';
import { UserListComponent } from './user-list/user-list.component';
import { UserProfileComponent } from './user-profile/user-profile.component';

it('不提供自行註冊頁', () => {
  expect(routes.map((route) => route.path)).toEqual(['', 'Login']);
});

describe('主版面路由', () => {
  const children = routes.find((route) => route.component === LayoutComponent)?.children;

  for (const [path, component] of [
    ['', HomeComponent],
    ['MyProfile', UserProfileComponent],
    ['Duty', DutyMonthlyComponent],
    ['SystemConfig', SystemConfigComponent],
    ['Users', UserListComponent],
  ] as const) {
    it(`/${path} 延遲載入對應元件`, async () => {
      const route = children?.find((child) => child.path === path);
      expect(route?.component).toBeUndefined();
      expect(await route?.loadComponent?.()).toBe(component);
    });
  }

  it('/Duty 在需登入的 Layout 之下，所有在職同仁可看（AC-46、AC-47）', () => {
    const layout = routes.find((route) => route.component === LayoutComponent);
    const route = children?.find((child) => child.path === 'Duty');
    expect(layout?.canActivate?.length).toBeGreaterThan(0);
    expect(route?.canActivate).toBeUndefined();
  });

  it('/SystemConfig 使用管理員權限檢查', () => {
    const route = children?.find((child) => child.path === 'SystemConfig');
    expect(route?.canActivate).toContain(adminGuard);
  });
});
