import { Routes } from '@angular/router';
import { AdvertComponent } from './explore-advert/explore-advert.component';
import { AddPropertyComponent } from '../property/add-property/add-property.component';
import { AdvertDetailsComponent } from './advert-details/advert-details.component';
import { AdvertScheduleInspectionsComponent } from './advert-schedule-inspections/advert-schedule-inspections.component';
import { AuthGuard } from '../../shared/guards/auth.guard';

export const PROPERTY_ROUTES: Routes = [
  { path: 'explore', component: AdvertComponent },

  // Writing to whoever listed a property, about that property. Its own page
  // rather than a corner of the profile area: the advert and the conversation
  // only make sense together.
  {
    path: 'message/:id',
    loadComponent: () =>
      import('./advert-message/advert-message.component').then((m) => m.AdvertMessageComponent)
  },
  // The same form as /property/add, so the same rule: signed in. Guarding one
  // address and not the other would leave the form open by the second.
  { path: 'add', component: AddPropertyComponent, canActivate: [AuthGuard] },
  {
    path: 'details/:id/schedule-inspections',
    component: AdvertScheduleInspectionsComponent,
  },
  {
    path: 'details/:id',
    component: AdvertDetailsComponent,
  },
];
