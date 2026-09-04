import { CommonModule } from '@angular/common';
import { Component, HostBinding, Input, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, map } from 'rxjs/operators';
import { of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  NearbyPlace, formatDistance, placeIcon, placeLabel
} from '../../services/nearby-places.service';

/**
 * What is around a listing, on its details page.
 *
 * Two different claims share this panel and it is careful to keep them apart.
 * A listing with a pin says "Royal College is 300 m away" - a measured fact
 * about this property. One without a pin can only say "Royal College is in
 * Colombo 7" - a fact about the neighbourhood. The heading changes and the
 * distances disappear, because presenting the second as the first would have
 * the listing imply a closeness nobody established.
 */
@Component({
  selector: 'app-nearby-places-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './nearby-places-panel.component.html',
  styleUrl: './nearby-places-panel.component.scss'
})
export class NearbyPlacesPanelComponent implements OnInit {
  private readonly http = inject(HttpClient);

  @Input({ required: true }) advertId!: number;

  /**
   * Collapses the host when there is nothing to draw.
   *
   * A CSS :empty rule was not enough: Angular leaves a comment anchor where an
   * *ngIf used to be, and the host still carried its own margin - which showed
   * on the details page as a blank white gap between the description and the
   * property details. Binding the display outright is decided by the same
   * condition the template uses, so the two cannot disagree.
   */
  @HostBinding('style.display')
  get hostDisplay(): string {
    return this.isLoading || !this.places.length ? 'none' : 'block';
  }

  /** How many to show before the list collapses behind a "show all". */
  @Input() previewCount = 8;

  places: NearbyPlace[] = [];
  matchedByCity = false;
  cityName: string | null = null;
  isLoading = true;
  showAll = false;

  readonly icon = placeIcon;
  readonly label = placeLabel;
  readonly distance = formatDistance;

  ngOnInit(): void {
    if (!this.advertId) {
      this.isLoading = false;
      return;
    }

    this.http
      .get<any>(`${environment.advertUrl}places/advert/${this.advertId}`)
      .pipe(
        map(res => res?.responseBody?.content),

        // Silently empty. This decorates a listing; a directory that is
        // briefly unreachable should not put an error on somebody's property
        // page.
        catchError(() => of(null))
      )
      .subscribe(content => {
        this.places = content?.places || [];
        this.matchedByCity = !!content?.matchedByCity;
        this.cityName = content?.cityName || null;
        this.isLoading = false;
      });
  }

  get heading(): string {
    return this.matchedByCity
      ? `Places in ${this.cityName || 'this area'}`
      : 'What’s nearby';
  }

  get subheading(): string {
    return this.matchedByCity
      ? 'This listing has no exact pin, so these are places in the same city rather than measured distances.'
      : 'Distances are straight-line from the listing’s location.';
  }

  get visible(): NearbyPlace[] {
    return this.showAll ? this.places : this.places.slice(0, this.previewCount);
  }

  get hiddenCount(): number {
    return Math.max(0, this.places.length - this.previewCount);
  }

  /**
   * The places grouped by kind, so eight schools read as "Schools" once rather
   * than as eight separate rows saying the same word.
   */
  get grouped(): { type: string; places: NearbyPlace[] }[] {
    const buckets = new Map<string, NearbyPlace[]>();

    for (const place of this.visible) {
      const list = buckets.get(place.placeType) || [];
      list.push(place);
      buckets.set(place.placeType, list);
    }

    return [...buckets.entries()]
      .map(([type, places]) => ({ type, places }))
      .sort((a, b) => b.places.length - a.places.length);
  }

  displayName(place: NearbyPlace): string {
    return (place.name || '').trim() || this.label(place.placeType);
  }

  trackByType(_: number, group: { type: string }): string {
    return group.type;
  }

  trackById(_: number, place: NearbyPlace): number {
    return place.id;
  }
}
