import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink
  ],
  templateUrl: './categories.component.html',
  styleUrl: './categories.component.scss'
})
export class CategoriesComponent {
    categoriesData = [
      {
        image:'assets/images/property/residential.webp',
        name:'Residential',
        title:'46 Listings'
      },
      {
        image:'assets/images/property/land.webp',
        name:'Land',
        title:'124 Listings'
      },
      {
        image:'assets/images/property/commercial.webp',
        name:'Commercial',
        title:'265 Listings'
      },
      {
        image:'assets/images/property/industrial.webp',
        name:'Industrial',
        title:'452 Listings'
      },
      {
        image:'assets/images/property/investment.webp',
        name:'Investment',
        title:'12 Listings'
      },
    ]
}
