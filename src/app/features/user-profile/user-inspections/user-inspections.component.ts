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

  /**
   * Whether the slot is over. Measured from the END, not the start: an
   * inspection running right now is the one thing on this page somebody might
   * be standing outside for, and calling it expired would send them home.
   *
   * An unreadable date is treated as not expired - saying "expired" about a
   * date we could not read would be a guess, and the hopeful guess is safer.
   */
  isExpired(item: CombinedInspectionItem): boolean {
    const ends = new Date(String(item.endTime || item.startTime || '').trim()).getTime();
    return Number.isNaN(ends) ? false : ends < Date.now();
  }

  getStatusLabel(item: CombinedInspectionItem): string {
    // Having turned up outranks the clock: "Attended" is a fact about this
    // person, "Expired" only says the date has gone by.
    if (item.isAttended) return 'Attended';
    if (this.isExpired(item)) return 'Expired';
    if (item.isCreatedByUser) return "You're Hosting";
    return 'Scheduled';
  }

  getStatusClass(item: CombinedInspectionItem): string {
    if (item.isAttended) return 'is-attended';
    if (this.isExpired(item)) return 'is-expired';
    if (item.isCreatedByUser) return 'is-creator';
    return 'is-scheduled';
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

        // What is still to come, soonest first, then what has been and gone,
        // most recent first. Sorting purely by date put every expired slot at
        // the top of the page, so the next inspection somebody actually has to
        // turn up to was the hardest thing on the screen to find.
        this.inspections = items.sort((a, b) => {
          const aExpired = this.isExpired(a);
          const bExpired = this.isExpired(b);
          if (aExpired !== bExpired) return aExpired ? 1 : -1;

          const aStarts = new Date(a.startTime).getTime();
          const bStarts = new Date(b.startTime).getTime();
          return aExpired ? bStarts - aStarts : aStarts - bStarts;
        });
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
