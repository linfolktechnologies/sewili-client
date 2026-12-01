import { Routes } from '@angular/router';
import { AuthGuard } from '../../shared/guards/auth.guard';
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
import { TenancyListComponent } from '../tenancy/tenancy-list/tenancy-list.component';
import { TenancyAgreementComponent } from '../tenancy/tenancy-agreement/tenancy-agreement.component';
import { UserDraftsComponent } from './user-drafts/user-drafts.component';
import { MediaWorkListComponent } from './media-work/media-work-list.component';
import { MediaWorkAdvertComponent } from './media-work/media-work-advert.component';

export const USER_PROFILE_ROUTES: Routes = [
  {
    path: '',

    // Signed in, or nowhere near this page.
    //
    // These routes had no guard at all, so /user-profile rendered for anybody
    // who typed it - an anonymous visitor got the shell, the sidebar and a
    // banner reading "Welcome back". Nothing real leaked, because the figures
    // on it are the component's own placeholders, but a page that greets a
    // stranger as a member is not something to leave standing while working
    // out how they arrived.
    canActivate: [AuthGuard],

    component: UserProfileComponent,
    children: [
      { path: '', redirectTo: 'report', pathMatch: 'full' },
      { path: 'listings/rejection/:id', component: ListingRejectionComponent },
      { path: 'listings', component: UserListingsComponent },

      // Ads started in the wizard and not posted. Kept in the browser, not on
      // the server, so this page only reads what this device holds.
      { path: 'drafts', component: UserDraftsComponent },
      { path: 'renter-profile/:sectionKey', component: UserRenterProfileSectionComponent },
      { path: 'renter-profile', component: UserRenterProfileComponent },
      { path: 'applications', component: UserApplicationsComponent },
      { path: 'applicants/:id', component: ApplicationActionComponent },
      { path: 'applicants', component: UserApplicantsComponent },
      { path: 'inspections', component: UserInspectionsComponent },

      // The tenancy: what an accepted application turns into. The code rather
      // than an id in the URL, because the code is what is printed on the
      // paperwork and quoted in every email about it.
      { path: 'tenancies/:code', component: TenancyAgreementComponent },
      { path: 'tenancies', component: TenancyListComponent },
      { path: 'notifications', component: UserNotificationsComponent },
      // Conversations are per listing now, and they are shown with the
      // listing on screen. One inbox, outside the account area.
      { path: 'messages', redirectTo: '/messages', pathMatch: 'full' },
      { path: 'settings', component: UserSettingsComponent },
      { path: 'report', component: UserReportComponent },
      { path: 'favourites', component: UserFavouritesComponent },
      { path: 'saved-searches', component: UserSavedSearchesComponent },
      { path: 'orders', component: UserOrderHistoryComponent },
      // A videographer's 360 and video jobs. The sidebar shows the link only to
      // the VIDEOGRAPHER role; admin-api decides what each person may see and edit.
      { path: 'media-work/:advertId', component: MediaWorkAdvertComponent },
      { path: 'media-work', component: MediaWorkListComponent },

      // The agency console moved out of the profile into its own full-page tab.
      // Kept as a redirect rather than removed, so links and bookmarks that
      // predate the move still land somewhere.
      { path: 'agent', redirectTo: '/agent', pathMatch: 'full' }
    ]
  }
];
