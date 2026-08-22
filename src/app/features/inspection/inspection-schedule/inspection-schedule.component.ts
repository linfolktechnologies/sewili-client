import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import interactionPlugin from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { FullCalendarModule } from '@fullcalendar/angular';
import { catchError, forkJoin, of } from 'rxjs';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import { AdvertService } from '../../advert/advert.service';
import { HostedInspection, InspectionService } from '../inspection.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-inspection-schedule',
  standalone: true,
  imports: [CommonModule, FullCalendarModule, RouterLink, NavbarFullComponent, TranslatePipe],
  templateUrl: './inspection-schedule.component.html',
  styleUrl: './inspection-schedule.component.scss'
})
export class InspectionScheduleComponent implements OnInit {
  isLoading = true;
  loadError = '';
  inspections: HostedInspection[] = [];

  private advertTitles = new Map<number, string>();
  private scheduledEvents: EventInput[] = [];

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
    nowIndicator: true,
    slotMinTime: '06:00:00',
    slotMaxTime: '23:00:00',
    slotDuration: '00:30:00',
    height: 'auto',
    eventContent: (arg) => this.renderEventContent(arg),
    eventClick: (arg) => this.openInspection(Number(arg.event.id)),
    events: []
  };

  constructor(
    private router: Router,
    private authService: AuthLoginService,
    private inspectionService: InspectionService,
    private advertService: AdvertService
  ) { }

  ngOnInit(): void {
    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.loadInspections();
  }

  get totalSlots(): number {
    return this.inspections.length;
  }

  get upcomingSlots(): number {
    const now = Date.now();
    return this.inspections.filter((item) => new Date(item.startDate).getTime() >= now).length;
  }

  get totalRegisteredUsers(): number {
    return this.inspections.reduce((total, item) => total + item.registeredUsersCount, 0);
  }

  openInspection(inspectionId: number): void {
    if (!Number.isFinite(inspectionId) || inspectionId <= 0) {
      return;
    }

    this.router.navigate(['/inspection/details', inspectionId]);
  }

  private loadInspections(): void {
    this.isLoading = true;
    this.loadError = '';

    this.inspectionService.getHostedInspections().subscribe({
      next: (inspections) => {
        this.isLoading = false;
        this.inspections = inspections;
        this.applyEvents();
        this.loadAdvertTitles();
      },
      error: (error) => {
        this.isLoading = false;
        this.inspections = [];
        this.applyEvents();
        this.loadError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? error?.message
          ?? 'Failed to load your inspection schedule.'
        ).trim() || 'Failed to load your inspection schedule.';
      }
    });
  }

  /** The calendar payload only carries advert ids, so titles are fetched per advert. */
  private loadAdvertTitles(): void {
    const advertIds = Array.from(new Set(this.inspections.map((item) => item.advertId))).filter((id) => id > 0);
    if (advertIds.length === 0) {
      return;
    }

    forkJoin(
      advertIds.map((advertId) =>
        this.advertService.getAdvertById(String(advertId)).pipe(catchError(() => of(null)))
      )
    ).subscribe((responses) => {
      responses.forEach((response, index) => {
        const advert = (response as any)?.responseBody?.content ?? {};
        const title = String(advert?.title ?? advert?.Title ?? '').trim();
        if (title) {
          this.advertTitles.set(advertIds[index], title);
        }
      });

      this.applyEvents();
    });
  }

  private applyEvents(): void {
    this.scheduledEvents = this.inspections.map((item) => ({
      id: String(item.inspectionId),
      title: this.getAdvertTitle(item.advertId),
      start: item.startDate,
      end: item.endDate || item.startDate,
      extendedProps: {
        advertId: item.advertId,
        registeredUsersCount: item.registeredUsersCount
      },
      classNames: ['inspection-event']
    }));

    this.calendarOptions = {
      ...this.calendarOptions,
      events: [...this.scheduledEvents]
    };
  }

  getAdvertTitle(advertId: number): string {
    return this.advertTitles.get(advertId) || 'Inspection slot';
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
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

  trackByInspectionId(index: number, item: HostedInspection): number {
    return item.inspectionId || index;
  }

  get upcomingInspections(): HostedInspection[] {
    const now = Date.now();
    return this.inspections
      .filter((item) => new Date(item.startDate).getTime() >= now)
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
      .slice(0, 6);
  }

  private renderEventContent(arg: any) {
    const wrapper = document.createElement('div');
    wrapper.className = 'inspection-event-content';

    const timeEl = document.createElement('span');
    timeEl.className = 'inspection-event-time';
    timeEl.textContent = arg.timeText || '';

    const titleEl = document.createElement('span');
    titleEl.className = 'inspection-event-title';
    titleEl.textContent = arg.event.title || 'Inspection slot';

    const countEl = document.createElement('span');
    const registeredUsersCount = Number(arg.event.extendedProps?.['registeredUsersCount'] ?? 0);
    countEl.className = 'inspection-event-count';
    countEl.textContent = registeredUsersCount === 1 ? '1 registered user' : `${registeredUsersCount} registered users`;

    wrapper.appendChild(timeEl);
    wrapper.appendChild(titleEl);
    wrapper.appendChild(countEl);

    return { domNodes: [wrapper] };
  }
}
