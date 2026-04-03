import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-user-applications',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-applications.component.html',
  styleUrl: './user-applications.component.scss'
})
export class UserApplicationsComponent {
  applications = [
    {
      id: 11,
      advertId: 101,
      title: 'Two Bedroom Apartment in Wellawatte',
      address: 'Marine Drive, Colombo 06',
      rent: '185,000',
      area: 980,
      areaUnit: 'sq ft',
      bedrooms: 2,
      bathrooms: 2,
      image: 'assets/images/property/4.jpg',
      status: 'under-review',
      submittedOn: '2026-03-22'
    },
    {
      id: 12,
      advertId: 102,
      title: 'Studio Apartment in Nugegoda',
      address: 'High Level Road, Nugegoda',
      rent: '95,000',
      area: 520,
      areaUnit: 'sq ft',
      bedrooms: 1,
      bathrooms: 1,
      image: 'assets/images/property/5.jpg',
      status: 'shortlisted',
      submittedOn: '2026-03-21'
    },
    {
      id: 13,
      advertId: 103,
      title: 'Family House for Rent in Kotte',
      address: 'Rajagiriya Road, Sri Jayawardenepura',
      rent: '240,000',
      area: 1800,
      areaUnit: 'sq ft',
      bedrooms: 3,
      bathrooms: 2,
      image: 'assets/images/property/6.jpg',
      status: 'inspection-booked',
      submittedOn: '2026-03-19'
    }
  ];

  getStatusLabel(status: string): string {
    if (status === 'under-review') return 'Under Review';
    if (status === 'shortlisted') return 'Shortlisted';
    if (status === 'inspection-booked') return 'Inspection Booked';
    return 'Applied';
  }
}
