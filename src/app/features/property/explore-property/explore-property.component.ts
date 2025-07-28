import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { NavbarComponent } from '../../../shared/widgets/navbar/navbar.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import propertyData from '../../../../app/shared/data/dummy.data.json';
import { PropertyService } from '../property.service';
import { PropertySearchRequest } from '../extensions/property.search.request';
import { RequestModel } from '../../../shared/models/request.model';
import { Adverts } from '../../../shared/models/user.model';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { RouterLink } from '@angular/router';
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
  imports: [CommonModule, NgSelectModule, FooterComponent,RouterLink,
    CommonModule, 
    NavbarFullComponent,
    FooterComponent],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss',
})
export class ExplorePropertyComponent implements OnInit {
   properties!: any[];
   maxPrice: any;
   minPrice:any;
   property:any;
  
    constructor(private propertyService: PropertyService) {
      
    }
    ngOnInit(): void {
      let queryFilter: any;
      this.getPropertiesList(queryFilter);
    }

    getPropertiesList(search: PropertySearchRequest){
    const searchQuery: RequestModel = {
                              Filters: {
                              },
                              Paging: {
                                PageNo: 3,
                                PageSize: 20
                              },
                              Sorting: [
                                {
                                  ColumnName: "price",
                                  SortOrder: "asc"
                                }
                              ]
                            };

      this.propertyService.getProperties(searchQuery).subscribe({
        next: (data) => {
          this.properties = data?.responseBody?.content?.entities || [];
          console.log(JSON.stringify(this.properties));
        },
        error: (err) => {
          console.error("Error fetching properties:", err);
          alert("An error occurred while fetching properties. Please try again.");
        },
      });
    }
      featureData = [
      {
        icon:'mdi mdi-cards-heart',
        title:'Comfortable',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
      {
        icon:'mdi mdi-shield-sun',
        title:'Extra Security',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
      {
        icon:'mdi mdi-star',
        title:'Luxury',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
      {
        icon:'mdi mdi-currency-usd',
        title:'Best Price',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
      {
        icon:'mdi mdi-map-marker',
        title:'Stratagic Location',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
      {
        icon:'mdi mdi-chart-arc',
        title:'Efficient',
        desc:'If the distribution of letters and words is random, the reader will not be distracted from making.'
      },
    ]
  // property = [
  //   { id: 1, name: 'Houses' },
  //   { id: 2, name: 'Apartment' },
  //   { id: 3, name: 'Offices' },
  //   { id: 4, name: 'Townhome' },
  // ];

  // minPrice = [
  //   { id: 1, name: '500' },
  //   { id: 2, name: '1000' },
  //   { id: 3, name: '2000' },
  //   { id: 4, name: '3000' },
  //   { id: 5, name: '4000' },
  // ];

  // maxPrice = [
  //   { id: 1, name: '500' },
  //   { id: 2, name: '1000' },
  //   { id: 3, name: '2000' },
  //   { id: 4, name: '3000' },
  //   { id: 5, name: '4000' },
  // ];

  // propertylist: Property[] = propertyData;
}
