import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { UserScheduledInspectionDto, UserService } from '../user.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

export interface CombinedInspectionItem {
  advertId: number;
  advertTitle: string;
  coverImage: string;
  propertyLocation: string;
  inspectionId: number;
  startTime: string;
  endTime: string;
  isAttended: boolean;
  isCreatedByUser: boolean;
}

@Component({
  selector: 'app-user-inspections',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-inspections.component.html',
  styleUrl: './user-inspections.component.scss'
})
export class UserInspectionsComponent implements OnInit {
  inspections: CombinedInspectionItem[] = [];
  isLoading = false;
  loadError = '';

  constructor(private userService: UserService) {}

  ngOnInit(): void {
    this.loadInspections();
  }

  getCardImage(item: CombinedInspectionItem): string {
    return String(item.coverImage || '').trim() || '/assets/images/property/1.jpg';
  }

  getStatusLabel(item: CombinedInspectionItem): string {
    if (item.isCreatedByUser) return "You're Hosting";
    return item.isAttended ? 'Attended' : 'Scheduled';
  }

  getStatusClass(item: CombinedInspectionItem): string {
    if (item.isCreatedByUser) return 'is-creator';
    return item.isAttended ? 'is-attended' : 'is-scheduled';
  }

  hasDirections(item: CombinedInspectionItem): boolean {
    return String(item.propertyLocation || '').trim() !== '';
  }

  getDirectionsUrl(item: CombinedInspectionItem): string {
    const destination = encodeURIComponent(String(item.propertyLocation || '').trim());
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    });
  }

  formatTime(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) return '--';
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  trackByKey(index: number, item: CombinedInspectionItem): string {
    return `${item.isCreatedByUser ? 'own' : 'joined'}-${item.inspectionId || index}`;
  }

  private loadInspections(): void {
    const authUser = this.readStoredAuthUser();
    const userCode = this.resolveCurrentUserCode(authUser);

    this.isLoading = true;
    this.loadError = '';

    const inspections$ = userCode
      ? this.userService.getUserScheduledInspections(userCode).pipe(catchError(() => of([])))
      : of([]);

    inspections$.subscribe({
      next: (inspections) => {
        const items: CombinedInspectionItem[] = (Array.isArray(inspections) ? inspections : [])
          .filter((i: UserScheduledInspectionDto) => i && i.isDeleted !== true && i.isActive !== false)
          .map((i: UserScheduledInspectionDto): CombinedInspectionItem => ({
            advertId: Number(i.advertId),
            advertTitle: String(i.advertTitle || 'Advert'),
            coverImage: String(i.coverImage || ''),
            propertyLocation: String(i.propertyLocation || ''),
            inspectionId: Number(i.inspectionId),
            startTime: String(i.scheduledStartTime || ''),
            endTime: String(i.scheduledEndTime || ''),
            isAttended: Boolean(i.isInspectionAttended),
            isCreatedByUser: this.isCreatorOfSchedule(i)
          }));

        this.inspections = items.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.loadError = 'Failed to load inspections.';
      }
    });
  }

  private isCreatorOfSchedule(item: UserScheduledInspectionDto): boolean {
    const raw = item?.isHost;
    if (typeof raw === 'boolean') {
      return raw;
    }

    const normalized = String(raw ?? '').trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return false;
  }

  private resolveCurrentUserCode(authUser: any): string | null {
    const candidates = [
      authUser?.userCode,
      authUser?.UserCode,
      authUser?.usercode,
      localStorage.getItem('userCode'),
      sessionStorage.getItem('userCode')
    ];
    for (const c of candidates) {
      const v = String(c || '').trim();
      if (v) return v;
    }
    return null;
  }

  private readStoredAuthUser(): any {
    const raw = localStorage.getItem('authUser') || sessionStorage.getItem('authUser');
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }
}
