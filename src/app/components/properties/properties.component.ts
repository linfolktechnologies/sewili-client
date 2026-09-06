import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

import PropertyData from '../../data/property.json'
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { MediaImageDirective } from '../../shared/directives/media-image.directive';
interface Property {
  id:number
  image:string
  name:string
  sqf:string
  beds:string
  baths:string
  price:string
  detailLink?: string | any[]
}
@Component({
  selector: 'app-properties',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink, TranslatePipe, MediaImageDirective],
  templateUrl: './properties.component.html',
  styleUrl: './properties.component.scss'
})
export class PropertiesComponent {

  private defaultPropertyList: Property[] = PropertyData.slice(0,6)

  @Input() propertylist?: Property[]
  @Input() compactMode = false

  get displayedProperties(): Property[] {
    return this.propertylist?.length ? this.propertylist : this.defaultPropertyList
  }

  @Input() moreOption? :boolean

  onCardImageError(event: Event): void {
    const target = event.target as HTMLImageElement | null;
    if (!target) {
      return;
    }

    target.src = '/assets/images/property/1.jpg';
  }

}
