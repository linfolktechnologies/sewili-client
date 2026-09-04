import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { PaymentService, SlotVideographer } from '../../../shared/services/payment.service';

/**
 * Everyone who can be booked to come and shoot, with what people made of them.
 *
 * Ordered by rating, then by how much work they have actually done. A single
 * five-star review is a weaker claim than forty shoots at 4.6, and sorting on
 * the average alone would put the former above the latter for good.
 */
@Component({
  selector: 'app-videographer-list',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './videographer-list.component.html',
  styleUrl: './videographer-list.component.scss'
})
export class VideographerListComponent implements OnInit {
  crew: SlotVideographer[] = [];
  isLoading = true;
  loadError = '';

  constructor(private paymentService: PaymentService) { }

  ngOnInit(): void {
    this.paymentService.getVideographers().subscribe({
      next: (crew) => {
        this.crew = crew ?? [];
        this.isLoading = false;
      },
      error: () => {
        this.loadError = 'The videographer list could not be loaded.';
        this.isLoading = false;
      }
    });
  }

  /** Whole stars, so a 4.2 draws four. */
  stars(rating: number): number[] {
    const filled = Math.round(rating);
    return [1, 2, 3, 4, 5].map((star) => (star <= filled ? 1 : 0));
  }
}
