import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AdvertService, PropertyCategoryCount } from '../../features/advert/advert.service';

/** How a category looks. What it searches for, and how many it holds, come from the server. */
interface CategoryCard {
  key: string;
  image: string;
  icon: string;

  /** Only until the server answers, or if it cannot: the server's list is the one that counts. */
  fallbackTypes: number[];
}

const CARDS: CategoryCard[] = [
  { key: 'houses', image: 'assets/images/property/houses.webp', icon: 'mdi-home-outline', fallbackTypes: [1, 8, 9] },
  { key: 'apartments', image: 'assets/images/property/residential.webp', icon: 'mdi-office-building-outline', fallbackTypes: [2, 3, 11] },
  { key: 'land', image: 'assets/images/property/land.webp', icon: 'mdi-terrain', fallbackTypes: [6, 7] },
  { key: 'commercial', image: 'assets/images/property/commercial.webp', icon: 'mdi-storefront-outline', fallbackTypes: [4, 5] },
  { key: 'rooms', image: 'assets/images/property/rooms.webp', icon: 'mdi-bed-outline', fallbackTypes: [10] }
];

/**
 * "Listing categories" on the home page: the kinds of property listed on
 * Sewili, each with how many are live right now, each opening the search for
 * exactly what it counted.
 *
 * The numbers are the search's own - published, active, from an owner whose
 * account is live - so a card never promises more than clicking it shows.
 */
@Component({
  selector: 'app-categories-two',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './categories-two.component.html',
  styleUrl: './categories-two.component.scss'
})
export class CategoriesTwoComponent implements OnInit {
  private readonly adverts = inject(AdvertService);

  readonly cards = CARDS;

  /** By key, once the server has answered; empty until then (or if it could not). */
  counts: Record<string, PropertyCategoryCount> = {};
  loaded = false;

  ngOnInit(): void {
    this.adverts.getCategoryCounts().subscribe((list) => {
      this.counts = Object.fromEntries((list ?? []).map((item) => [item.key, item]));
      this.loaded = true;
    });
  }

  /** The search a card opens: the server's types for it, or the fallback until then. */
  queryFor(card: CategoryCard): Record<string, number[]> {
    return { PropertyTypes: this.counts[card.key]?.propertyTypes ?? card.fallbackTypes };
  }

  countKey(card: CategoryCard): string {
    const count = this.counts[card.key]?.count ?? 0;
    return count === 0 ? 'home.categories.countNone' : count === 1 ? 'home.categories.countOne' : 'home.categories.countMany';
  }

  hasCount(card: CategoryCard): boolean {
    return this.counts[card.key] !== undefined;
  }

  countOf(card: CategoryCard): number {
    return this.counts[card.key]?.count ?? 0;
  }
}
