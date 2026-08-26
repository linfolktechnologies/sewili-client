import { Routes } from '@angular/router';
import { PropertyComponent } from './explore-property/property.component';
import { ExplorePropertyComponent } from './explore-property/explore-property.component';
import { AddPropertyComponent } from './add-property/add-property.component';
import { PropertyDetailComponent } from './property-detail/property-detail.component';
import { policyGuard } from '../../shared/guards/policy.guard';

export const PROPERTY_ROUTES: Routes = [
  // The property register, behind the paid tier.
  //
  // Standard and above, which is a row in the policy table rather than a list
  // in here - an administrator widening or removing the paywall does it in the
  // console. Somebody turned away lands on the plans page carrying where they
  // were going, so paying puts them back on the search they wanted rather than
  // on the front door.
  {
    path: 'explore',
    component: ExplorePropertyComponent,
    canActivate: [policyGuard],
    data: {
      policy: 'Properties.Browse',
      policyReason: 'properties',
      policyMessage: 'Searching properties requires a Standard account.'
    }
  },
  { path: 'add', component: AddPropertyComponent },
  {
    path: 'details/:id',
    component: PropertyDetailComponent,
  },
];
