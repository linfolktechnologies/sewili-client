import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import {
  CaptureAvailabilityDto,
  CaptureDayDto,
  CaptureSlotDto,
  PaymentService,
  SlotVideographer
} from '../../../shared/services/payment.service';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  isPadding: boolean;
  isBookable: boolean;
  day: CaptureDayDto | null;
}

export interface CaptureSlotSelection {
  startDate: string;
  endDate: string;
  label: string;

  /** The crew member the buyer picked. The API books this person or refuses. */
  videographerUserId: number;
  videographerName: string;
}

@Component({
  selector: 'app-capture-slot-picker',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './capture-slot-picker.component.html',
  styleUrl: './capture-slot-picker.component.scss'
})
export class CaptureSlotPickerComponent implements OnInit {
  /** Currently chosen slot start (UTC ISO), so reopening keeps the selection. */
  @Input() selectedStart: string | null = null;

  @Output() slotChosen = new EventEmitter<CaptureSlotSelection>();
  @Output() closed = new EventEmitter<void>();

  readonly weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  availability: CaptureAvailabilityDto | null = null;
  isLoading = true;
  loadError = '';

  monthCursor = new Date();
  cells: CalendarCell[] = [];

  activeDay: CaptureDayDto | null = null;
  pendingSlot: CaptureSlotDto | null = null;

  /** The person chosen out of {@link pendingSlot}, once there is one. */
  pendingVideographer: SlotVideographer | null = null;

  /**
   * Open while the buyer decides between the people free at one time.
   *
   * Only raised when there is an actual choice - a slot with one videographer
   * free is not a decision, and making somebody confirm the only option is a
   * dialog that exists to be dismissed.
   */
  chooserSlot: CaptureSlotDto | null = null;

  constructor(private paymentService: PaymentService) { }

  ngOnInit(): void {
    this.monthCursor = this.startOfMonth(new Date());
    this.load();
  }

  get monthLabel(): string {
    return this.monthCursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }

  get workingHoursLabel(): string {
    return this.availability?.workingHours || '09:00 - 16:00';
  }

  get canGoBack(): boolean {
    return this.startOfMonth(this.monthCursor) > this.startOfMonth(new Date());
  }

  previousMonth(): void {
    if (!this.canGoBack) {
      return;
    }

    this.monthCursor = new Date(this.monthCursor.getFullYear(), this.monthCursor.getMonth() - 1, 1);
    this.load();
  }

  nextMonth(): void {
    this.monthCursor = new Date(this.monthCursor.getFullYear(), this.monthCursor.getMonth() + 1, 1);
    this.load();
  }

  selectDay(cell: CalendarCell): void {
    if (!cell.isBookable || !cell.day) {
      return;
    }

    this.activeDay = cell.day;
    this.pendingSlot = null;
    this.pendingVideographer = null;
  }

  selectSlot(slot: CaptureSlotDto): void {
    if (!slot.isAvailable) {
      return;
    }

    const crew = slot.videographers ?? [];

    // More than one person free means there is something to decide, so the
    // cards come up. One means there is not.
    if (crew.length > 1) {
      this.chooserSlot = slot;
      return;
    }

    this.pendingSlot = slot;
    this.pendingVideographer = crew[0] ?? null;
  }

  /** Takes the choice from the cards and closes them. */
  chooseVideographer(person: SlotVideographer): void {
    this.pendingSlot = this.chooserSlot;
    this.pendingVideographer = person;
    this.chooserSlot = null;
  }

  closeChooser(): void {
    this.chooserSlot = null;
  }

  /** How many are free, for the hint on the chip. */
  crewCount(slot: CaptureSlotDto): number {
    return (slot.videographers ?? []).length;
  }

  /** Whole stars for a card, so a 4.2 draws four. */
  stars(rating: number): number[] {
    const filled = Math.round(rating);
    return [1, 2, 3, 4, 5].map((star) => (star <= filled ? 1 : 0));
  }

  isSlotSelected(slot: CaptureSlotDto): boolean {
    return this.pendingSlot?.startDate === slot.startDate;
  }

  /** Nothing can be confirmed until a person is chosen, not only a time. */
  get canConfirm(): boolean {
    return !!this.pendingSlot && !!this.pendingVideographer;
  }

  isDaySelected(cell: CalendarCell): boolean {
    return !!this.activeDay && !!cell.day && this.activeDay.dateKey === cell.day.dateKey;
  }

  isDayOfSelection(cell: CalendarCell): boolean {
    if (!this.selectedStart || !cell.day) {
      return false;
    }

    return cell.day.slots.some((slot) => slot.startDate === this.selectedStart);
  }

  confirm(): void {
    if (!this.pendingSlot || !this.activeDay || !this.pendingVideographer) {
      return;
    }

    const person = this.pendingVideographer;

    this.slotChosen.emit({
      startDate: this.pendingSlot.startDate,
      endDate: this.pendingSlot.endDate,

      // The name is part of what was agreed, so it belongs in the label the
      // buyer sees on the form afterwards rather than only the time.
      label: `${this.formatDayLabel(this.activeDay)}, ${this.pendingSlot.startTimeLabel} - ${this.pendingSlot.endTimeLabel} with ${person.name}`,
      videographerUserId: person.userId,
      videographerName: person.name
    });
  }

  close(): void {
    this.closed.emit();
  }

  formatDayLabel(day: CaptureDayDto): string {
    const [year, month, dayOfMonth] = day.dateKey.split('-').map(Number);
    const date = new Date(year, (month || 1) - 1, dayOfMonth || 1);

    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  }

  private load(): void {
    this.isLoading = true;
    this.loadError = '';
    this.activeDay = null;
    this.pendingSlot = null;

    const from = this.startOfMonth(this.monthCursor);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 0);

    this.paymentService.getAvailability(this.toDateKey(from), this.toDateKey(to)).subscribe({
      next: (availability) => {
        this.isLoading = false;
        this.availability = availability;
        this.buildCells();
        this.preselectFirstOpenDay();
      },
      error: (error) => {
        this.isLoading = false;
        this.availability = null;
        this.cells = [];
        this.loadError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.message
          ?? 'Could not load available dates.'
        ).trim() || 'Could not load available dates.';
      }
    });
  }

  /** Lays the month out Monday first, padding the leading and trailing weeks. */
  private buildCells(): void {
    const cells: CalendarCell[] = [];
    const year = this.monthCursor.getFullYear();
    const month = this.monthCursor.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // getDay() is Sunday based; shift so Monday is the first column.
    const leadingBlanks = (firstOfMonth.getDay() + 6) % 7;

    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ dateKey: `pad-${i}`, dayNumber: 0, isPadding: true, isBookable: false, day: null });
    }

    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
      const dateKey = this.toDateKey(new Date(year, month, dayNumber));
      const day = this.availability?.days.find((item) => item.dateKey === dateKey) ?? null;
      const isBookable = !!day && day.isWorkingDay && day.slots.some((slot) => slot.isAvailable);

      cells.push({ dateKey, dayNumber, isPadding: false, isBookable, day });
    }

    this.cells = cells;
  }

  private preselectFirstOpenDay(): void {
    const selected = this.cells.find((cell) => this.isDayOfSelection(cell));
    const target = selected ?? this.cells.find((cell) => cell.isBookable);

    if (target?.day) {
      this.activeDay = target.day;
      this.pendingSlot = target.day.slots.find((slot) => slot.startDate === this.selectedStart) ?? null;
    }
  }

  private startOfMonth(value: Date): Date {
    return new Date(value.getFullYear(), value.getMonth(), 1);
  }

  private toDateKey(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
