import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import { DialogService } from '../../../shared/services/dialog.service';
import {
  HostedInspection,
  InspectionAttendanceStatus,
  InspectionAttendee,
  InspectionService,
  InspectionUserActionDto,
  UpdateInspectionAttendanceDto
} from '../inspection.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-inspection-details',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent, TranslatePipe],
  templateUrl: './inspection-details.component.html',
  styleUrl: './inspection-details.component.scss'
})
export class InspectionDetailsComponent implements OnInit {
  inspectionId = 0;
  advertId = 0;
  advertTitle = '';
  coverImage = '';
  inspectionCode = '';
  startDate = '';
  endDate = '';

  attendees: InspectionAttendee[] = [];

  isLoading = true;
  notFound = false;
  loadError = '';
  statusMessage = '';
  statusError = '';
  pendingAttendeeId = 0;
  isCancellingSlot = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private inspectionService: InspectionService,
    private dialogService: DialogService
  ) { }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id') || 0);
    this.inspectionId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : 0;

    if (this.inspectionId <= 0) {
      this.router.navigate(['/404']);
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.loadInspection();
  }

  get registeredCount(): number {
    return this.attendees.length;
  }

  get attendedCount(): number {
    return this.attendees.filter((attendee) => attendee.attendanceStatus === 'attended').length;
  }

  get absentCount(): number {
    return this.attendees.filter((attendee) => attendee.attendanceStatus === 'absent').length;
  }

  get isPastInspection(): boolean {
    const end = new Date(this.endDate || this.startDate).getTime();
    return Number.isFinite(end) && end < Date.now();
  }

  markInspected(attendee: InspectionAttendee): void {
    this.updateAttendance(attendee, 'attended');
  }

  markAbsent(attendee: InspectionAttendee): void {
    this.updateAttendance(attendee, 'absent');
  }

  cancelRegistration(attendee: InspectionAttendee): void {
    if (!this.canActOn(attendee)) {
      return;
    }

    this.dialogService.confirm(
      `Remove ${attendee.fullName} from this inspection? They will need to register again.`,
      {
        title: 'Cancel registration',
        confirmText: 'Yes, remove',
        cancelText: 'Keep registration'
      }
    ).then((confirmed) => {
      if (!confirmed) {
        return;
      }

      const payload: InspectionUserActionDto = this.buildUserPayload(attendee);
      this.pendingAttendeeId = attendee.userInspectionId;
      this.statusMessage = '';
      this.statusError = '';

      this.inspectionService.removeInspectionUser(payload).subscribe({
        next: () => {
          this.pendingAttendeeId = 0;
          this.attendees = this.attendees.filter((item) => item.userInspectionId !== attendee.userInspectionId);
          this.statusMessage = `${attendee.fullName} was removed from this inspection.`;
        },
        error: (error) => {
          this.pendingAttendeeId = 0;
          this.statusError = this.readApiError(error, 'Failed to remove this registration.');
        }
      });
    });
  }

  cancelInspectionSlot(): void {
    if (this.isCancellingSlot || this.inspectionId <= 0 || this.advertId <= 0) {
      return;
    }

    this.dialogService.confirm('Cancel this inspection slot? Everyone registered will lose their booking.', {
      title: 'Cancel inspection',
      confirmText: 'Yes, cancel',
      cancelText: 'Keep slot'
    }).then((confirmed) => {
      if (!confirmed) {
        return;
      }

      this.isCancellingSlot = true;
      this.statusMessage = '';
      this.statusError = '';

      this.inspectionService.cancelScheduledInspection({
        InspectionId: this.inspectionId,
        AdvertId: this.advertId
      }).subscribe({
        next: () => {
          this.isCancellingSlot = false;
          this.router.navigate(['/inspection/schedule']);
        },
        error: (error) => {
          this.isCancellingSlot = false;
          this.statusError = this.readApiError(error, 'Failed to cancel this inspection slot.');
        }
      });
    });
  }

  canActOn(attendee: InspectionAttendee): boolean {
    return attendee.userInspectionId > 0 && this.pendingAttendeeId === 0;
  }

  isPending(attendee: InspectionAttendee): boolean {
    return this.pendingAttendeeId === attendee.userInspectionId && attendee.userInspectionId > 0;
  }

  getStatusLabel(attendee: InspectionAttendee): string {
    switch (attendee.attendanceStatus) {
      case 'attended':
        return 'Inspected';
      case 'absent':
        return 'Absent';
      default:
        return 'Registered';
    }
  }

  getStatusClass(attendee: InspectionAttendee): string {
    switch (attendee.attendanceStatus) {
      case 'attended':
        return 'is-attended';
      case 'absent':
        return 'is-absent';
      default:
        return 'is-registered';
    }
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    return date.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  formatTime(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) {
      return '--';
    }

    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  get durationLabel(): string {
    const start = new Date(this.startDate).getTime();
    const end = new Date(this.endDate).getTime();

    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return '--';
    }

    const totalMinutes = Math.round((end - start) / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours === 0) {
      return `${minutes} min`;
    }

    return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
  }

  trackByAttendee(index: number, attendee: InspectionAttendee): string {
    return `${attendee.userInspectionId || 0}-${attendee.userId || index}`;
  }

  private updateAttendance(attendee: InspectionAttendee, status: InspectionAttendanceStatus): void {
    if (!this.canActOn(attendee) || attendee.attendanceStatus === status) {
      return;
    }

    const payload: UpdateInspectionAttendanceDto = {
      ...this.buildUserPayload(attendee),
      IsInspectionAttended: status === 'attended',
      AttendanceStatus: status
    };

    this.pendingAttendeeId = attendee.userInspectionId;
    this.statusMessage = '';
    this.statusError = '';

    this.inspectionService.updateInspectionAttendance(payload).subscribe({
      next: () => {
        this.pendingAttendeeId = 0;
        this.attendees = this.attendees.map((item) =>
          item.userInspectionId === attendee.userInspectionId
            ? { ...item, attendanceStatus: status }
            : item
        );
        this.statusMessage = status === 'attended'
          ? `${attendee.fullName} was marked as inspected.`
          : `${attendee.fullName} was marked as absent.`;
      },
      error: (error) => {
        this.pendingAttendeeId = 0;
        this.statusError = this.readApiError(error, 'Failed to update attendance.');
      }
    });
  }

  private buildUserPayload(attendee: InspectionAttendee): InspectionUserActionDto {
    return {
      InspectionId: this.inspectionId,
      AdvertId: this.advertId,
      UserId: attendee.userId,
      UserInspectionId: attendee.userInspectionId
    };
  }

  private loadInspection(): void {
    this.isLoading = true;
    this.notFound = false;
    this.loadError = '';

    // Only slots created by the signed-in host come back here, so this doubles
    // as the ownership check for the page.
    this.inspectionService.getHostedInspections().subscribe({
      next: (inspections) => {
        const hosted = inspections.find((item) => item.inspectionId === this.inspectionId);

        if (!hosted) {
          this.isLoading = false;
          this.notFound = true;
          return;
        }

        this.advertId = hosted.advertId;
        this.inspectionCode = hosted.inspectionCode;
        this.startDate = hosted.startDate;
        this.endDate = hosted.endDate;
        this.attendees = hosted.registeredUsers;

        this.loadAttendeeRecords(hosted);
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = this.readApiError(error, 'Failed to load this inspection.');
      }
    });
  }

  /**
   * The calendar payload carries display details but no attendee record ids, so the
   * advert scoped endpoint is used to resolve the ids the attendance actions need.
   */
  private loadAttendeeRecords(hosted: HostedInspection): void {
    if (hosted.advertId <= 0) {
      this.isLoading = false;
      return;
    }

    this.inspectionService.getAdvertInspections(hosted.advertId).subscribe({
      next: (details) => {
        this.isLoading = false;
        this.advertTitle = details.advertTitle;
        this.coverImage = details.coverImage;

        const slot = details.slots.find((item) => item.inspectionId === this.inspectionId);
        if (!slot) {
          return;
        }

        this.attendees = slot.attendees
          .filter((attendee) => !attendee.isDeleted)
          .filter((attendee) => !this.isCurrentUser(attendee))
          .map((attendee) => this.enrichAttendee(attendee, hosted.registeredUsers));
      },
      error: () => {
        // Names still render from the calendar payload; the per-user actions are
        // disabled because their record ids are unknown.
        this.isLoading = false;
        this.loadError = 'Registered user records could not be loaded, so attendance actions are unavailable.';
      }
    });
  }

  private enrichAttendee(attendee: InspectionAttendee, displayUsers: InspectionAttendee[]): InspectionAttendee {
    const match = displayUsers.find((item) => this.isSamePerson(item, attendee));
    if (!match) {
      return attendee;
    }

    return {
      ...attendee,
      fullName: match.fullName !== 'Registered user' ? match.fullName : attendee.fullName,
      profileImage: match.profileImage || attendee.profileImage,
      initials: match.initials || attendee.initials
    };
  }

  private isSamePerson(left: InspectionAttendee, right: InspectionAttendee): boolean {
    const leftUserName = left.userName.toLowerCase();
    const rightUserName = right.userName.toLowerCase();
    if (leftUserName && leftUserName === rightUserName) {
      return true;
    }

    const leftEmail = left.email.toLowerCase();
    const rightEmail = right.email.toLowerCase();
    return leftEmail !== '' && leftEmail === rightEmail;
  }

  /** The host holds a registration row of their own; it is not shown as an attendee. */
  private isCurrentUser(attendee: InspectionAttendee): boolean {
    const tokens = this.getCurrentUserTokens();
    if (tokens.length === 0) {
      return false;
    }

    return [attendee.userName, attendee.email, String(attendee.userId || '')]
      .map((value) => String(value ?? '').trim().toLowerCase())
      .filter((value) => value !== '' && value !== '0')
      .some((value) => tokens.includes(value));
  }

  private getCurrentUserTokens(): string[] {
    const authUser = this.readStoredAuthUser();
    const values = [
      authUser?.id,
      authUser?.Id,
      authUser?.userId,
      authUser?.UserId,
      authUser?.userName,
      authUser?.username,
      authUser?.email,
      localStorage.getItem('userName'),
      localStorage.getItem('email'),
      sessionStorage.getItem('userName')
    ];

    const tokens: string[] = [];
    for (const value of values) {
      const token = String(value ?? '').trim().toLowerCase();
      if (token && token !== '0' && token !== 'null' && token !== 'undefined' && !tokens.includes(token)) {
        tokens.push(token);
      }
    }

    return tokens;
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

  /** errorInterceptor rethrows a plain Error, so its message carries the API text. */
  private readApiError(error: any, fallback: string): string {
    return String(
      error?.error?.responseBody?.description?.[0]
      ?? error?.error?.message
      ?? error?.message
      ?? fallback
    ).trim() || fallback;
  }
}
