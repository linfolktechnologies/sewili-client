import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AdvertService } from '../advert.service';
import { tns } from 'tiny-slider/src/tiny-slider';

@Component({
  selector: 'app-advert-details',
  standalone: true,
  imports: [...SHARED_IMPORTS, NavbarFullComponent, CommonModule, RouterLink],
  templateUrl: './advert-details.component.html',
  styleUrl: './advert-details.component.scss'
})
export class AdvertDetailsComponent {
  @ViewChild('advertSlider', { static: false }) advertSlider?: ElementRef<HTMLElement>;
  slider: any;
  advert: any;
  details: any;
  galleryImages: string[] = [];
  relatedProperties: Array<{ title: string; location: string; price: number; typeLabel: string; image?: string }> = [];

  readonly advertTypeLabels: Record<number, string> = {
    1: 'Rental',
    2: 'Sell Auction',
    3: 'Sell Private',
    4: 'Rental Auction',
  };

  readonly propertyTypeLabels: Record<number, string> = {
    1: 'House',
    2: 'Apartment',
    3: 'Apartment Unit',
    4: 'Commercial',
    5: 'Office Complex',
    6: 'Land',
    7: 'Commercial Land',
    8: 'Villa',
    9: 'Bunglow',
    10: 'Room',
    11: 'Studio Apartment',
  };

  private readonly mock = {
    title: 'Modern Property Listing',
    description: 'A well-maintained property in a prime location with practical amenities and easy access to schools, transport, and shopping.',
    address: '12 Green Avenue, Colombo 05',
    minimumValue: 125000,
    maximumValue: 178000,
    price: 149000,
    corporateFees: 120,
    minRentalDuration: 1,
    bedRooms: 3,
    bathRooms: 2,
    squareFeet: 1450,
    squareMeter: 135,
    yearBuilt: 2018,
    noOfStories: 2,
    floorLevel: 3,
    landSize: 420,
    landShape: 1,
    zoningType: 1,
    ceilingHeight: 3.2,
    balconySize: 14,
    ac: true,
    acType: 2,
    acInstallationType: 2,
    heater: true,
    heatedWater: true,
    dishwasher: false,
    petsAllowed: true,
    flooringType: 2,
    solar: true,
    solarType: 1,
    hasWater: true,
    hasOnGridElectricity: true,
    hasCoC: true,
    hasGarage: true,
    hasStorageCage: false,
    hasElevator: true,
    isLandApproved: true,
    daysOnMarket: 21,
    pricePerSqft: 189,
    monthlyEstimate: 1497,
  };

  constructor(
    private route: ActivatedRoute,
    private advertService: AdvertService
  ) { }

  ngOnInit() {
    this.route.params.subscribe((params) => {
      this.advert = null; // Clear previous data
      this.details = null;
      this.galleryImages = [];
      this.relatedProperties = [];
      const id = params['id'];
      if (id) {
        this.getAdvert(id);
      }
    });
  }

  getAdvert(id: string) {
    this.advertService.getAdvertById(id).subscribe({
      next: (data) => {
        this.advert = data.responseBody.content;
        this.hydrateDetails();
        console.log('Advert data:', this.advert);
        setTimeout(() => {
          this.initSlider();
        }, 0);
      },
      error: (err) => {
        console.error('Error fetching advert:', err);
      },
    });
  }

