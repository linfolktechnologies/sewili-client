import { Routes } from '@angular/router';
import { InspectionScheduleComponent } from './inspection-schedule/inspection-schedule.component';
import { InspectionDetailsComponent } from './inspection-details/inspection-details.component';

export const INSPECTION_ROUTES: Routes = [
  { path: '', redirectTo: 'schedule', pathMatch: 'full' },
  { path: 'schedule', component: InspectionScheduleComponent },
  { path: 'details/:id', component: InspectionDetailsComponent },
];
