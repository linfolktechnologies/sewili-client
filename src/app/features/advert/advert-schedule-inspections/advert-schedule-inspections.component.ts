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
  ScheduleAdvertInspectionsDto
} from '../advert.service';
import { AuthLoginService } from '../../auth/auth.service';

@Component({
  selector: 'app-advert-schedule-inspections',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FullCalendarModule, RouterLink, NavbarFullComponent],
  templateUrl: './advert-schedule-inspections.component.html',
  styleUrl: './advert-schedule-inspections.component.scss'
})
export class AdvertScheduleInspectionsComponent {
  advertId = 0;
  advertTitle = 'Advert';
  isLoading = true;
  ownerAuthorized = false;
  isScheduling = false;
  showModal = false;
  statusMessage = '';
  statusError = '';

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
    slotMinTime: '06:00:00',
    slotMaxTime: '23:00:00',
    slotDuration: '00:30:00',
    height: 'auto',
    dateClick: (arg) => this.openScheduleModal(arg),
    events: this.scheduledEvents
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private fb: FormBuilder,
    private advertService: AdvertService,
    private authService: AuthLoginService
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

  scheduleInspection(): void {
    this.scheduleForm.markAllAsTouched();
    if (this.scheduleForm.invalid || this.advertId <= 0) {
      return;
    }

    const startDate = new Date(String(this.scheduleForm.value.startDateTime || ''));
    const endDate = new Date(String(this.scheduleForm.value.endDateTime || ''));

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      this.statusError = 'End date/time must be after start date/time.';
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
      next: (response) => {
        const items = this.extractScheduledInspections(response?.responseBody?.content);
        this.scheduledEvents = items.map((item) => ({
          id: String(item.id),
          title: 'Inspection Slot',
          start: item.startDate,
          end: item.endDate,
          classNames: ['inspection-event']
        }));

        this.calendarOptions = {
          ...this.calendarOptions,
          events: [...this.scheduledEvents]
        };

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
    const end = new Date(arg.date);
    end.setHours(end.getHours() + 1);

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
      },
      error: () => {
        this.isLoading = false;
        this.router.navigate(['/404']);
      }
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

  private extractScheduledInspections(content: any): Array<{ id: number; startDate: string; endDate: string }> {
    const list = Array.isArray(content)
      ? content
      : Array.isArray(content?.inspections)
        ? content.inspections
        : [];

    return list.map((item: any) => ({
      id: Number(item?.id ?? item?.Id ?? 0),
      startDate: String(item?.startDate ?? item?.StartDate ?? ''),
      endDate: String(item?.endDate ?? item?.EndDate ?? '')
    }));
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
