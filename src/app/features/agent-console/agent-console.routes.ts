import { Routes } from '@angular/router';
import { AgentConsoleComponent } from './agent-console.component';
import { tenantAdminGuard } from './tenant-admin.guard';

/**
 * The agency console.
 *
 * Mounted at the top level rather than under /user-profile, because it replaces
 * the whole page: it is opened in its own tab and has no site chrome around it.
 *
 * The shell asks the API who the caller is and shows a locked door to anyone
 * else, and every endpoint behind these pages refuses without a live
 * elevation - so a guessed URL reaches a password prompt, never data.
 *
 * The guard on four of the five sections is about which page to draw, not
 * about access: an approver is entitled to the console but only to adverts,
 * and without it a bookmarked overview URL rendered a page that filled itself
 * with 403s. The default redirect still points at overview; the guard is what
 * turns that into adverts for an approver.
 */
export const AGENT_CONSOLE_ROUTES: Routes = [
  {
    path: '',
    component: AgentConsoleComponent,
    children: [
      { path: '', redirectTo: 'overview', pathMatch: 'full' },
      {
        path: 'overview',
        canActivate: [tenantAdminGuard],
        loadComponent: () =>
          import('./pages/console-overview/console-overview.component').then((m) => m.ConsoleOverviewComponent)
      },
      {
        path: 'adverts',
        loadComponent: () =>
          import('./pages/console-adverts/console-adverts.component').then((m) => m.ConsoleAdvertsComponent)
      },
      {
        path: 'team',
        canActivate: [tenantAdminGuard],
        loadComponent: () =>
          import('./pages/console-team/console-team.component').then((m) => m.ConsoleTeamComponent)
      },
      {
        path: 'analytics',
        canActivate: [tenantAdminGuard],
        loadComponent: () =>
          import('./pages/console-analytics/console-analytics.component').then((m) => m.ConsoleAnalyticsComponent)
      },
      {
        path: 'settings',
        canActivate: [tenantAdminGuard],
        loadComponent: () =>
          import('./pages/console-settings/console-settings.component').then((m) => m.ConsoleSettingsComponent)
      },
      {
        // The same pages as the personal account's Media bookings. admin-api
        // decides what each person may see and edit.
        path: 'media-work/:advertId',
        loadComponent: () =>
          import('../user-profile/media-work/media-work-advert.component').then((m) => m.MediaWorkAdvertComponent)
      },
      {
        path: 'media-work',
        loadComponent: () =>
          import('../user-profile/media-work/media-work-list.component').then((m) => m.MediaWorkListComponent)
      },
      { path: '**', redirectTo: 'overview' }
    ]
  }
];