  private hydrateDetails(): void {
    const ad = this.advert || {};
    const property = ad.property || ad || {};
    const address = property.address || ad.address || {};

    const advertType = this.parseAdvertType(this.pick(ad.advertType, property.advertType), 3);
    const propertyType = this.parsePropertyType(this.pick(property.propertyType, ad.propertyType), 1);

    this.details = {
      advertType,
      propertyType,
      title: this.pick(ad.title, property.title, this.mock.title),
      description: this.pick(ad.description, property.description, this.mock.description),
      addressText: this.resolveAddressText(address),
      minimumValue: this.toNumber(this.pick(ad.minimumValue, property.minimumValue, this.mock.minimumValue)),
      maximumValue: this.toNumber(this.pick(ad.maximumValue, property.maximumValue, this.mock.maximumValue)),
      price: this.toNumber(this.pick(ad.price, property.price, this.mock.price)),
      corporateFees: this.toNumber(this.pick(ad.corporateFees, property.corporateFees, this.mock.corporateFees)),
      minRentalDuration: this.toNumber(this.pick(ad.minRentalDuration, property.minRentalDuration, this.mock.minRentalDuration)),
      bedRooms: this.toNumber(this.pick(ad.bedRooms, property.bedRooms, this.mock.bedRooms)),
      bathRooms: this.toNumber(this.pick(ad.bathRooms, property.bathRooms, this.mock.bathRooms)),
      squareFeet: this.toNumber(this.pick(ad.squareFeet, property.squareFeet, this.mock.squareFeet)),
      squareMeter: this.toNumber(this.pick(ad.squareMeter, property.squareMeter, this.mock.squareMeter)),
      yearBuilt: this.toNumber(this.pick(ad.yearBuilt, property.yearBuilt, this.mock.yearBuilt)),
      noOfStories: this.toNumber(this.pick(ad.noOfStories, property.noOfStories, this.mock.noOfStories)),
      floorLevel: this.toNumber(this.pick(ad.floorLevel, property.floorLevel, this.mock.floorLevel)),
      landSize: this.toNumber(this.pick(ad.landSize, property.landSize, this.mock.landSize)),
      landShape: this.toNumber(this.pick(ad.landShape, property.landShape, this.mock.landShape)),
      zoningType: this.toNumber(this.pick(ad.zoningType, property.zoningType, this.mock.zoningType)),
      ceilingHeight: this.toNumber(this.pick(ad.ceilingHeight, property.ceilingHeight, this.mock.ceilingHeight)),
      balconySize: this.toNumber(this.pick(ad.balconySize, property.balconySize, this.mock.balconySize)),
      ac: this.toBool(this.pick(ad.ac, property.ac, this.mock.ac)),
      acType: this.toNumber(this.pick(ad.acType, property.acType, this.mock.acType)),
      acInstallationType: this.toNumber(this.pick(ad.acInstallationType, property.acInstallationType, this.mock.acInstallationType)),
      heater: this.toBool(this.pick(ad.heater, property.heater, this.mock.heater)),
      heatedWater: this.toBool(this.pick(ad.heatedWater, property.heatedWater, this.mock.heatedWater)),
      dishwasher: this.toBool(this.pick(ad.dishwasher, property.dishwasher, this.mock.dishwasher)),
      petsAllowed: this.toBool(this.pick(ad.petsAllowed, property.petsAllowed, this.mock.petsAllowed)),
      flooringType: this.toNumber(this.pick(ad.flooringType, property.flooringType, this.mock.flooringType)),
      solar: this.toBool(this.pick(ad.solar, property.solar, this.mock.solar)),
      solarType: this.toNumber(this.pick(ad.solarType, property.solarType, this.mock.solarType)),
      hasWater: this.toBool(this.pick(ad.hasWater, property.hasWater, this.mock.hasWater)),
      hasOnGridElectricity: this.toBool(this.pick(ad.hasOnGridElectricity, property.hasOnGridElectricity, this.mock.hasOnGridElectricity)),
      hasCoC: this.toBool(this.pick(ad.hasCoC, property.hasCoC, this.mock.hasCoC)),
      hasGarage: this.toBool(this.pick(ad.hasGarage, property.hasGarage, this.mock.hasGarage)),
      hasStorageCage: this.toBool(this.pick(ad.hasStorageCage, property.hasStorageCage, this.mock.hasStorageCage)),
      hasElevator: this.toBool(this.pick(ad.hasElevator, property.hasElevator, this.mock.hasElevator)),
      isLandApproved: this.toBool(this.pick(ad.isLandApproved, property.isLandApproved, this.mock.isLandApproved)),
      daysOnMarket: this.toNumber(this.pick(ad.daysOnMarket, property.daysOnMarket, this.mock.daysOnMarket)),
      pricePerSqft: this.toNumber(this.pick(ad.pricePerSqft, property.pricePerSqft, this.mock.pricePerSqft)),
      monthlyEstimate: this.toNumber(this.pick(ad.monthlyEstimate, property.monthlyEstimate, this.mock.monthlyEstimate)),
    };

    this.galleryImages = this.resolveImageList(ad);
    this.relatedProperties = this.buildRelatedProperties();
  }

