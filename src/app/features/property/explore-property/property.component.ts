import { Component, OnInit } from '@angular/core';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { PropertyService } from '../property.service';
import { ResponseModel } from '../../../shared/models/response.mode';
import { PropertySearchRequest } from '../extensions/property.search.request';
import { RequestModel } from '../../../shared/models/request.model';

@Component({
  selector: 'app-property',
  template: `
    <h1>Properties for Sale</h1>
    <ul>
      <li *ngFor="let property of properties">
        {{ property.name }} - {{ property.price | currency }}
      </li>
    </ul>
  `,
  standalone: true,
  imports: [...SHARED_IMPORTS],
})
export class PropertyComponent implements OnInit{
  properties: any;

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
        PageNo: 1,
        PageSize: 10,
      },
      Sorting: [
        {
          ColumnName: "CreatedOn",
          SortOrder: "DESC",
        },
      ],
    };
    this.propertyService.getProperties(searchQuery).subscribe((data) => {
      this.properties =  data.responseBody.content.entities;
    });
  }
}
