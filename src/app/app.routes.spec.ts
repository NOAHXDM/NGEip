import { routes } from './app.routes';
import { adminGuard } from './guards/admin.guard';
import { HomeComponent } from './home/home.component';
import { LayoutComponent } from './layout/layout.component';
import { SystemConfigComponent } from './system-config/system-config.component';
import { UserListComponent } from './user-list/user-list.component';
import { UserProfileComponent } from './user-profile/user-profile.component';

describe('主版面路由', () => {
  const children = routes.find((route) => route.component === LayoutComponent)?.children;

  for (const [path, component] of [
    ['', HomeComponent],
    ['MyProfile', UserProfileComponent],
    ['SystemConfig', SystemConfigComponent],
    ['Users', UserListComponent],
  ] as const) {
    it(`/${path} 延遲載入對應元件`, async () => {
      const route = children?.find((child) => child.path === path);
      expect(route?.component).toBeUndefined();
      expect(await route?.loadComponent?.()).toBe(component);
    });
  }

  it('/SystemConfig 使用管理員權限檢查', () => {
    const route = children?.find((child) => child.path === 'SystemConfig');
    expect(route?.canActivate).toContain(adminGuard);
  });
});
