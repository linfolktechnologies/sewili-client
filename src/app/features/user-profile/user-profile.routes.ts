import { Routes } from '@angular/router';
import { UserProfileComponent } from './user-profile/user-profile.component';
import { UserListingsComponent } from './user-listings/user-listings.component';
import { UserSettingsComponent } from './user-settings/user-settings.component';
import { UserReportComponent } from './user-report/user-report.component';

export const USER_PROFILE_ROUTES: Routes = [
  { 
    path: '', 
    component: UserProfileComponent,
    children: [
      { path: '', redirectTo: 'listings', pathMatch: 'full' },
      { path: 'listings', component: UserListingsComponent },
      { path: 'settings', component: UserSettingsComponent },
      { path: 'report', component: UserReportComponent }
    ]
  }
];
