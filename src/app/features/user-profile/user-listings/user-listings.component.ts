import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AdvertService } from '../../advert/advert.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { PlaceLinePipe } from '../../../shared/i18n/translate.pipe';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { advertRoute } from '../../../shared/routing/advert-link';

@Component({
  selector: 'app-user-listings',
  standalone: true,
  imports: [CommonModule, RouterLink, PlaceLinePipe, TranslatePipe],
  templateUrl: './user-listings.component.html',
  styleUrl: './user-listings.component.scss'
})
export class UserListingsComponent implements OnInit {
  listings: any[] = [];
  loading = false;
  actionLoadingIds = new Set<number>();
  readonly fallbackImage = 'assets/images/property/1.jpg';

  constructor(
    private advertService: AdvertService,
    private dialogService: DialogService
  ) {}

  ngOnInit(): void {
    this.loadListings();
  }

  loadListings(): void {
    const username = this.getCurrentUsername();
    if (!username) {
      this.listings = [];
      return;
    }

    this.loading = true;
    this.advertService
      .getAdvertsByCreatorUsername(username)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (data) => {
          const entities = this.extractEntities(data);
          this.listings = entities.map((item: any) => this.mapListing(item));
        },
        error: (err) => {
          console.error('Error loading creator listings:', err);
          this.listings = [];
          this.dialogService.error('Unable to load your listings. Please try again.', {
            title: 'Listings unavailable'
          });
        }
      });
  }

  getListingRoute(item: any): any[] {
    if (item.status === 'rejected') {
      return ['/user-profile', 'listings', 'rejection', item.id];
    }
    // The code, not the row id. This page was the last one on the site
    // still addressing its own adverts by their table key.
    return advertRoute(item) ?? [];
  }

  /**
   * The wizard's edit mode for this listing. A rejected one is being answered,
   * so it opens the same way the rejection page does and the wizard offers to
   * resubmit rather than to update.
   */
  getEditQueryParams(item: any): Record<string, string | number> {
    return item.status === 'rejected'
      ? { mode: 'edit', id: item.id, from: 'rejection' }
      : { mode: 'edit', id: item.id };
  }

  getStatusLabel(status: string): string {
    if (status === 'rejected') return 'Rejected';
    if (status === 'approved') return 'Approved';
    if (status === 'pending') return 'Pending Review';
    return 'Unknown';
  }

  getAdvertTypeLabel(item: any): string {
    const advertType = this.toNumber(item?.advertType);
    if (advertType === 1) return 'For Rent';
    if (advertType === 2 || advertType === 3) return 'For Sale';
    if (advertType === 4) return 'Rent Auction';
    return 'Listing';
  }

  getCloseButtonLabel(item: any): string {
    return this.isSellAdvert(item) ? 'Sold' : 'Rented';
  }

  /**
   * Takes the listing off the site for good.
   *
   * What marking it sold used to do silently. Kept apart from that because it
   * is not the same decision: one records what happened to the property, the
   * other throws away the advert and everything hanging off it.
   */
  onRemoveListing(event: Event, item: any): void {
    event.preventDefault();
    event.stopPropagation();

    const advertId = this.toNumber(item?.id);
    if (advertId <= 0 || this.actionLoadingIds.has(advertId)) {
      return;
    }

    this.dialogService.confirm(
      'Remove this listing from the site? Its applications, saved inspections and photos go with it, and this cannot be undone.', {
      title: 'Remove listing',
      confirmText: 'Yes, remove it',
      cancelText: 'Keep listing'
    }).then((confirmed) => {
      if (!confirmed) {
        return;
      }

      this.actionLoadingIds.add(advertId);
      this.advertService
        .deleteAdvert(advertId)
        .pipe(finalize(() => this.actionLoadingIds.delete(advertId)))
        .subscribe({
          next: () => {
            this.listings = this.listings.filter((x) => this.toNumber(x?.id) !== advertId);
            this.dialogService.success('Listing removed.', { title: 'Listing updated' });
          },
          error: (err) => {
            console.error('Error removing advert:', err);
            this.dialogService.error('Unable to remove this listing right now. Please try again.', {
              title: 'Something went wrong'
            });
          }
        });
    });
  }

  isClosingActionLoading(item: any): boolean {
    return this.actionLoadingIds.has(this.toNumber(item?.id));
  }

  /** Already sold or rented, so the button has nothing left to do. */
  isClosed(item: any): boolean {
    return !!String(item?.closedAs ?? item?.ClosedAs ?? '').trim();
  }

  getClosedLabel(item: any): string {
    const closed = String(item?.closedAs ?? item?.ClosedAs ?? '').trim().toLowerCase();

    return closed === 'rented' ? 'Rented' : closed === 'sold' ? 'Sold' : '';
  }

  /**
   * Records the outcome. The listing stays up wearing a label.
   *
   * This used to delete the advert, which took its inspections, its favourites
   * and every rental application with it - so the people who had applied were
   * removed in the same breath as the event they should have been told about.
   * They are emailed now, and taking the listing down is a separate decision
   * further along.
   */
  onMarkCompleted(event: Event, item: any): void {
    event.preventDefault();
    event.stopPropagation();

    const advertId = this.toNumber(item?.id);
    if (advertId <= 0 || this.actionLoadingIds.has(advertId)) {
      return;
    }

    const actionLabel = this.getCloseButtonLabel(item);
    this.dialogService.confirm(
      `Mark this listing as ${actionLabel.toLowerCase()}? Everyone who applied will be emailed, and the advert stays on the site marked ${actionLabel.toLowerCase()} until you remove it.`, {
      title: `${actionLabel} listing`,
      confirmText: `Yes, mark ${actionLabel.toLowerCase()}`,
      cancelText: 'Keep listing'
    }).then((confirmed) => {
      if (!confirmed) {
        return;
      }

      this.actionLoadingIds.add(advertId);
      this.advertService
        .closeAdvert(advertId)
        .pipe(finalize(() => this.actionLoadingIds.delete(advertId)))
        .subscribe({
          next: () => {
            // Stays in the list, wearing the label. Removing it is the other
            // button.
            this.listings = this.listings.map((x) => this.toNumber(x?.id) === advertId
              ? { ...x, closedAs: actionLabel }
              : x);

            this.dialogService.success(`Listing marked as ${actionLabel.toLowerCase()}. Everyone who applied has been told.`, {
              title: 'Listing updated'
            });
          },
          error: (err) => {
            console.error('Error deleting advert:', err);
            this.dialogService.error('Unable to update this listing right now. Please try again.', {
              title: 'Update failed'
            });
          }
        });
    });
  }

  private getCurrentUsername(): string {
    const normalize = (value: unknown): string => {
      const trimmed = String(value ?? '').trim();
      return trimmed.replace(/:+$/g, '').trim();
    };

    try {
      const rawAuthUser = localStorage.getItem('authUser') || sessionStorage.getItem('authUser');
      if (rawAuthUser) {
        const parsed = JSON.parse(rawAuthUser);
        const fromAuthUser = normalize(parsed?.userName ?? parsed?.username ?? '');
        if (fromAuthUser) {
          return fromAuthUser;
        }
      }
    } catch {
      // Ignore parse errors and fallback to direct key.
    }

    return normalize(localStorage.getItem('userName') || sessionStorage.getItem('userName') || '');
  }

  private extractEntities(response: any): any[] {
    const content = response?.responseBody?.content
      ?? response?.ResponseBody?.Content
      ?? response?.content
      ?? response?.Content
      ?? response;

    if (Array.isArray(content)) {
      return content;
    }

    if (Array.isArray(content?.entities)) {
      return content.entities;
    }

    if (Array.isArray(content?.Entities)) {
      return content.Entities;
    }

    return [];
  }

  private mapListing(item: any): any {
    const property = item?.property || item?.Property || {};
    const address = property?.address || property?.Address || item?.address || item?.Address || {};
    const image = this.pick(
      item?.coverImage,
      item?.CoverImage,
      property?.coverImage,
      property?.CoverImage,
      property?.image,
      this.resolveFirstFileImage(item?.files || property?.files),
      this.fallbackImage
    );

    return {
      ...item,
      id: this.toNumber(item?.id ?? item?.Id),
      title: this.pick(item?.title, item?.Title, property?.name, property?.Name, 'Property Listing'),
      address: this.resolveAddress(address),
      priceValue: this.toNumber(this.pick(item?.price, item?.Price, item?.minimumPrice, item?.MinimumPrice, property?.value, property?.Value, 0)),
      area: this.toNumber(this.pick(item?.squareFeet, item?.SquareFeet, property?.squareFeet, property?.SquareFeet, 0)),
      areaUnit: 'sq ft',
      bedrooms: this.toNumber(this.pick(item?.bedRooms, item?.BedRooms, property?.bedRooms, property?.BedRooms, 0)),
      bathrooms: this.toNumber(this.pick(item?.bathRooms, item?.BathRooms, property?.bathRooms, property?.BathRooms, 0)),
      image,
      status: this.mapStatus(item),
      advertType: this.toNumber(item?.advertType ?? item?.AdvertType),
      rejectionSummary: this.pick(item?.rejectionSummary, item?.RejectionSummary, 'This listing was rejected by moderation.'),
    };
  }

  private mapStatus(item: any): string {
    const raw = String(item?.status ?? item?.Status ?? '').trim().toLowerCase();
    if (raw.includes('reject')) {
      return 'rejected';
    }
    if (raw.includes('pending')) {
      return 'pending';
    }

    const isActive = this.toBoolean(item?.isActive ?? item?.IsActive, true);
    return isActive ? 'approved' : 'pending';
  }

  private resolveAddress(address: any): string {
    const unit = this.toText(this.pick(address?.unit, address?.Unit));
    const street = this.toText(this.pick(address?.street, address?.Street));
    const city = this.toText(this.pick(address?.cityName, address?.CityName, address?.city, address?.City));
    const state = this.toText(this.pick(address?.stateOrProvince, address?.StateOrProvince));
    const country = this.toText(this.pick(address?.country, address?.Country));
    const postal = this.toText(this.pick(address?.postalCode, address?.PostalCode));

    const composed = `${unit ? `${unit} ` : ''}${street}${street && city ? ', ' : ''}${city}${city && state ? ', ' : ''}${state}${state && country ? ', ' : ''}${country}${postal ? ` ${postal}` : ''}`.trim();
    return composed || 'Address not available';
  }

  private resolveFirstFileImage(files: any): string | null {
    if (!Array.isArray(files)) {
      return null;
    }

    for (const file of files) {
      const candidate = this.pick(file?.absolutePath, file?.relativeUrl, file?.url, null);
      if (candidate) {
        return String(candidate);
      }
    }

    return null;
  }

  private isSellAdvert(item: any): boolean {
    const advertType = this.toNumber(item?.advertType);
    return advertType === 2 || advertType === 3;
  }

  private pick(...values: any[]): any {
    for (const value of values) {
      if (value !== null && value !== undefined && value !== '') {
        return value;
      }
    }
    return null;
  }

  private toNumber(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private toText(value: unknown): string {
    return String(value ?? '').trim();
  }

  private toBoolean(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return fallback;
  }
}
