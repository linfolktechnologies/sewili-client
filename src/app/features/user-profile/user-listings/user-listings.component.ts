import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-user-listings',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-listings.component.html',
  styleUrl: './user-listings.component.scss'
})
export class UserListingsComponent {
  mockListings = [
    {
      id: 1,
      title: 'Luxury Villa in Colombo 7',
      address: '123 Horton Place, Colombo',
      price: '150,000,000',
      area: 4500,
      areaUnit: 'sq ft',
      bedrooms: 5,
      bathrooms: 4,
      rating: 5,
      reviewCount: 12,
      image: 'assets/images/property/1.jpg',
      status: 'approved'
    },
    {
      id: 2,
      title: 'Modern Apartment in Nawala',
      address: '45 Lake Road, Nawala',
      price: '45,000,000',
      area: 1200,
      areaUnit: 'sq ft',
      bedrooms: 2,
      bathrooms: 2,
      rating: 4.8,
      reviewCount: 34,
      image: 'assets/images/property/2.jpg',
      status: 'rejected',
      rejectedOn: '2026-03-25',
      rejectionSummary: 'Category mismatch and missing proof documents.'
    },
    {
      id: 3,
      title: 'Commercial Office Space',
      address: '77 Galle Road, Colombo 3',
      price: '210,000,000',
      area: 8000,
      areaUnit: 'sq ft',
      bedrooms: 0,
      bathrooms: 8,
      rating: 4.5,
      reviewCount: 8,
      image: 'assets/images/property/3.jpg',
      status: 'pending'
    }
  ];

  getListingRoute(item: any): any[] {
    if (item.status === 'rejected') {
      return ['/user-profile', 'listings', 'rejection', item.id];
    }
    return ['/advert', 'details', item.id];
  }

  getStatusLabel(status: string): string {
    if (status === 'rejected') return 'Rejected';
    if (status === 'approved') return 'Approved';
    if (status === 'pending') return 'Pending Review';
    return 'Unknown';
  }
}
