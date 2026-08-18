import { Routes } from '@angular/router';
import { UserProfileComponent } from './user-profile/user-profile.component';
import { UserListingsComponent } from './user-listings/user-listings.component';
import { UserSettingsComponent } from './user-settings/user-settings.component';
import { UserReportComponent } from './user-report/user-report.component';
import { ListingRejectionComponent } from './listing-rejection/listing-rejection.component';
import { UserMessagesComponent } from './user-messages/user-messages.component';
import { UserNotificationsComponent } from './user-notifications/user-notifications.component';
import { UserRenterProfileComponent } from './user-renter-profile/user-renter-profile.component';
import { UserApplicationsComponent } from './user-applications/user-applications.component';
import { UserApplicantsComponent } from './user-applicants/user-applicants.component';
import { ApplicationActionComponent } from './application-action/application-action.component';
import { UserRenterProfileSectionComponent } from './user-renter-profile-section/user-renter-profile-section.component';
import { UserFavouritesComponent } from './user-favourites/user-favourites.component';
import { UserInspectionsComponent } from './user-inspections/user-inspections.component';
import { UserSavedSearchesComponent } from './user-saved-searches/user-saved-searches.component';
import { UserOrderHistoryComponent } from './user-order-history/user-order-history.component';

export const USER_PROFILE_ROUTES: Routes = [
  { 
    path: '', 
    component: UserProfileComponent,
    children: [
      { path: '', redirectTo: 'report', pathMatch: 'full' },
      { path: 'listings/rejection/:id', component: ListingRejectionComponent },
      { path: 'listings', component: UserListingsComponent },
      { path: 'renter-profile/:sectionKey', component: UserRenterProfileSectionComponent },
      { path: 'renter-profile', component: UserRenterProfileComponent },
      { path: 'applications', component: UserApplicationsComponent },
      { path: 'applicants/:id', component: ApplicationActionComponent },
      { path: 'applicants', component: UserApplicantsComponent },
      { path: 'inspections', component: UserInspectionsComponent },
      { path: 'notifications', component: UserNotificationsComponent },
      { path: 'messages', component: UserMessagesComponent },
      { path: 'settings', component: UserSettingsComponent },
      { path: 'report', component: UserReportComponent },
      { path: 'favourites', component: UserFavouritesComponent },
      { path: 'saved-searches', component: UserSavedSearchesComponent },
      { path: 'orders', component: UserOrderHistoryComponent }
    ]
  }
];
