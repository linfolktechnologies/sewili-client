import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
import { NavbarFullComponent } from '../../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../../components/footer/footer.component';
import PropertyData from '../../../../data/property.json'
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';

interface Property {
  id: number
  image: string
  name: string
  sqf: string
  beds: string
  baths: string
  price: string
}

@Component({
  selector: 'app-list',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    NavbarFullComponent,
    NgSelectModule,
    FooterComponent, TranslatePipe],
  templateUrl: './list.component.html',
  styleUrl: './list.component.scss'
})
export class ListComponent {

  property = [
    { id: 1, name: 'Houses' },
    { id: 2, name: 'Apartment' },
    { id: 3, name: 'Offices' },
    { id: 4, name: 'Townhome' },
  ]

  minPrice = [
    { id: 1, name: '500' },
    { id: 2, name: '1000' },
    { id: 3, name: '2000' },
    { id: 4, name: '3000' },
    { id: 5, name: '4000' }
  ]

  maxPrice = [
    { id: 1, name: '500' },
    { id: 2, name: '1000' },
    { id: 3, name: '2000' },
    { id: 4, name: '3000' },
    { id: 5, name: '4000' }
  ]

  propertylist: Property[] = PropertyData

}
