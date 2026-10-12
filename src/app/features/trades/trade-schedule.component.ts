import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../shared/widgets/date-picker/date-picker.component';
import {
  addDays,
  clockOf,
  formatSiteDay,
  halfHours,
  minutesOf,
  siteDate,
  siteInstant,
  siteToday
} from '../../shared/common/site-time';
import {
  TradeAvailability,
  TradeJob,
  TradeScheduleService,
  TradeTimeOff,
  TradeWorkingHours,
  describeError
} from './trade-schedule.service';
import { TradeWeekCalendarComponent } from './trade-week-calendar.component';

/** One working window being edited. */
interface HoursWindow {
  start: string;
  end: string;
}

/** One weekday in the editor. */
interface HoursDay {
  dayOfWeek: number;
  windows: HoursWindow[];
}

/** How far ahead the calendar looks. The server's own limit is the same. */
const LOOK_AHEAD_DAYS = 28;

/**
 * The "Schedule" card on a trade profile.
 *
 * For everybody: when this person is free, four weeks ahead, a week at a time.
 * For the tradesperson on their own page it is also where they set that:
 * their working hours, how long a job slot is, and the days they are away.
 * Kept on the profile rather than on the edit form because the calendar is the
 * thing being edited - change Saturday's hours and the Saturday column changes
 * underneath, which says more than any "saved" message.
 *
 * Every time is Sri Lanka time, whatever zone the browser is in: the work is
 * in Sri Lanka, and so is everybody who turns up for it.
 */
@Component({
  selector: 'app-trade-schedule',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, DatePickerComponent, TradeWeekCalendarComponent],
  templateUrl: './trade-schedule.component.html',
  styleUrl: './trade-schedule.component.scss'
})
export class TradeScheduleComponent implements OnChanges {
  private readonly schedule = inject(TradeScheduleService);
  private readonly i18n = inject(I18nService);

  @Input({ required: true }) tradeCode = '';
  @Input() isMine = false;

  availability: TradeAvailability | null = null;
  isLoading = true;
  loadError = '';

  // ---------- the owner's side ----------

  ownLoaded = false;
  ownError = '';
  bookings: TradeJob[] = [];
  timeOff: TradeTimeOff[] = [];

  /** The editor's copy of the hours, Monday first - how people think of a week. */
  days: HoursDay[] = [];
  slotMinutes = 60;
  readonly slotLengths = [60, 90, 120, 180];
  readonly startTimes = halfHours(0, 23 * 60);
  readonly endTimes = halfHours(30, 23 * 60 + 30);

  editingHours = false;
  savingHours = false;
  hoursError = '';
  hoursSaved = false;

  offFrom = '';
  offTo = '';
  offReason = '';
  addingOff = false;
  offFormOpen = false;
  offError = '';
  removingOffId: number | null = null;

  readonly today = siteToday();

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tradeCode'] || changes['isMine']) {
      this.loadAvailability();

