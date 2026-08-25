import { Routes } from '@angular/router';
import { AdvertComponent } from './explore-advert/explore-advert.component';
import { AddPropertyComponent } from '../property/add-property/add-property.component';
import { AdvertDetailsComponent } from './advert-details/advert-details.component';
import { AdvertScheduleInspectionsComponent } from './advert-schedule-inspections/advert-schedule-inspections.component';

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
  { path: 'add', component: AddPropertyComponent },
  {
    path: 'details/:id/schedule-inspections',
    component: AdvertScheduleInspectionsComponent,
  },
  {
    path: 'details/:id',
    component: AdvertDetailsComponent,
  },
];
