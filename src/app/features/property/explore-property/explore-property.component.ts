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
                                City: "Melbourne",
                                WithinArea: 10.5,
                                Title: "Luxury Villa",
                                PropertyType: "House",
                                NoOfRooms: 4,
                                RoomsNoOrMore: true,
                                NoOfStories: 2,
                                StoriesNoOrMore: false,
                                IsAirConditioned: true,
                                IsGarage: true,
                                CarSpaces: 2,
                                LandAreaMin: 300.0,
                                LandAreaMax: 600.0,
                                NoOfRoomsMin: 3,
                                NoOfRoomsMax: 5
                              },
                              Paging: {
                                PageNo: 1,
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
          this.properties = data?.responseBody?.content?.entities?.$values || [];
          console.log(JSON.stringify(this.properties));
        },
        error: (err) => {
          console.error("Error fetching properties:", err);
          alert("An error occurred while fetching properties. Please try again.");
        },
      });
    }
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