  private buildRelatedProperties(): Array<{ title: string; location: string; price: number; typeLabel: string; image?: string }> {
    const heroImage = this.galleryImages[0] || this.pick(this.advert?.coverImage, this.advert?.imageUrl, null);
    const baseLocation = this.details?.addressText || this.mock.address;
    const basePrice = this.details?.price || this.details?.minimumValue || this.mock.price;

    return [
      {
        title: 'City View Apartment',
        location: baseLocation,
        price: basePrice,
        typeLabel: 'Apartment',
        image: heroImage || undefined,
      },
      {
        title: 'Green Park Villa',
        location: 'Park Lane, Colombo 07',
        price: Math.round(basePrice * 1.12),
        typeLabel: 'Villa',
        image: heroImage || undefined,
      },
      {
        title: 'Modern Family House',
        location: 'Lake Road, Kandy',
        price: Math.round(basePrice * 0.93),
        typeLabel: 'House',
        image: heroImage || undefined,
      },
    ];
  }

  private resolveImageList(ad: any): string[] {
    const files = Array.isArray(ad?.files) ? ad.files : [];
    const fileUrls = files
      .map((file: any) => this.pick(file?.absolutePath, file?.relativeUrl, file?.url, null))
      .filter((url: string | null) => !!url) as string[];

    if (fileUrls.length > 0) {
      return fileUrls;
    }

    const cover = this.pick(ad?.coverImage, ad?.imageUrl, null);
    return cover ? [cover] : [];
  }

  private resolveAddressText(address: any): string {
    const unit = this.pick(address?.unit, address?.unitNo, '').toString().trim();
    const street = this.pick(address?.street, '').toString().trim();
    const city = this.pick(address?.cityName, address?.city, '').toString().trim();
    const state = this.pick(address?.stateOrProvince, '').toString().trim();
    const postal = this.pick(address?.postalCode, '').toString().trim();

    const text = `${unit ? `${unit} ` : ''}${street}${street && city ? ', ' : ''}${city}${city && state ? ', ' : ''}${state}${postal ? ` ${postal}` : ''}`.trim();
    return text || this.mock.address;
  }

  private pick(...values: any[]): any {
    for (const value of values) {
      if (value !== null && value !== undefined && value !== '') {
        return value;
      }
    }
    return null;
  }

