import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { CategoriesTwoComponent } from '../../../components/categories-two/categories-two.component';
import { PropertiesComponent } from '../../../components/properties/properties.component';
import { CountUpModule } from 'ngx-countup';
import { ClientsComponent } from '../../../components/clients/clients.component';
import { TeamComponent } from '../../../components/team/team.component';
import { GetInTouchComponent } from '../../../components/get-in-tuch/get-in-touch.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AdvertService } from '../../../features/advert/advert.service';
import { RequestModel } from '../../../shared/models/request.model';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface FeaturedProperty {
  id: number;
  image: string;
  name: string;
  sqf: string;
  beds: string;
  baths: string;
  price: string;
  detailLink: string[];
}

interface IntentCard {
  title: string;
  description: string;
  cta: string;
  link: string[];
  icon: string;
}

interface TrustSignal {
  title: string;
  description: string;
  icon: string;
}

interface JourneyStep {
  step: string;
  title: string;
  description: string;
}

interface NeighborhoodSignal {
  title: string;
  detail: string;
  trend: string;
  indicator: 'positive' | 'neutral';
}

@Component({
  selector: 'app-index-eight',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    NavbarFullComponent,
    CategoriesTwoComponent,
    PropertiesComponent,
    CountUpModule,
    ClientsComponent,
    TeamComponent,
    GetInTouchComponent,
    FooterComponent, TranslatePipe],
  templateUrl: './index-eight.component.html',
  styleUrl: './index-eight.component.scss'
})
export class IndexEightComponent implements OnInit {
  featuredProperties: FeaturedProperty[] = [];

  constructor(private advertService: AdvertService) {}

  ngOnInit(): void {
    this.loadFeaturedProperties();
  }

  get featuredSpotlight(): FeaturedProperty[] {
    return this.featuredProperties.slice(0, 3);
  }

  private loadFeaturedProperties(): void {
    const searchQuery: RequestModel = {
      Filters: {},
      Paging: {
        PageNo: 1,
        PageSize: 6
      },
      Sorting: [
        {
          ColumnName: 'price',
          SortOrder: 'asc'
        }
      ]
    };

    this.advertService.getAdverts(searchQuery).subscribe({
      next: (response) => {
        const entities = response?.responseBody?.content?.entities || [];
        this.featuredProperties = entities.slice(0, 6).map((item: any) => this.mapToFeaturedProperty(item));
      },
      error: (err) => {
        console.error('Error loading featured adverts:', err);
      }
    });
  }

  private mapToFeaturedProperty(item: any): FeaturedProperty {
    const advert = item?.advert ?? item?.Advert ?? {};
    const property = item?.property ?? item?.Property ?? {};
    const areaValue = this.pickFirst(
      item?.area,
      item?.Area,
      item?.squareFootage,
      item?.SquareFootage,
      item?.sqf,
      item?.landSize,
      property?.squareFeet,
      property?.SquareFeet,
      'N/A'
    );
    const areaUnit = this.pickFirst(item?.areaUnit, item?.AreaUnit, 'sq ft');
    const minimumPrice = this.toNullableNumber(this.pickFirst(
      item?.minimumPrice,
      item?.MinimumPrice,
      advert?.minimumPrice,
      advert?.MinimumPrice,
      item?.minimumValue,
      advert?.minimumValue,
      property?.value,
      property?.Value
    ));
    const maximumPrice = this.toNullableNumber(this.pickFirst(
      item?.maximumPrice,
      item?.MaximumPrice,
      advert?.maximumPrice,
      advert?.MaximumPrice,
      item?.maximumValue,
      advert?.maximumValue
    ));
    const price = this.buildPriceLabel(
      this.toNullableNumber(this.pickFirst(item?.price, item?.Price, advert?.price, advert?.Price)),
      minimumPrice,
      maximumPrice,
      this.pickFirst(item?.priceRange, item?.PriceRange)
    );

    return {
      id: item?.id || 0,
      image: this.resolveImage(item),
      name: this.pickFirst(item?.title, item?.Title, advert?.title, advert?.Title, item?.name, property?.name, item?.address, 'Property'),
      sqf: `${areaValue} ${areaUnit}`,
      beds: String(this.pickFirst(item?.bedrooms, item?.Bedrooms, item?.bedRooms, item?.BedRooms, property?.bedRooms, item?.beds, item?.noOfRooms, 'N/A')),
      baths: String(this.pickFirst(item?.bathrooms, item?.Bathrooms, item?.bathRooms, item?.BathRooms, property?.bathRooms, item?.baths, item?.noOfBathrooms, 'N/A')),
      price,
      // The code when there is one: it carries the title, which is the half of
      // the URL a search engine can read.
      detailLink: ['/advert', 'details', String(item?.advertCode || item?.id || '')]
    };
  }

  private pickFirst(...values: unknown[]): any {
    for (const value of values) {
      if (value === null || value === undefined) {
        continue;
      }

      if (typeof value === 'string' && value.trim() === '') {
        continue;
      }

      return value;
    }

    return null;
  }

  private toNullableNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private formatLkr(value: number): string {
    return new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(value);
  }

