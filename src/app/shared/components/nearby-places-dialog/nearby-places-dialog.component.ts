import { CommonModule } from '@angular/common';
import {
  Component, EventEmitter, Input, OnInit, Output, inject
} from '@angular/core';
import {
  NearbyPlace, NearbyPlacesService, formatDistance, placeIcon, placeLabel
} from '../../services/nearby-places.service';

/**
 * What is near the pin, for the advertiser to confirm.
 *
 * The directory can say what is within eight kilometres of a point. It cannot
 * say what is worth mentioning: a school on the far side of a river is close
 * on paper and irrelevant in practice, and a hotel next door is a fact about
 * the neighbourhood that the person selling a family home may not want in
 * their listing at all.
 *
 * So the platform proposes and the person who knows the property disposes.
 * Everything the search found starts confirmed and the advertiser takes out
 * what does not belong - reviewing by exception, because the search has
 * already established these are within eight kilometres and the only thing
 * the advertiser knows better is which of them a buyer would not care about.
 */
@Component({
  selector: 'app-nearby-places-dialog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './nearby-places-dialog.component.html',
  styleUrl: './nearby-places-dialog.component.scss'
})
export class NearbyPlacesDialogComponent implements OnInit {
  private readonly nearby = inject(NearbyPlacesService);

  /** The pin the distances are measured from. */
  @Input({ required: true }) latitude!: number;
  @Input({ required: true }) longitude!: number;

  /** How far to look. Eight kilometres unless the caller says otherwise. */
  @Input() radiusKm = 8;

  /**
   * Set when an existing advert is being edited, so what was confirmed last
   * time comes back already ticked.
   */
  @Input() advertId: number | null = null;

  /** The ids the advertiser confirmed, in the order the list showed them. */
  @Output() saved = new EventEmitter<number[]>();
  @Output() dismissed = new EventEmitter<void>();

  places: NearbyPlace[] = [];
  isLoading = true;

  /**
   * What has been decided, by place id: true to keep, false to leave out.
   *
   * A removed row is struck through rather than deleted from the list, so a
   * mis-click is undone by the button beside it. A row that vanishes cannot be
   * got back without closing the panel and starting again.
   */
  private decisions = new Map<number, boolean>();

  readonly icon = placeIcon;
  readonly label = placeLabel;
  readonly distance = formatDistance;

  ngOnInit(): void {
    this.nearby
      .search(this.latitude, this.longitude, this.radiusKm, this.advertId)
      .subscribe(places => {
        this.places = places;

        // Everything starts confirmed.
        //
        // It began the other way round - nothing ticked, the advertiser saying
        // yes to each - and that reads as a list rather than as a question.
        // Somebody who agrees with all eight entries has no reason to click
        // eight times, so they read it, press Save, and save nothing.
        //
        // Reviewing by exception is the honest shape of the task: the search
        // has already decided these are within eight kilometres, and the only
        // thing the advertiser knows better is which of them do not belong.
        for (const place of places) {
          this.decisions.set(place.id, true);
        }

        this.isLoading = false;
      });
  }

  /** The kinds present, so the list can be filtered down to one of them. */
  get placeTypes(): string[] {
    return [...new Set(this.places.map(p => p.placeType))].sort(
      (a, b) => this.label(a).localeCompare(this.label(b))
    );
  }

  activeType: string | null = null;

  get visiblePlaces(): NearbyPlace[] {
    return this.activeType
      ? this.places.filter(p => p.placeType === this.activeType)
      : this.places;
  }

  filterBy(type: string | null): void {
    this.activeType = this.activeType === type ? null : type;
  }

  isConfirmed(place: NearbyPlace): boolean {
    return this.decisions.get(place.id) === true;
  }

  isRemoved(place: NearbyPlace): boolean {
    return this.decisions.get(place.id) === false;
  }

  confirm(place: NearbyPlace): void {
    this.decisions.set(place.id, true);
  }

  remove(place: NearbyPlace): void {
    this.decisions.set(place.id, false);
  }

  get confirmedCount(): number {
    return [...this.decisions.values()].filter(Boolean).length;
  }

  get removedCount(): number {
    return [...this.decisions.values()].filter(v => v === false).length;
  }

  /** Confirms everything of one kind at once - all six schools, say. */
  confirmAllVisible(): void {
    for (const place of this.visiblePlaces) {
      this.decisions.set(place.id, true);
    }
  }

  /** Puts everything back, for somebody who removed too much. */
  restoreAll(): void {
    for (const place of this.places) {
      this.decisions.set(place.id, true);
    }
  }

  /** Takes out everything currently shown - all the guest houses, say. */
  removeAllVisible(): void {
    for (const place of this.visiblePlaces) {
      this.decisions.set(place.id, false);
    }
  }

  save(): void {
    const ids = this.places
      .filter(p => this.decisions.get(p.id) === true)
      .map(p => p.id);

    this.saved.emit(ids);
  }

  dismiss(): void {
    this.dismissed.emit();
  }

  /**
   * What to call a place that has no recorded name.
   *
   * "School" rather than "Unnamed": the kind is the useful half, and the row
   * is worth confirming even when OpenStreetMap never recorded what it is
   * called.
   */
  displayName(place: NearbyPlace): string {
    return (place.name || '').trim() || this.label(place.placeType);
  }

  trackById(_: number, place: NearbyPlace): number {
    return place.id;
  }
}
