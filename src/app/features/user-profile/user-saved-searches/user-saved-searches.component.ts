import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { UserSavedSearchDto, UserService } from '../user.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface SavedSearchItem {
  id: number;
  name: string;
  email: string;
  userId: number;
  mode: 'all' | 'rent' | 'buy' | 'auction';
  filters: Record<string, unknown>;
  savedAt: string;
  createdOn: string;
  createdBy: number;
  savedSearch: string;
}

@Component({
  selector: 'app-user-saved-searches',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-saved-searches.component.html',
  styleUrl: './user-saved-searches.component.scss'
})
export class UserSavedSearchesComponent implements OnInit {
  private readonly storageKey = 'savedAdvertSearches';

  savedSearches: SavedSearchItem[] = [];

  constructor(
    @Inject(PLATFORM_ID) private readonly platformId: Object,
    private readonly router: Router,
    private readonly userService: UserService
  ) {}

  ngOnInit(): void {
    this.loadSavedSearches();
  }

  loadSavedSearches(): void {
    if (!isPlatformBrowser(this.platformId)) {
      this.savedSearches = [];
      return;
    }

    this.userService.getUserSavedSearches().subscribe({
      next: (items) => {
        this.savedSearches = items
          .map((item) => this.mapSavedSearchItem(item))
          .filter((item): item is SavedSearchItem => item !== null);
        this.writeLocalCache(this.savedSearches);
      },
      error: () => {
        this.savedSearches = this.readLocalCache();
      }
    });
  }

  removeSavedSearch(index: number): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const item = this.savedSearches[index];
    if (!item || item.id <= 0) {
      return;
    }

    this.userService.deleteUserSavedSearch(item.id).subscribe({
      next: () => {
        const next = this.savedSearches.filter((_, i) => i !== index);
        this.savedSearches = next;
        localStorage.setItem(this.storageKey, JSON.stringify(next));
      }
    });
  }

  clearAll(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.savedSearches = [];
    localStorage.removeItem(this.storageKey);
  }

  openSearch(item: SavedSearchItem): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('savedAdvertSearchDraft', JSON.stringify({
        mode: item.mode,
        filters: item.filters,
        savedAt: item.savedAt || item.createdOn
      }));
    }

    this.router.navigate(['/advert/explore'], {
      queryParams: item.mode && item.mode !== 'all' ? { mode: item.mode } : undefined
    });
  }

  getModeLabel(mode: SavedSearchItem['mode']): string {
    switch (mode) {
      case 'rent':
        return 'Rent';
      case 'buy':
        return 'Sell';
      case 'auction':
        return 'Auction';
      default:
        return 'All Listings';
    }
  }

  getFilterEntries(filters: Record<string, unknown>): Array<{ key: string; value: string }> {
    return Object.entries(filters)
      .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '' && value !== false)
      .map(([key, value]) => ({
        key: this.humanizeKey(key),
        value: String(value)
      }))
      .slice(0, 8);
  }

  formatSavedAt(value: string): string {
    const timestamp = new Date(value);
    if (Number.isNaN(timestamp.getTime())) {
      return 'Saved recently';
    }

    return timestamp.toLocaleString('en-LK', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  private normalizeMode(mode: unknown): SavedSearchItem['mode'] {
    const normalized = String(mode || 'all').toLowerCase();
    if (normalized === 'rent' || normalized === 'buy' || normalized === 'auction') {
      return normalized;
    }

    return 'all';
  }

  private normalizeFilters(filters: unknown): Record<string, unknown> {
    if (!filters || typeof filters !== 'object' || Array.isArray(filters)) {
      return {};
    }

    return filters as Record<string, unknown>;
  }

  private mapSavedSearchItem(item: UserSavedSearchDto): SavedSearchItem | null {
    const parsed = this.parseSavedSearchString(item.savedSearch);
    if (!parsed) {
      return null;
    }

    return {
      id: item.id,
      name: item.name,
      email: item.email,
      userId: item.userId,
      mode: this.normalizeMode(parsed.mode),
      filters: this.normalizeFilters(parsed.filters),
      savedAt: String(parsed.savedAt || item.createdOn || '').trim(),
      createdOn: item.createdOn,
      createdBy: item.createdBy,
      savedSearch: item.savedSearch
    };
  }

  private parseSavedSearchString(value: string): { mode?: unknown; filters?: unknown; savedAt?: unknown } | null {
    try {
      const parsed = JSON.parse(String(value || '{}'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as { mode?: unknown; filters?: unknown; savedAt?: unknown }
        : null;
    } catch {
      return null;
    }
  }

  private writeLocalCache(items: SavedSearchItem[]): void {
    localStorage.setItem(this.storageKey, JSON.stringify(items));
  }

  private readLocalCache(): SavedSearchItem[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      const parsed = JSON.parse(String(raw || '[]'));
      return Array.isArray(parsed) ? parsed as SavedSearchItem[] : [];
    } catch {
      return [];
    }
  }

  private humanizeKey(key: string): string {
    return key
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^./, (char) => char.toUpperCase());
  }
}
