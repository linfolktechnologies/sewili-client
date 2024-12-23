import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { NavbarComponent } from '../../../shared/widgets/navbar/navbar.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import propertyData from '../../../../app/shared/data/dummy.data.json';
interface Property {
  id: number;
  image: string;
  name: string;
  sqf: string;
  beds: string;
  baths: string;
  price: string;
}

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss',
})
export class ExplorePropertyComponent {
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

  propertylist: Property[] = propertyData;
}
