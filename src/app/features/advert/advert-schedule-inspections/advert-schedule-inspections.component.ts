import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { FullCalendarModule } from '@fullcalendar/angular';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import {
  AdvertService,
  CancelInspectionDto,
  ScheduleAdvertInspectionsDto
} from '../advert.service';
import { AuthLoginService } from '../../auth/auth.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface InspectionApplicant {
  id: number | null;
  fullName: string;
  userName: string;
  email: string;
  profileImage: string;
  userCode: string;
  initials: string;
}

interface ScheduledInspectionItem {
  id: number;
  advertId: number;
  startDate: string;
  endDate: string;
  registeredUsersCount: number;
  mainApplicants: InspectionApplicant[];
}

@Component({
  selector: 'app-advert-schedule-inspections',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FullCalendarModule, RouterLink, NavbarFullComponent, TranslatePipe],
  templateUrl: './advert-schedule-inspections.component.html',
  styleUrl: './advert-schedule-inspections.component.scss'
})
export class AdvertScheduleInspectionsComponent {
  advertId = 0;
  advertTitle = 'Advert';
  isLoading = true;
  ownerAuthorized = false;
  isScheduling = false;
  isCancelling = false;
  showModal = false;
  showApplicantsModal = false;
  statusMessage = '';
  statusError = '';
  selectedApplicants: InspectionApplicant[] = [];
  selectedApplicantsHeading = '';

  scheduledEvents: EventInput[] = [];

  readonly scheduleForm;