  private buildPriceLabel(
    price: number | null,
    minimumPrice: number | null,
    maximumPrice: number | null,
    fallbackRange?: unknown
  ): string {
    const min = minimumPrice ?? price;
    if (min !== null && min > 0) {
      if (maximumPrice !== null && maximumPrice > min) {
        return `LKR ${this.formatLkr(min)} - ${this.formatLkr(maximumPrice)}`;
      }

      return `LKR ${this.formatLkr(min)}`;
    }

    const fallback = String(fallbackRange ?? '').trim();
    return fallback || 'Contact for Price';
  }

  private resolveImage(item: any): string {
    const files = Array.isArray(item?.files) ? item.files : [];
    if (files.length > 0) {
      const firstWithAbsolute = files.find((file: any) => String(file?.absolutePath || '').trim() !== '');
      if (firstWithAbsolute?.absolutePath) {
        return firstWithAbsolute.absolutePath;
      }

      const firstFile = files[0];
      const fileUrl =
        firstFile?.absolutePath ||
        firstFile?.relativePath ||
        firstFile?.relativeUrl ||
        firstFile?.url ||
        firstFile?.path ||
        firstFile?.fileUrl;

      if (String(fileUrl || '').trim() !== '') {
        return fileUrl;
      }
    }

    const directImageFields = [
      item?.image,
      item?.imageUrl,
      item?.thumbnail,
      item?.photo,
      item?.photoUrl,
      item?.mainImage,
      item?.coverImage,
      item?.propertyImage,
      item?.imagePath,
      item?.imageSrc,
      item?.imageLink
    ];

    for (const value of directImageFields) {
      const normalized = String(value || '').trim();
      if (normalized !== '') {
        return normalized;
      }
    }

    return '/assets/images/property/1.jpg';
  }

  about = [
    {
      image: 'assets/images/rent.png',
      title: 'Rent a House',
      desc: 'Browse verified listings with clear rent terms, amenities and commute-friendly locations.'
    },
    {
      image: 'assets/images/buy.png',
      title: 'Buy a House',
      desc: 'Compare neighborhood quality, value trends and property condition before you decide.'
    },
    {
      image: 'assets/images/sell.png',
      title: 'Sell a House',
      desc: 'Present your property with stronger trust signals and reach serious buyers faster.'
    },
  ];

  intentCards: IntentCard[] = [
    {
      title: 'Rent With Confidence',
      description: 'See verified address history, renter profile readiness and clear move-in expectations.',
      cta: 'Explore Rentals',
      link: ['/advert', 'explore'],
      icon: 'mdi-home-city-outline'
    },
    {
      title: 'Buy Smarter',
      description: 'Use better context around price, locality and property quality to avoid costly mistakes.',
      cta: 'Find Homes To Buy',
      link: ['/property', 'explore'],
      icon: 'mdi-trending-up'
    },
    {
      title: 'List And Convert Faster',
      description: 'Publish complete, trustworthy listings that reduce hesitation and increase quality inquiries.',
      cta: 'Add Your Listing',
      link: ['/property', 'add'],
      icon: 'mdi-bullhorn-outline'
    }
  ];

  trustSignals: TrustSignal[] = [
    {
      title: 'Trust-First Listing Structure',
      description: 'Complete listing fields, richer profile context and document-backed sections boost confidence.',
      icon: 'mdi-shield-check-outline'
    },
    {
      title: 'Decision-Ready Information',
      description: 'People decide faster when key details are visible at a glance, not hidden across pages.',
      icon: 'mdi-file-search-outline'
    },
    {
      title: 'Lower Choice Anxiety',
      description: 'Clear categories, guided paths and evidence markers reduce uncertainty and drop-offs.',
      icon: 'mdi-head-lightbulb-outline'
    }
  ];

  journeySteps: JourneyStep[] = [
    {
      step: '01',
      title: 'Set Your Intent',
      description: 'Start with Buy, Rent, or Sell so the platform tailors what to show first.'
    },
    {
      step: '02',
      title: 'Evaluate With Context',
      description: 'Compare options using meaningful cues like profile completeness and locality indicators.'
    },
    {
      step: '03',
      title: 'Act With Confidence',
      description: 'Contact, apply, or list with less friction through clearer expectations and stronger trust.'
    }
  ];

  neighborhoodSignals: NeighborhoodSignal[] = [
    {
      title: 'Walkability & Daily Access',
      detail: 'Food stores, schools, and transport links highlighted early for practical living fit.',
      trend: 'High Relevance',
      indicator: 'positive'
    },
    {
      title: 'Price Stability Pulse',
      detail: 'Signals that help distinguish emotional picks from sustainable long-term value.',
      trend: 'Balanced',
      indicator: 'neutral'
    },
    {
      title: 'Lifestyle Match Quality',
      detail: 'Family-friendly, professional, and low-noise preferences are easier to align.',
      trend: 'Strong Match',
      indicator: 'positive'
    }
  ];

  counterData = [
    {
      target: 1548,
      name: 'Properties Sold'
    },
    {
      target: 25,
      name: 'Industry Awards'
    },
    {
      target: 9,
      name: 'Years Experience'
    },
  ];

  logoImage = [
    '/assets/images/client/amazon.svg',
    '/assets/images/client/google.svg',
    '/assets/images/client/lenovo.svg',
    '/assets/images/client/paypal.svg',
    '/assets/images/client/shopify.svg',
    '/assets/images/client/spotify.svg',
  ];
}
