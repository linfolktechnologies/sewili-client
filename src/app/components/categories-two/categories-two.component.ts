import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-categories-two',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink
  ],
  templateUrl: './categories-two.component.html',
  styleUrl: './categories-two.component.scss'
})
export class CategoriesTwoComponent {
  categoriesData = [
    {
      image:'assets/images/property/residential.webp',
      name:'Residential',
      title:'46 Listings',
      propertyType: 1
    },
    {
      image:'assets/images/property/land.webp',
      name:'Land',
      title:'124 Listings',
      propertyType: 2
    },
    {
      image:'assets/images/property/commercial.webp',
      name:'Commercial',
      title:'265 Listings',
      propertyType: 3
    },
    {
      image:'assets/images/property/industrial.webp',
      name:'Industrial',
      title:'452 Listings',
      propertyType: 4
    },
    {
      image:'assets/images/property/investment.webp',
      name:'Investment',
      title:'12 Listings',
      propertyType: 5
    },
  ]
}