  calendarOptions: CalendarOptions = {
    plugins: [timeGridPlugin, interactionPlugin],
    initialView: 'timeGridWeek',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'timeGridWeek,timeGridDay'
    },
    buttonText: {
      today: 'Today',
      week: 'Week',
      day: 'Day'
    },
    allDaySlot: false,
    selectable: true,
    nowIndicator: true,
    validRange: {
      start: new Date()
    },
    slotMinTime: '06:00:00',
    slotMaxTime: '23:00:00',
    slotDuration: '00:30:00',
    height: 'auto',
    dateClick: (arg) => this.openScheduleModal(arg),
    eventContent: (arg) => this.renderEventContent(arg),
    events: this.scheduledEvents
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private fb: FormBuilder,
    private advertService: AdvertService,
    private authService: AuthLoginService,
    private dialogService: DialogService
  ) {
    this.scheduleForm = this.fb.group({
      startDateTime: ['', Validators.required],
      endDateTime: ['', Validators.required]
    });
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id') || 0);
    this.advertId = Number.isFinite(id) ? id : 0;

    if (this.advertId <= 0) {
      this.router.navigate(['/404']);
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.validateOwnerAccessAndLoadAdvert();
  }

  closeModal(): void {
    this.showModal = false;
    this.scheduleForm.reset();
  }

  closeApplicantsModal(): void {
    this.showApplicantsModal = false;
    this.selectedApplicants = [];
    this.selectedApplicantsHeading = '';
  }

  scheduleInspection(): void {
    this.scheduleForm.markAllAsTouched();
    if (this.scheduleForm.invalid || this.advertId <= 0) {
      return;
    }

    const startDate = new Date(String(this.scheduleForm.value.startDateTime || ''));
    const endDate = new Date(String(this.scheduleForm.value.endDateTime || ''));

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      this.statusError = 'Please provide valid start and end date/time.';
      this.statusMessage = '';
      return;
    }

    const now = new Date();
    if (startDate.getTime() < now.getTime()) {
      this.statusError = 'Start date/time cannot be in the past.';
      this.statusMessage = '';
      return;
    }

    if (endDate <= startDate) {
      this.statusError = 'End date/time must be after start date/time.';
      this.statusMessage = '';
      return;
    }

    if (this.hasOverlapWithExistingSlots(startDate, endDate)) {
      this.statusError = 'This slot overlaps with an existing inspection. Please choose a different time range.';
      this.statusMessage = '';
      return;
    }

    this.isScheduling = true;
    this.statusError = '';
    this.statusMessage = '';

    const payload: ScheduleAdvertInspectionsDto = {
      AdvertId: this.advertId,
      InspectionDates: [
        {
          StartDate: startDate.toISOString(),
          EndDate: endDate.toISOString()
        }
      ]
    };

    this.advertService.scheduleInspections(payload).subscribe({
      next: () => {
        // Refresh from source of truth in case the API returns only the latest item.
        this.loadExistingInspections();

        this.isScheduling = false;
        this.statusMessage = 'Inspection slot scheduled successfully.';
        this.statusError = '';
        this.closeModal();
      },
      error: (error) => {
        this.isScheduling = false;
        this.statusError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Failed to schedule inspection.'
        ).trim();
      }
    });
  }

  private openScheduleModal(arg: DateClickArg): void {
    if (!this.isOwner()) {
      return;
    }

    const start = new Date(arg.date);
    const now = new Date();

    if (start.getTime() < now.getTime()) {
      this.statusError = 'You cannot schedule inspections in the past.';
      this.statusMessage = '';
      return;
    }

    const end = new Date(start);
    end.setHours(end.getHours() + 1);

    this.statusError = '';
    this.scheduleForm.patchValue({
      startDateTime: this.toDateTimeLocal(start),
      endDateTime: this.toDateTimeLocal(end)
    });

    this.showModal = true;
  }

  private validateOwnerAccessAndLoadAdvert(): void {
    this.isLoading = true;

    this.advertService.getAdvertById(String(this.advertId)).subscribe({
      next: (response) => {
        this.isLoading = false;
        const advert = response?.responseBody?.content ?? {};
        this.advertTitle = String(advert?.title || advert?.Title || 'Advert').trim() || 'Advert';

        const currentTokens = this.getCurrentUserTokens();
        const ownerTokens = this.getAdvertOwnerTokens(advert);
        const isOwner = currentTokens.length > 0
          && ownerTokens.length > 0
          && ownerTokens.some((token) => currentTokens.includes(token));

        if (!isOwner) {
          this.ownerAuthorized = false;
          this.router.navigate(['/unauthorized']);
          return;
        }

        this.ownerAuthorized = true;
        this.loadExistingInspections();
      },
      error: () => {
        this.isLoading = false;
        this.router.navigate(['/404']);
      }
    });
  }

  private loadExistingInspections(): void {
    this.advertService.getCreatedInspectionsForCalendar().subscribe({
      next: (response) => {
        const items = this.extractScheduledInspections(response?.responseBody?.content);
        this.applyScheduledInspections(items);
      },
      error: () => {
        // Non-blocking: keep the calendar usable even if existing slots fail to load.
        this.applyScheduledInspections([]);
      }
    });
  }

  private applyScheduledInspections(items: ScheduledInspectionItem[]): void {
    this.scheduledEvents = items
      .filter((item) => item.startDate)
      .map((item) => ({
        id: String(item.id),
        title: 'Inspection Slot',
        start: item.startDate,
        end: item.endDate || item.startDate,
        extendedProps: {
          advertId: item.advertId,
          registeredUsersCount: item.registeredUsersCount,
          mainApplicants: item.mainApplicants,
          slotHeading: this.formatSlotHeading(item.startDate)
        },
        classNames: ['inspection-event']
      }));

    this.calendarOptions = {
      ...this.calendarOptions,
      events: [...this.scheduledEvents]
    };
  }

  private renderEventContent(arg: any) {
    const wrapper = document.createElement('div');
    wrapper.className = 'inspection-event-content';

    const body = document.createElement('div');
    body.className = 'inspection-event-body';

    const timeEl = document.createElement('span');
    timeEl.className = 'inspection-event-time';
    timeEl.textContent = arg.timeText || '';

    const titleEl = document.createElement('span');
    titleEl.className = 'inspection-event-title';
    titleEl.textContent = arg.event.title || 'Inspection Slot';

    body.appendChild(timeEl);
    body.appendChild(titleEl);

    const countBtn = document.createElement('button');
    const registeredUsersCount = Number(arg.event.extendedProps?.registeredUsersCount ?? 0);
    countBtn.type = 'button';
    countBtn.className = 'inspection-event-count';
    countBtn.textContent = registeredUsersCount === 1 ? '1 registered user' : `${registeredUsersCount} registered users`;
    if (registeredUsersCount <= 0) {
      countBtn.disabled = true;
    } else {
      countBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.openApplicantsModal(
          Array.isArray(arg.event.extendedProps?.['mainApplicants']) ? arg.event.extendedProps?.['mainApplicants'] : [],
          String(arg.event.extendedProps?.['slotHeading'] || '')
        );
      });
    }
    body.appendChild(countBtn);
    wrapper.appendChild(body);

    // Owner-only cancel button (red cross, top right).
    if (this.isOwner()) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'inspection-event-cancel';
      cancelBtn.setAttribute('aria-label', 'Cancel inspection');
      cancelBtn.title = 'Cancel inspection';
      cancelBtn.innerHTML = '<i class="mdi mdi-close-circle"></i>';
      cancelBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.cancelInspection(
          Number(arg.event.id),
          this.resolveCancelAdvertId(arg.event.extendedProps?.['advertId'])
        );
      });
      wrapper.appendChild(cancelBtn);
    }

    return { domNodes: [wrapper] };
  }

  cancelInspection(inspectionId: number, advertId: number): void {
    if (!this.isOwner() || this.isCancelling) {
      return;
    }

    if (!this.toPositiveInt(inspectionId) || !this.toPositiveInt(advertId)) {
      this.statusMessage = '';
      this.statusError = 'Unable to identify this inspection slot. Please refresh and try again.';
      return;
    }

    this.dialogService.confirm('Cancel this inspection slot? This cannot be undone.', {
      title: 'Cancel inspection',
      confirmText: 'Yes, cancel',
      cancelText: 'Keep slot'
    }).then((confirmed) => {
      if (!confirmed) {
        return;
      }

      this.isCancelling = true;
      this.statusMessage = '';
      this.statusError = '';

      const payload: CancelInspectionDto = {
        InspectionId: inspectionId,
        AdvertId: advertId
      };

      this.advertService.cancelInspection(payload).subscribe({
        next: () => {
          this.isCancelling = false;
          this.scheduledEvents = this.scheduledEvents.filter((event) => String(event.id) !== String(inspectionId));
          this.calendarOptions = {
            ...this.calendarOptions,
            events: [...this.scheduledEvents]
          };
          this.statusMessage = 'Inspection slot cancelled.';
          this.statusError = '';
        },
        error: (error) => {
          this.isCancelling = false;
          this.statusError = String(
            error?.error?.responseBody?.description?.[0]
            ?? error?.error?.message
            ?? 'Failed to cancel inspection.'
          ).trim();
        }
      });
    });
  }
  private isOwner(): boolean {
    return this.ownerAuthorized;
  }

  private getCurrentUserTokens(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }

    const authUser = this.readStoredAuthUser();
    return this.normalizeTokens([
      authUser?.id,
      authUser?.Id,
      authUser?.userId,
      authUser?.UserId,
      authUser?.documentId,
      authUser?.DocumentId,
      authUser?.userName,
      authUser?.username,
      authUser?.userCode,
      authUser?.email,
      localStorage.getItem('documentId'),
      localStorage.getItem('userName'),
      localStorage.getItem('email'),
      sessionStorage.getItem('documentId'),
      sessionStorage.getItem('userName')
    ]);
  }

  private getAdvertOwnerTokens(advert: any): string[] {
    const ad = advert || {};
    const property = ad.property || {};
    const postedUser = ad.postedUser || ad.PostedUser || {};

    return this.normalizeTokens([
      ad.createdBy,
      ad.CreatedBy,
      ad.createdByUserName,
      ad.createdByUserId,
      ad.postedUserId,
      ad.userId,
      property.createdBy,
      postedUser.id,
      postedUser.Id,
      postedUser.documentId,
      postedUser.userName,
      postedUser.username,
      postedUser.userCode,
      postedUser.email
    ]);
  }

  private normalizeTokens(values: any[]): string[] {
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
    const rawLocal = localStorage.getItem('authUser');
    const rawSession = sessionStorage.getItem('authUser');
    const raw = rawLocal || rawSession;

    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private extractScheduledInspections(content: any): ScheduledInspectionItem[] {
    const list = Array.isArray(content)
      ? content
      : Array.isArray(content?.createdInspectionsForCalendar)
        ? content.createdInspectionsForCalendar
        : Array.isArray(content?.CreatedInspectionsForCalendar)
          ? content.CreatedInspectionsForCalendar
          : Array.isArray(content?.createdInspections)
            ? content.createdInspections
            : Array.isArray(content?.CreatedInspections)
              ? content.CreatedInspections
      : Array.isArray(content?.inspectionSlots)
        ? content.inspectionSlots
        : Array.isArray(content?.InspectionSlots)
          ? content.InspectionSlots
          : Array.isArray(content?.inspections)
            ? content.inspections
            : Array.isArray(content?.Inspections)
              ? content.Inspections
              : [];

    return list.map((item: any) => ({
      // `id` is the numeric inspection PK the cancel/join endpoints expect. `inspectionId`
      // on ScheduledInspectionDto is a string reference code, so it is only a last resort.
      id: this.toPositiveInt(item?.id)
        ?? this.toPositiveInt(item?.Id)
        ?? this.toPositiveInt(item?.inspectionId)
        ?? this.toPositiveInt(item?.InspectionId)
        ?? 0,
      advertId: Number(
        item?.advertId
        ?? item?.AdvertId
        ?? item?.adId
        ?? item?.AdId
        ?? item?.advertID
        ?? item?.AdvertID
        ?? item?.listingId
        ?? item?.ListingId
        ?? item?.propertyId
        ?? item?.PropertyId
        ?? 0
      ),
      startDate: String(item?.startDate ?? item?.StartDate ?? ''),
      endDate: String(item?.endDate ?? item?.EndDate ?? ''),
      registeredUsersCount: Number(item?.registeredUsersCount ?? item?.RegisteredUsersCount ?? item?.registeredCount ?? item?.RegisteredCount ?? 0),
      mainApplicants: this.extractInspectionApplicants(item)
    }));
  }

  private resolveCancelAdvertId(value: unknown): number {
    const parsed = this.toPositiveInt(value);
    if (parsed !== null) {
      return parsed;
    }

    return this.toPositiveInt(this.advertId) ?? 0;
  }

  private extractInspectionApplicants(item: any): InspectionApplicant[] {
    const rawApplicants = this.pickApplicantArray(item);
    return rawApplicants
      .filter((applicant: any) => this.isMainApplicant(applicant))
      .map((applicant: any) => this.mapInspectionApplicant(applicant))
      .filter((applicant: InspectionApplicant) => applicant.fullName !== '' || applicant.email !== '' || applicant.userName !== '');
  }

  private pickApplicantArray(item: any): any[] {
    const direct = item?.registeredUsers
      ?? item?.RegisteredUsers
      ?? item?.applicants
      ?? item?.Applicants
      ?? item?.joinedUsers
      ?? item?.JoinedUsers
      ?? item?.appliedUsers
      ?? item?.AppliedUsers
      ?? item?.users
      ?? item?.Users;

    if (Array.isArray(direct)) {
      return direct;
    }

    const applications = item?.rentalApplications ?? item?.RentalApplications;
    if (Array.isArray(applications)) {
      return applications
        .map((application: any) => application?.mainApplicant ?? application?.MainApplicant ?? application?.applicant ?? application?.Applicant ?? application?.user ?? application?.User ?? application)
        .filter(Boolean);
    }

    return [];
  }

  private isMainApplicant(applicant: any): boolean {
    const flag = applicant?.isMainApplicant ?? applicant?.IsMainApplicant ?? applicant?.mainApplicant ?? applicant?.MainApplicant;
    return flag === undefined || flag === null ? true : Boolean(flag);
  }

  private mapInspectionApplicant(applicant: any): InspectionApplicant {
    const firstName = String(applicant?.firstName ?? applicant?.FirstName ?? '').trim();
    const lastName = String(applicant?.lastName ?? applicant?.LastName ?? '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim()
      || String(applicant?.fullName ?? applicant?.FullName ?? applicant?.name ?? applicant?.Name ?? applicant?.userName ?? applicant?.UserName ?? applicant?.username ?? '').trim();

    return {
      id: this.toNullableNumber(applicant?.id ?? applicant?.Id),
      fullName: fullName || 'Registered user',
      userName: String(applicant?.userName ?? applicant?.UserName ?? applicant?.username ?? '').trim(),
      email: String(applicant?.email ?? applicant?.Email ?? applicant?.emailAddress ?? applicant?.EmailAddress ?? '').trim(),
      profileImage: String(applicant?.profileImageRelative ?? applicant?.ProfileImageRelative ?? applicant?.profileImage ?? applicant?.ProfileImage ?? '').trim(),
      userCode: String(applicant?.userCode ?? applicant?.UserCode ?? '').trim(),
      initials: this.buildApplicantInitials(fullName || 'Registered user')
    };
  }

  private buildApplicantInitials(name: string): string {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (parts.length === 0) {
      return 'RU';
    }

    return parts.map((part) => part.charAt(0).toUpperCase()).join('');
  }

  private openApplicantsModal(applicants: InspectionApplicant[], heading: string): void {
    this.selectedApplicants = applicants;
    this.selectedApplicantsHeading = heading;
    this.showApplicantsModal = true;
  }

  private formatSlotHeading(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return 'this inspection';
    }

    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      month: 'short',
      day: '2-digit'
    });
  }

  private toNullableNumber(value: any): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private hasOverlapWithExistingSlots(startDate: Date, endDate: Date): boolean {
    const startTime = startDate.getTime();
    const endTime = endDate.getTime();

    return this.scheduledEvents.some((event) => {
      const existingStart = new Date(String(event.start || '')).getTime();
      const existingEndRaw = String(event.end || event.start || '');
      const existingEnd = new Date(existingEndRaw).getTime();

      if (!Number.isFinite(existingStart) || !Number.isFinite(existingEnd)) {
        return false;
      }

      return startTime < existingEnd && endTime > existingStart;
    });
  }

  private getExistingInspectionDateRanges(): Array<{ StartDate: string; EndDate: string }> {
    return this.scheduledEvents
      .map((event) => ({
        startDate: String(event.start || '').trim(),
        endDate: String(event.end || event.start || '').trim()
      }))
      .filter((item) => item.startDate !== '' && item.endDate !== '')
      .filter((item) => {
        const startMs = new Date(item.startDate).getTime();
        const endMs = new Date(item.endDate).getTime();
        return Number.isFinite(startMs) && Number.isFinite(endMs);
      })
      .map((item) => ({
        StartDate: new Date(item.startDate).toISOString(),
        EndDate: new Date(item.endDate).toISOString()
      }));
  }

  get minDateTime(): string {
    return this.toDateTimeLocal(new Date());
  }

  private toPositiveInt(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }

  private toDateTimeLocal(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }
}
