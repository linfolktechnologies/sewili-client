import { Routes } from '@angular/router';
import { VideographerListComponent } from './videographer-list/videographer-list.component';
import { VideographerDetailsComponent } from './videographer-details/videographer-details.component';

/**
 * The public face of the crew.
 *
 * Readable signed out on purpose: somebody deciding whether to pay for a shoot
 * wants to see who would turn up and what people said about them, and putting
 * that behind a sign-in means they decide on nothing instead. Writing a review
 * is the part that needs an account, and a completed booking behind it.
 */
export const VIDEOGRAPHER_ROUTES: Routes = [
  { path: '', component: VideographerListComponent },
  { path: ':id', component: VideographerDetailsComponent }
];