      if (this.isMine) {
        this.loadOwn();
      }
    }
  }

  // ---------- loading ----------

  private loadAvailability(): void {
    if (!this.tradeCode) {
      return;
    }

    this.isLoading = true;
    this.loadError = '';

    this.schedule.availability(this.tradeCode, siteToday(), LOOK_AHEAD_DAYS).subscribe({
      next: (availability) => {
        this.availability = availability;
        this.isLoading = false;
      },
      error: (error) => {
        this.availability = null;
        this.isLoading = false;
        this.loadError = describeError(error, this.i18n.t('tradeSchedule.calendar.loadFailed'));
      }
    });
  }

  private loadOwn(): void {
    this.ownError = '';

    this.schedule.mySchedule().subscribe({
      next: (own) => {
        this.ownLoaded = true;
        this.slotMinutes = own.slotMinutes || 60;
        this.timeOff = [...(own.timeOff ?? [])].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
        this.bookings = own.bookings ?? [];
        this.days = this.toEditor(own.hours ?? []);
      },
      error: (error) => {
        this.ownLoaded = true;
        this.ownError = describeError(error, this.i18n.t('tradeSchedule.own.loadFailed'));
        this.days = this.toEditor([]);
      }
    });
  }

  /** Both again: a change to the hours or the time off changes the free slots. */
  private refresh(): void {
    this.loadAvailability();
    this.loadOwn();
  }

  // ---------- working hours ----------

  get hasHours(): boolean {
    return this.days.some((day) => day.windows.length > 0);
  }

  /** Requests still waiting on the tradesperson's answer. */
  get waitingCount(): number {
    return this.bookings.filter((job) => job.canAccept || job.canDecline || job.canCounter).length;
  }

  dayName(dayOfWeek: number): string {
    return this.i18n.t(`tradeSchedule.weekday.d${dayOfWeek}`);
  }

  /** "Mon-Fri 08:00-17:00" is how the summary reads; one line per working day. */
  windowsLabel(day: HoursDay): string {
    return day.windows.map((window) => `${window.start} - ${window.end}`).join(', ');
  }

  startEditingHours(): void {
    this.editingHours = true;
    this.hoursError = '';
    this.hoursSaved = false;
  }

  cancelEditingHours(): void {
    this.editingHours = false;
    this.hoursError = '';
    this.loadOwn();
  }

  addWindow(day: HoursDay): void {
    // After the last window, or a working day's worth for the first one.
    const last = day.windows[day.windows.length - 1];
    const start = last ? Math.min(minutesOf(last.end) + 60, 22 * 60) : 8 * 60;
    const end = Math.min(start + (last ? 120 : 9 * 60), 23 * 60 + 30);

    day.windows.push({ start: clockOf(start), end: clockOf(end) });
  }

  removeWindow(day: HoursDay, index: number): void {
    day.windows.splice(index, 1);
  }

  /** Monday's hours on Tuesday to Friday - the usual working week in one click. */
  copyMondayToWeekdays(): void {
    const monday = this.days.find((day) => day.dayOfWeek === 1);

    if (!monday) {
      return;
    }

    for (const day of this.days) {
      if (day.dayOfWeek >= 2 && day.dayOfWeek <= 5) {
        day.windows = monday.windows.map((window) => ({ ...window }));
      }
    }
  }

  saveHours(): void {
    if (this.savingHours) {
      return;
    }

    const problem = this.checkHours();

    if (problem) {
      this.hoursError = problem;
      return;
    }

    const hours: TradeWorkingHours[] = this.days.flatMap((day) =>
      day.windows.map((window) => ({ dayOfWeek: day.dayOfWeek, start: window.start, end: window.end }))
    );

    this.savingHours = true;
    this.hoursError = '';

    this.schedule.saveSchedule(Number(this.slotMinutes), hours).subscribe({
      next: () => {
        this.savingHours = false;
        this.editingHours = false;
        this.hoursSaved = true;
        this.refresh();
      },
      error: (error) => {
        this.savingHours = false;
        this.hoursError = describeError(error, this.i18n.t('tradeSchedule.hours.saveFailed'));
      }
    });
  }

  /**
   * The same rules the server applies, checked first so the answer names the
   * day: each window starts before it ends, and no two on one day overlap.
   */
  private checkHours(): string {
    for (const day of this.days) {
      const windows = day.windows
        .map((window) => ({ start: minutesOf(window.start), end: minutesOf(window.end) }))
        .sort((a, b) => a.start - b.start);

      for (let i = 0; i < windows.length; i++) {
        if (!(windows[i].start < windows[i].end)) {
          return this.i18n.t('tradeSchedule.hours.startBeforeEnd', { day: this.dayName(day.dayOfWeek) });
        }

        if (i > 0 && windows[i].start < windows[i - 1].end) {
          return this.i18n.t('tradeSchedule.hours.overlap', { day: this.dayName(day.dayOfWeek) });
        }
      }
    }

    return '';
  }

  // ---------- time off ----------

  openTimeOff(): void {
    this.offFormOpen = true;
    this.offFrom = '';
    this.offTo = '';
    this.offReason = '';
    this.offError = '';
  }

  closeTimeOff(): void {
    this.offFormOpen = false;
    this.offError = '';
  }

  /**
   * Whole days, from the first day's midnight to the midnight after the last,
   * in Sri Lanka time. The end is exclusive, so "the 12th to the 14th" frees
   * up again at 00:00 on the 15th rather than a minute early or a day late.
   */
  addTimeOff(): void {
    if (this.addingOff) {
      return;
    }

    const to = this.offTo || this.offFrom;
    const startsOn = siteInstant(this.offFrom, '00:00');
    const endsOn = siteInstant(addDays(to, 1), '00:00');

    if (!startsOn || !endsOn) {
      this.offError = this.i18n.t('tradeSchedule.timeOff.chooseDates');
      return;
    }

    if (to < this.offFrom) {
      this.offError = this.i18n.t('tradeSchedule.timeOff.endBeforeStart');
      return;
    }

    this.addingOff = true;
    this.offError = '';

    this.schedule.addTimeOff(startsOn, endsOn, this.offReason.trim() || null).subscribe({
      next: () => {
        this.addingOff = false;
        this.offFormOpen = false;
        this.refresh();
      },
      error: (error) => {
        this.addingOff = false;
        this.offError = describeError(error, this.i18n.t('tradeSchedule.timeOff.saveFailed'));
      }
    });
  }

  removeTimeOff(off: TradeTimeOff): void {
    if (this.removingOffId) {
      return;
    }

    this.removingOffId = off.id;
    this.offError = '';

    this.schedule.removeTimeOff(off.id).subscribe({
      next: () => {
        this.removingOffId = null;
        this.timeOff = this.timeOff.filter((item) => item.id !== off.id);
        this.refresh();
      },
      error: (error) => {
        this.removingOffId = null;
        this.offError = describeError(error, this.i18n.t('tradeSchedule.timeOff.removeFailed'));
      }
    });
  }

  /** "Mon 12 Oct - Wed 14 Oct", reading the exclusive end as the day before it. */
  timeOffLabel(off: TradeTimeOff): string {
    const language = this.i18n.current();
    const options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
    const from = siteDate(off.startsOn);
    const to = siteDate(new Date(new Date(off.endsOn).getTime() - 1));

    return from === to || !to
      ? formatSiteDay(from, language, options)
      : `${formatSiteDay(from, language, options)} - ${formatSiteDay(to, language, options)}`;
  }

  /** Time off already over is not worth a line. */
  get upcomingTimeOff(): TradeTimeOff[] {
    const now = Date.now();
    return this.timeOff.filter((off) => new Date(off.endsOn).getTime() > now);
  }

  // ---------- helpers ----------

  private toEditor(hours: TradeWorkingHours[]): HoursDay[] {
    // Monday first, Sunday last; the server counts Sunday as 0.
    return [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
      dayOfWeek,
      windows: hours
        .filter((window) => Number(window.dayOfWeek) === dayOfWeek)
        .map((window) => ({ start: this.trimClock(window.start), end: this.trimClock(window.end) }))
        .sort((a, b) => a.start.localeCompare(b.start))
    }));
  }

  /** "08:00:00" from a TimeSpan reads as "08:00". */
  private trimClock(value: string): string {
    return String(value || '').slice(0, 5);
  }
}