  private toNumber(value: any): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private parseAdvertType(value: any, fallback: number): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      rental: 1,
      sellauction: 2,
      sellprivate: 3,
      rentalauction: 4,
    };

    return map[key] || fallback;
  }

  private parsePropertyType(value: any, fallback: number): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      house: 1,
      apartment: 2,
      apartmentunit: 3,
      commercial: 4,
      officecomplex: 5,
      land: 6,
      commercialland: 7,
      villa: 8,
      bunglow: 9,
      bungalow: 9,
      room: 10,
      studioapartment: 11,
      property: 1,
    };

    return map[key] || fallback;
  }

  private toBool(value: any): boolean {
    return Boolean(value);
  }

  getAdvertTypeLabel(): string {
    return this.advertTypeLabels[this.details?.advertType] || 'Advert';
  }

  getPropertyTypeLabel(): string {
    return this.propertyTypeLabels[this.details?.propertyType] || 'Property';
  }

  getPrimaryPrice(): number {
    if (this.isRentalOnly()) {
      return this.details?.price || this.details?.minimumValue || 0;
    }
    return this.details?.price || this.details?.minimumValue || 0;
  }

  getPriceBadge(): string {
    return this.isRentalType() ? 'For Rent' : 'For Sale';
  }

  isRentalOnly(): boolean {
    return Number(this.details?.advertType || 0) === 1;
  }

  isRentalType(): boolean {
    const advertType = Number(this.details?.advertType || 0);
    return advertType === 1 || advertType === 4;
  }

  shouldShowMaxPrice(): boolean {
    return !this.isRentalOnly();
  }

  private getSelectedPropertyType(): number {
    return Number(this.details?.propertyType || 0);
  }

  showBedBathRooms(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showSizeFields(): boolean {
    return this.getSelectedPropertyType() > 0;
  }

  showYearBuilt(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showNoOfStories(): boolean {
    return [1, 2, 3, 4, 5, 8, 9].includes(this.getSelectedPropertyType());
  }

  showFloorLevel(): boolean {
    return [2, 3, 5, 11].includes(this.getSelectedPropertyType());
  }

  showHasElevator(): boolean {
    return this.showNoOfStories() && Number(this.details?.noOfStories || 0) > 1;
  }

  showLandOnlyFields(): boolean {
    return [6, 7].includes(this.getSelectedPropertyType());
  }

  showLandSize(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  showCeilingHeight(): boolean {
    return [4, 5].includes(this.getSelectedPropertyType());
  }

  showBalconySize(): boolean {
    return [1, 2, 3, 8, 11].includes(this.getSelectedPropertyType());
  }

  showCorporateFees(): boolean {
    return [2, 3, 4, 11].includes(this.getSelectedPropertyType());
  }

  showHasGarage(): boolean {
    return [1, 4, 8, 9].includes(this.getSelectedPropertyType());
  }

  showHasStorageCage(): boolean {
    return [2, 3, 4, 5, 11].includes(this.getSelectedPropertyType());
  }

  showAmenities(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showResidentialAmenities(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showUtilityFields(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  showHasCoC(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  getLandShapeLabel(): string {
    const map: Record<number, string> = { 1: 'Regular', 2: 'Irregular', 3: 'Corner', 4: 'Cul-de-sac' };
    return map[this.details?.landShape] || 'N/A';
  }

  getZoningTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Residential', 2: 'Commercial', 3: 'Industrial', 4: 'Mixed Use', 5: 'Agricultural' };
    return map[this.details?.zoningType] || 'N/A';
  }

  getAcTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Ducted', 2: 'Split System', 3: 'Window Unit', 4: 'Multi-Split', 5: 'Portable' };
    return map[this.details?.acType] || 'N/A';
  }

  getAcInstallationTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Ceiling', 2: 'Wall', 3: 'Floor', 4: 'Cassette' };
    return map[this.details?.acInstallationType] || 'N/A';
  }

  getFlooringTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Tiles', 2: 'Hardwood', 3: 'Carpet', 4: 'Laminate', 5: 'Vinyl', 6: 'Concrete', 7: 'Marble', 8: 'Mixed' };
    return map[this.details?.flooringType] || 'N/A';
  }

  getSolarTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Standard', 2: 'Battery Storage', 3: 'Off-grid', 4: 'Hybrid' };
    return map[this.details?.solarType] || 'N/A';
  }

  initSlider() {
    const sliderContainer = this.advertSlider?.nativeElement;
    if (sliderContainer && sliderContainer.children.length > 0) {
      if (this.slider) {
        this.slider.destroy();
      }
      this.slider = tns({
        container: sliderContainer,
        items: 1,
        controls: true,
        mouseDrag: true,
        loop: true,
        rewind: true,
        autoplay: true,
        autoplayButtonOutput: false,
        autoplayTimeout: 3000,
        navPosition: 'bottom',
        controlsText: [
          '<i class="mdi mdi-chevron-left "></i>',
          '<i class="mdi mdi-chevron-right"></i>',
        ],
        nav: false,
        speed: 400,
        gutter: 0,
      });
    }
  }

  ngAfterViewInit() {
    // Slider initialization moved to getAdvert to ensure data is loaded
  }

  ngOnDestroy() {
    if (this.slider) {
      this.slider.destroy();
      this.slider = null;
    }
  }
}
