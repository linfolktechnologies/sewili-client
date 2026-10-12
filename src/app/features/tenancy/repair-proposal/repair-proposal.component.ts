import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';
import {
  formatSiteRange,
  halfHours,
  siteDate,
  siteInstant,
  siteTime,
  siteToday
} from '../../../shared/common/site-time';
import {
  TradeAvailability,
  TradeScheduleService,
  TradeSlot,
  describeError
} from '../../trades/trade-schedule.service';
import { TradeWeekCalendarComponent } from '../../trades/trade-week-calendar.component';
import { TenancyService } from '../tenancy.service';

/** The Sewili Trades member a repair is being proposed to. */
export interface ProposalTrade {
  userId: number;
  name: string;
  tradeCode: string;
}

/**
 * The manager's "when should they come" dialog, for a Sewili Trades member.
 *
 * Their free slots first, because a free slot is the time most likely to be
 * accepted. A custom time is the way out for everything a calendar cannot
 * know - the tenant only being in on Saturday morning, say - and it need not
 * be one of the free slots; the server only refuses one that clashes with
 * another of the tradesperson's bookings, or that has already passed.
 *
 * Sending creates a proposal, not a booking. The tradesperson answers it, and
 * the tenant hears nothing until the manager has confirmed what was agreed.
 */
@Component({
  selector: 'app-repair-proposal',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, DatePickerComponent, TradeWeekCalendarComponent],
  templateUrl: './repair-proposal.component.html'
})
export class RepairProposalComponent implements OnInit {
  private readonly schedule = inject(TradeScheduleService);
  private readonly tenancy = inject(TenancyService);
  private readonly i18n = inject(I18nService);

  @Input({ required: true }) repair: any;
  @Input({ required: true }) trade!: ProposalTrade;

  /** A time to start from - the tenant's own suggestion, when sending again. */
  @Input() suggestedStart: string | null = null;
  @Input() suggestedEnd: string | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() sent = new EventEmitter<any>();

  availability: TradeAvailability | null = null;
  isLoading = true;
  loadError = '';

  mode: 'slot' | 'custom' = 'slot';
  picked: TradeSlot | null = null;

  customDate = '';
  customStart = '09:00';
  customDuration = 60;
  durations = [30, 60, 90, 120, 180, 240, 360, 480];

  note = '';
  sending = false;
  sendError = '';

  readonly startTimes = halfHours(0, 23 * 60 + 30);
  readonly today = siteToday();

  ngOnInit(): void {
    // Sending again after the tenant said no: their time, as a custom time,
    // because that is the one the tenant has said they can make.
    if (this.suggestedStart) {
      this.useCustom(this.suggestedStart, this.suggestedEnd);
    }

    this.schedule.availability(this.trade.tradeCode, siteToday(), 28).subscribe({
      next: (availability) => {
        this.availability = availability;
        this.isLoading = false;

        if (!this.suggestedStart && availability.slotMinutes) {
          this.customDuration = this.withDuration(availability.slotMinutes);
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = describeError(error, this.i18n.t('tradeSchedule.calendar.loadFailed'));

        // Nothing to pick from; a custom time is still possible.
        this.mode = 'custom';
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.sending) {
      this.close();
    }
  }

  close(): void {
    this.closed.emit();
  }

  pick(slot: TradeSlot): void {
    this.picked = slot;
    this.sendError = '';
  }

  /** What is about to be sent, in words. */
  get summary(): string {
    const range = this.chosenRange();
    return range ? formatSiteRange(range.start, range.end, this.i18n.current()) : '';
  }

  send(): void {
    if (this.sending) {
      return;
    }

    const range = this.chosenRange();

    if (!range) {
      this.sendError = this.i18n.t(
        this.mode === 'slot' ? 'tradeSchedule.propose.pickSlot' : 'tradeSchedule.propose.chooseCustom'
      );
      return;
    }

    if (new Date(range.start).getTime() <= Date.now()) {
      this.sendError = this.i18n.t('tradeSchedule.jobs.inFuture');
      return;
    }

    this.sending = true;
    this.sendError = '';

    this.tenancy.proposeRepair({
      repairId: Number(this.repair.id),
      tradeUserId: Number(this.trade.userId),
      start: range.start,
      end: range.end,
      isCustomTime: this.mode === 'custom',
      note: this.note.trim() || null
    }).subscribe({
      next: (response) => {
        this.sending = false;

        if (response?.responseBody?.isSuccessful === false) {
          this.sendError = describeError({ error: response }, this.i18n.t('tradeSchedule.propose.failed'));
          return;
        }

        this.sent.emit(response);
      },
      error: (error) => {
        this.sending = false;
        this.sendError = describeError(error, this.i18n.t('tradeSchedule.propose.failed'));
      }
    });
  }

  private chosenRange(): { start: string; end: string } | null {
    if (this.mode === 'slot') {
      return this.picked ? { start: this.picked.start, end: this.picked.end } : null;
    }

    const start = siteInstant(this.customDate, this.customStart);

    if (!start) {
      return null;
    }

    const end = new Date(new Date(start).getTime() + Number(this.customDuration) * 60_000).toISOString();

    return { start, end };
  }

  private useCustom(start: string, end: string | null): void {
    this.mode = 'custom';
    this.customDate = siteDate(start) >= this.today ? siteDate(start) : '';

    const time = siteTime(start);
    this.customStart = this.startTimes.includes(time) ? time : '09:00';

    const minutes = end ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000) : 0;
    this.customDuration = this.withDuration(minutes > 0 ? minutes : 60);
  }

  /** A length the list can show, adding it when it is an unusual one. */
  private withDuration(minutes: number): number {
    if (!this.durations.includes(minutes)) {
      this.durations = [...this.durations, minutes].sort((a, b) => a - b);
    }

    return minutes;
  }

  durationLabel(minutes: number): string {
    return minutes % 60 === 0
      ? this.i18n.t('tradeSchedule.hoursCount', { hours: minutes / 60 })
      : this.i18n.t('tradeSchedule.hours.minutes', { minutes });
  }
}
