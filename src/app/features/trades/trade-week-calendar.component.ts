import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { I18nService } from '../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { formatSiteDay, siteDate, siteTime } from '../../shared/common/site-time';
import {
  TradeAvailability,
  TradeAvailabilityDay,
  TradeJob,
  TradeSlot,
  TradeTimeOff,
  bookingStatusName
} from './trade-schedule.service';

/** One of the tradesperson's own bookings, placed on its Colombo day. */
interface CalendarBooking {
  time: string;
  title: string;
  statusKey: string;
}

interface CalendarDay {
  date: string;
  slots: TradeSlot[];
  isTimeOff: boolean;
  bookings: CalendarBooking[];
}

/**
 * A tradesperson's free and busy slots, one week at a time.
 *
 * The same component for three readers. Anybody on the profile page sees free
 * and busy and nothing else - the server sends no job details to them, and
 * there are none to leak here. The tradesperson on their own page also gets
 * their bookings and time off drawn on top. And a manager booking a repair
 * gets free slots as buttons, to pick one.
 *
 * A week starts today rather than on a Monday. The calendar only looks four
 * weeks ahead, and a Monday-first week spends half of its first page on days
 * that have already gone.
 */
@Component({
  selector: 'app-trade-week-calendar',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './trade-week-calendar.component.html',
  styleUrl: './trade-week-calendar.component.scss'
})
export class TradeWeekCalendarComponent implements OnChanges {
  private readonly i18n = inject(I18nService);

  @Input() availability: TradeAvailability | null = null;

  /** The owner's bookings. Never passed for anybody else. */
  @Input() bookings: TradeJob[] = [];

  /** The owner's time off. Never passed for anybody else. */
  @Input() timeOff: TradeTimeOff[] = [];

  /** Free slots become buttons. */
  @Input() selectable = false;

  /** The picked slot's start, so it stays highlighted. */
  @Input() selectedStart: string | null = null;

  @Output() slotPicked = new EventEmitter<TradeSlot>();

  weeks: CalendarDay[][] = [];
  week = 0;

  ngOnChanges(): void {
    const days = [...(this.availability?.days ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    const decorated = days.map((day) => this.decorate(day));

    this.weeks = [];

    for (let i = 0; i < decorated.length; i += 7) {
      this.weeks.push(decorated.slice(i, i + 7));
    }

    this.week = Math.min(this.week, Math.max(0, this.weeks.length - 1));
  }

  get currentWeek(): CalendarDay[] {
    return this.weeks[this.week] ?? [];
  }

  /** "12 Oct - 18 Oct", in the reader's language. */
  get weekLabel(): string {
    const days = this.currentWeek;

    if (!days.length) {
      return '';
    }

    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
    const language = this.i18n.current();

    return `${formatSiteDay(days[0].date, language, options)} - ${formatSiteDay(days[days.length - 1].date, language, options)}`;
  }

  get hasAnySlot(): boolean {
    return this.weeks.some((week) => week.some((day) => day.slots.length > 0));
  }

  move(step: number): void {
    this.week = Math.min(Math.max(0, this.week + step), Math.max(0, this.weeks.length - 1));
  }

  dayLabel(date: string): string {
    return formatSiteDay(date, this.i18n.current());
  }

  pick(slot: TradeSlot): void {
    if (this.selectable && slot.available) {
      this.slotPicked.emit(slot);
    }
  }

  isPicked(slot: TradeSlot): boolean {
    return !!this.selectedStart && new Date(slot.start).getTime() === new Date(this.selectedStart).getTime();
  }

  private decorate(day: TradeAvailabilityDay): CalendarDay {
    return {
      date: day.date,
      slots: day.slots ?? [],
      isTimeOff: this.timeOff.some((off) => this.coversDay(off, day.date)),
      bookings: this.bookings
        .filter((booking) => siteDate(this.heldStart(booking)) === day.date)
        .sort((a, b) => this.heldStart(a).localeCompare(this.heldStart(b)))
        .map((booking) => ({
          time: `${siteTime(this.heldStart(booking))} - ${siteTime(this.heldEnd(booking))}`,
          title: booking.repair?.title ?? '',
          statusKey: `tradeSchedule.jobStatus.${bookingStatusName(booking.status) || 'Proposed'}`
        }))
    };
  }

  /** A counter-proposal holds the tradesperson's own time, not the one first asked for. */
  private heldStart(booking: TradeJob): string {
    return bookingStatusName(booking.status) === 'TraderCountered' && booking.counterStart
      ? booking.counterStart
      : booking.start;
  }

  private heldEnd(booking: TradeJob): string {
    return bookingStatusName(booking.status) === 'TraderCountered' && booking.counterEnd
      ? booking.counterEnd
      : booking.end;
  }

  /** Time off runs from its start to its (exclusive) end; any overlap with the day counts. */
  private coversDay(off: TradeTimeOff, date: string): boolean {
    const from = siteDate(off.startsOn);
    const lastInstant = new Date(new Date(off.endsOn).getTime() - 1);
    const to = siteDate(lastInstant);

    return !!from && !!to && from <= date && date <= to;
  }
}
