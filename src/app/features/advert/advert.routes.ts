import { Routes } from '@angular/router';
import { AdvertComponent } from './explore-advert/explore-advert.component';
import { AddPropertyComponent } from '../property/add-property/add-property.component';
import { AdvertDetailsComponent } from './advert-details/advert-details.component';
import { AdvertScheduleInspectionsComponent } from './advert-schedule-inspections/advert-schedule-inspections.component';

export const PROPERTY_ROUTES: Routes = [
  { path: 'explore', component: AdvertComponent },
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
