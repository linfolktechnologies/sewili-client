import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdvertService } from '../../advert/advert.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { advertRoute } from '../../../shared/routing/advert-link';

@Component({
  selector: 'app-user-favourites',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-favourites.component.html',
  styleUrl: './user-favourites.component.scss'
})
export class UserFavouritesComponent {
  /**
   * The advert's own address, for the template.
   *
   * Exposed as a member because a template can only reach what the class
   * exposes - and it is the shared helper rather than a copy, so this page
   * cannot drift back to linking by row id on its own.
   */
  readonly advertRoute = advertRoute;
  favouriteAdverts: any[] = [];
  favouritesLoading = false;

  constructor(private advertService: AdvertService) {}

  ngOnInit(): void {
    this.loadFavouriteAdverts();
  }

  loadFavouriteAdverts(): void {
    this.favouritesLoading = true;
    this.advertService.getMyFavourites().subscribe({
      next: (response) => {
        const raw = response?.responseBody?.content;
        const entities = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.entities)
            ? raw.entities
            : [];

        this.favouriteAdverts = entities.map((item: any) => ({
          ...item,
          isFavourite: true,
        }));
        this.favouritesLoading = false;
      },
      error: () => {
        this.favouriteAdverts = [];
        this.favouritesLoading = false;
      }
    });
  }

  getFavouriteImage(item: any): string {
    if (item?.coverImage) {
      return item.coverImage;
    }

    if (item?.property?.coverImage) {
      return item.property.coverImage;
    }

    return '/assets/images/property/1.jpg';
  }

  getFavouriteTitle(item: any): string {
    return item?.title || item?.property?.name || 'Favourited Listing';
  }

  getFavouriteAddress(item: any): string {
    const address = item?.property?.address;
    if (!address) {
      return 'Address not available';
    }

    const line = [
      address.addressName,
      address.street,
      address.city,
      address.stateOrProvince,
      address.country,
    ]
      .filter((part: unknown) => String(part ?? '').trim() !== '')
      .join(', ');

    return line || 'Address not available';
  }

  getFavouritePrice(item: any): string {
    const value = Number(item?.property?.value ?? 0);
    if (!Number.isFinite(value) || value <= 0) {
      return 'Contact for Price';
    }

    return `Rs. ${value.toLocaleString('en-US')}`;
  }

  trackByFavouriteId(index: number, item: any): number {
    return Number(item?.id) || index;
  }
}