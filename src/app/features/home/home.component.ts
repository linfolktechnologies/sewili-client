import { SHARED_IMPORTS } from '../../shared/imports/shared-standalone-imports';
import { AboutComponent } from '../../shared/widgets/about/about.component';
import { FeaturesComponent } from '../../shared/widgets/features/features.component';
import { GetInTouchComponent } from '../../shared/widgets/get-in-tuch/get-in-touch.component';
import { PropertiesComponent } from '../../shared/widgets/properties/properties.component';
import { SwitcherComponent } from '../../shared/widgets/switcher/switcher.component';

import { NgSelectModule } from '@ng-select/ng-select';
import { YouTubePlayerModule } from '@angular/youtube-player';
import { Component } from '@angular/core';
import { NavbarComponent } from '../../shared/widgets/navbar/navbar.component';
@Component({
  selector: 'app-index',
  standalone: true,
  imports: [
    ...SHARED_IMPORTS,
    NavbarComponent,
    NgSelectModule,
    YouTubePlayerModule,
    AboutComponent,
    FeaturesComponent,
    PropertiesComponent,
    GetInTouchComponent,
    SwitcherComponent,
    SwitcherComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  property = [
    { id: 1, name: 'Houses' },
    { id: 2, name: 'Apartment' },
    { id: 3, name: 'Offices' },
    { id: 4, name: 'Townhome' },
  ];

  minPrice = [
    { id: 1, name: '500' },
    { id: 2, name: '1000' },
    { id: 3, name: '2000' },
    { id: 4, name: '3000' },
    { id: 5, name: '4000' },
  ];

  maxPrice = [
    { id: 1, name: '500' },
    { id: 2, name: '1000' },
    { id: 3, name: '2000' },
    { id: 4, name: '3000' },
    { id: 5, name: '4000' },
  ];

  activeindex: number = 1;

  formTab(index: number) {
    this.activeindex = index;
  }
}
