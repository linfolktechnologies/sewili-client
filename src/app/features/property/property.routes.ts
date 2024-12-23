import { Routes } from '@angular/router';
import { PropertyComponent } from './explore-property/property.component';
import { ExplorePropertyComponent } from './explore-property/explore-property.component';
import { AddPropertyComponent } from './add-property/add-property.component';
import { PropertyDetailComponent } from './property-detail/property-detail.component';

export const PROPERTY_ROUTES: Routes = [
  { path: 'explore', component: ExplorePropertyComponent },
  { path: 'add', component: AddPropertyComponent },
  {
    path: 'details/:id',
    component: PropertyDetailComponent,
  },
];
