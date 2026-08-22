import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlaceLinePipe } from '../../../shared/i18n/translate.pipe';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-listing-rejection',
  standalone: true,
  imports: [CommonModule, RouterLink, PlaceLinePipe, TranslatePipe],
  templateUrl: './listing-rejection.component.html',
  styleUrl: './listing-rejection.component.scss'
})
export class ListingRejectionComponent {
  rejectionDetails: any;

  private mockRejections: Record<number, any> = {
    2: {
      listing: {
        id: 2,
        title: 'Modern Apartment in Nawala',
        category: 'House',
        advertType: 'Sell Private',
        address: '45 Lake Road, Nawala',
        submittedOn: '2026-03-24',
        image: 'assets/images/property/2.jpg',
        description: 'Modern unit with open living area, two bedrooms and attached bathrooms close to city center.',
        price: 'LKR 45,000,000',
        area: '1200 sq ft',
      },
      moderator: {
        name: 'Content Review Team',
        status: 'Rejected',
        reviewedOn: '2026-03-25'
      },
      reasons: [
        {
          title: 'Category should be corrected',
          detail: 'This listing appears to be a business-oriented property type and does not match the selected House category.',
          suggestion: 'Business Property (Commercial)'
        },
        {
          title: 'Listing description contains unclear formatting',
          detail: 'Description includes repeated separators and inconsistent sentence structure that may confuse buyers.',
          suggestion: 'Rewrite description in concise paragraph format with clear feature bullets.'
        },
        {
          title: 'Mandatory supporting proof missing',
          detail: 'Ownership and zoning support documents were not attached for this listing.',
          suggestion: 'Attach ownership proof and zoning approval before resubmission.'
        }
      ]
    }
  };

  constructor(private route: ActivatedRoute) {}

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id') || 0);
    this.rejectionDetails = this.mockRejections[id] || this.mockRejections[2];
  }
}
