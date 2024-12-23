import { Component } from '@angular/core';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { PropertyService } from '../property.service';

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
export class PropertyComponent {
  properties: any[] = [];

  constructor(private propertyService: PropertyService) {
    this.propertyService.getProperties().subscribe((data) => {
      this.properties = data;
    });
  }
}
