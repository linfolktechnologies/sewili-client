import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ExistingProperty } from '../../services/address-search.service';

/**
 * "There is already a property at this address."
 *
 * Shown when somebody picks an address that another advert has already used.
 * The advert endpoint has always reused the property at an address — quietly —
 * so this changes nothing about what is saved; it stops the reuse being a
 * surprise, and offers the details rather than making the person type them
 * again.
 *
 * Photographs first. Somebody recognises a house from a picture faster than
 * from "3 bed, 2 bath, 1,850 sq ft", and the question being asked is "is this
 * your place?".
 *
 * Attach fills the form in from the property. Cancel closes and leaves what
 * they typed alone — the advert still lands on the same property either way,
 * because that is how the endpoint has always worked.
 */
@Component({
  selector: 'app-existing-property-dialog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './existing-property-dialog.component.html',
  styleUrl: './existing-property-dialog.component.scss'
})
export class ExistingPropertyDialogComponent {
  @Input() property: ExistingProperty | null = null;

  /** The address that was picked, so the dialog can name what it is asking about. */
  @Input() addressLabel = '';

  @Output() attached = new EventEmitter<ExistingProperty>();
  @Output() cancelled = new EventEmitter<void>();

  activeImage = 0;

  get images(): string[] {
    return this.property?.images ?? [];
  }

  get facts(): { icon: string; label: string }[] {
    const property = this.property;

    if (!property) {
      return [];
    }

    const facts: { icon: string; label: string }[] = [];

    if (property.propertyType) {
      facts.push({ icon: 'mdi-home-outline', label: this.spaced(property.propertyType) });
    }

    if (property.bedRooms) {
      facts.push({ icon: 'mdi-bed-outline', label: `${property.bedRooms} bed` });
    }

    if (property.bathRooms) {
      facts.push({ icon: 'mdi-shower', label: `${property.bathRooms} bath` });
    }

    if (property.squareFeet) {
      facts.push({
        icon: 'mdi-ruler-square',
        label: `${Math.round(property.squareFeet).toLocaleString()} sq ft`
      });
    }

    if (property.noOfStories) {
      facts.push({ icon: 'mdi-stairs', label: `${property.noOfStories} storey` });
    }

    if (property.yearBuilt) {
      facts.push({ icon: 'mdi-calendar-outline', label: `Built ${property.yearBuilt}` });
    }

    return facts;
  }

  /** "SellPrivate" reads as a database value; "Sell Private" reads as English. */
  spaced(value: string): string {
    return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  show(index: number): void {
    this.activeImage = index;
  }

  /** Hides a broken picture rather than leaving a torn-image icon in a dialog. */
  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }

  attach(): void {
    if (this.property) {
      this.attached.emit(this.property);
    }
  }

  cancel(): void {
    this.cancelled.emit();
  }
}
