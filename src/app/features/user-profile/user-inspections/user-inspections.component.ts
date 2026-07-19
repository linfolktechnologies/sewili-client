import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserScheduledInspectionDto, UserService } from '../user.service';

@Component({
  selector: 'app-user-inspections',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-inspections.component.html',
  styleUrl: './user-inspections.component.scss'
})
export class UserInspectionsComponent {
  inspections: UserScheduledInspectionDto[] = [];
  isLoading = false;
  loadError = '';

  constructor(private userService: UserService) {}

  ngOnInit(): void {
    this.loadInspections();
  }

  getCardImage(item: UserScheduledInspectionDto): string {
    return String(item.coverImage || '').trim() || '/assets/images/property/1.jpg';
  }

  getStatusLabel(item: UserScheduledInspectionDto): string {
    if (item.isInspectionAttended) {
      return 'Attended';
    }

    return 'Scheduled';
  }

  getStatusClass(item: UserScheduledInspectionDto): string {
    return item.isInspectionAttended ? 'is-attended' : 'is-scheduled';
  }

  hasDirections(item: UserScheduledInspectionDto): boolean {
    return String(item?.propertyLocation || '').trim() !== '';
  }

  getDirectionsUrl(item: UserScheduledInspectionDto): string {
    const destination = encodeURIComponent(String(item?.propertyLocation || '').trim());
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
  }

  formatDateTime(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    return date.toLocaleString('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }

  trackByInspectionId(index: number, item: UserScheduledInspectionDto): number {
    return Number(item.inspectionId) || index;
  }

  private loadInspections(): void {
    const userCode = this.resolveCurrentUserCode();
    if (!userCode) {
      this.loadError = 'Unable to identify user. Please sign in again.';
      return;
    }

    this.isLoading = true;
    this.loadError = '';

    this.userService.getUserScheduledInspections(userCode).subscribe({
      next: (items) => {
        this.inspections = Array.isArray(items)
          ? items.filter((item) => item && item.isDeleted !== true && item.isActive !== false)
          : [];
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
        this.inspections = [];
        this.loadError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Failed to load scheduled inspections.'
        ).trim();
      }
    });
  }

  private resolveCurrentUserCode(): string | null {
    const authUser = this.readStoredAuthUser();
    const candidates = [
      authUser?.userCode,
      authUser?.UserCode,
      authUser?.usercode,
      localStorage.getItem('userCode'),
      sessionStorage.getItem('userCode')
    ];

    for (const candidate of candidates) {
      const normalized = String(candidate || '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return null;
  }

  private readStoredAuthUser(): any {
    const raw = localStorage.getItem('authUser') || sessionStorage.getItem('authUser');
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}
