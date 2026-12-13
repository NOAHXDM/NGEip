import { Routes } from '@angular/router';
import { adminGuard } from './guards/admin.guard';
import { authGuard, noAuthGuard } from './guards/auth.guard';
import { LayoutComponent } from './layout/layout.component';
import { LoginComponent } from './login/login.component';
import { RegisterComponent } from './register/register.component';
import { EVALUATION_ROUTES } from './evaluation/evaluation.routes';

export const routes: Routes = [
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./home/home.component').then((c) => c.HomeComponent),
      },
      {
        path: 'MyProfile',
        loadComponent: () =>
          import('./user-profile/user-profile.component').then((c) => c.UserProfileComponent),
      },
      {
        path: 'Duty',
        loadComponent: () =>
          import('./duty/duty-monthly.component').then((c) => c.DutyMonthlyComponent),
      },
      {
        path: 'SystemConfig',
        loadComponent: () =>
          import('./system-config/system-config.component').then((c) => c.SystemConfigComponent),
        canActivate: [adminGuard],
      },
      {
        path: 'Users',
        loadComponent: () =>
          import('./user-list/user-list.component').then((c) => c.UserListComponent),
      },
      {
        path: 'Subsidy',
        children: [
          { path: '', redirectTo: 'List', pathMatch: 'full' },
          {
            path: 'List',
            loadComponent: () =>
              import('./subsidy/subsidy-list/subsidy-list.component').then(
                (c) => c.SubsidyListComponent
              ),
          },
          {
            path: 'Stats',
            loadComponent: () =>
              import('./subsidy/subsidy-stats/subsidy-stats.component').then(
                (c) => c.SubsidyStatsComponent
              ),
          },
          {
            path: 'Meals',
            loadComponent: () =>
              import(
                './subsidy/meal-subsidy/meal-list/meal-list.component'
              ).then((c) => c.MealListComponent),
          },
          {
            path: 'Meals/MyStats',
            loadComponent: () =>
              import(
                './subsidy/meal-subsidy/user-meal-stats/user-meal-stats.component'
              ).then((c) => c.UserMealStatsComponent),
          },
        ],
      },
      // 評量考核系統（evaluation module routes）
      EVALUATION_ROUTES[0]
    ],
  },
  { path: 'Login', component: LoginComponent, canActivate: [noAuthGuard] },
  {
    path: 'Register',
    component: RegisterComponent,
    canActivate: [noAuthGuard],
  },
  {
    path: 'CodeLab',
    loadComponent: () =>
      import('./codelab/codelab.component').then((c) => c.CodelabComponent),
  },
];
