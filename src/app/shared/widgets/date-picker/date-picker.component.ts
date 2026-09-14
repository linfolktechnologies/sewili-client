import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  Input,
  OnInit,
  forwardRef,
  inject
} from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * A date field you can actually pick a year in.
 *
 * The native <input type="date"> is fine for a date near today and miserable
 * for one that is not: picking a birth year means clicking the month arrow
 * three hundred times, or knowing that the year segment can be typed into.
 * Both halves of that are invisible. A date of birth is the common case here,
 * so the year is a dropdown and the month is a dropdown, and the grid is only
 * for the day.
 *
 * Speaks the same language as a native date input - an ISO yyyy-MM-dd string -
 * so it is a drop-in for the control it replaces, and anything already sending
 * that value to an API keeps working.
 *
 * Implements ControlValueAccessor, so it binds with [(ngModel)] and with
 * formControlName without the caller knowing which.
 */
@Component({
  selector: 'app-date-picker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DatePickerComponent),
      multi: true
    }
  ],
  templateUrl: './date-picker.component.html'
})
export class DatePickerComponent implements ControlValueAccessor, OnInit {
  private readonly host = inject(ElementRef<HTMLElement>);

  /** Shown when nothing is selected. */
  @Input() placeholder = 'Select a date';

  /**
   * Earliest and latest selectable dates, as yyyy-MM-dd.
   *
   * They also set the range of the year dropdown, which is the point: a date
   * of birth wants 1900..today, a move-in date wants today..+2 years, and a
   * dropdown offering the other one is a dropdown somebody has to scroll past.
   */
  @Input() min = '';
  @Input() max = '';

  /**
   * Whether to land on today when there is no value yet.
   *
   * On by default, because the alternative was worse than empty: an unset date
   * arriving from the API as DateTime.MinValue rendered as 25/01/0001, which
   * reads as data rather than as a blank. Off for a field where today is a
   * misleading suggestion.
   */
  @Input() defaultToToday = true;

  @Input() disabled = false;

  /** yyyy-MM-dd, or '' - the same shape a native date input produces. */
  value = '';

  isOpen = false;

  /** The month the grid is showing. Not necessarily the selected month. */
  viewYear = new Date().getFullYear();
  viewMonth = new Date().getMonth();

  readonly monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  readonly weekdayNames = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

  /** The grid: six rows of seven, nulls for the padding days. */
  weeks: (number | null)[][] = [];

  years: number[] = [];

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  ngOnInit(): void {
    this.buildYears();
    this.buildGrid();
  }

  // ---------- ControlValueAccessor ----------

  writeValue(value: string | Date | null): void {
    const iso = this.toIso(value);

    // A value the form cannot mean. DateTime.MinValue arriving from a .NET API
    // is the usual source, and showing it as 0001 invites somebody to accept a
    // date nobody chose.
    this.value = this.isSensible(iso) ? iso : '';

    if (!this.value && this.defaultToToday) {
      this.value = this.toIso(new Date());
      // Deliberately told to the form: a default the form does not know about
      // is a field that looks filled in and submits empty.
      this.onChange(this.value);
    }

    this.syncViewToValue();
    this.buildGrid();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  // ---------- interaction ----------

  toggle(): void {
    if (this.disabled) {
      return;
    }

    this.isOpen = !this.isOpen;

    if (this.isOpen) {
      this.syncViewToValue();
      this.buildGrid();
    } else {
      this.onTouched();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.isOpen && !this.host.nativeElement.contains(event.target as Node)) {
      this.isOpen = false;
      this.onTouched();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen) {
      this.isOpen = false;
      this.onTouched();
    }
  }

  select(day: number | null): void {
    if (day === null) {
      return;
    }

    const iso = this.isoFrom(this.viewYear, this.viewMonth, day);

    if (this.isBlocked(iso)) {
      return;
    }

    this.value = iso;
    this.onChange(iso);
    this.onTouched();
    this.isOpen = false;
  }

  onYearChange(year: string): void {
    this.viewYear = Number(year);
    this.buildGrid();
  }

  onMonthChange(month: string): void {
    this.viewMonth = Number(month);
    this.buildGrid();
  }

  step(months: number): void {
    const d = new Date(this.viewYear, this.viewMonth + months, 1);
    this.viewYear = d.getFullYear();
    this.viewMonth = d.getMonth();
    this.buildGrid();
  }

  today(): void {
    const now = new Date();

    if (!this.isBlocked(this.toIso(now))) {
      this.select(now.getDate() === 0 ? 1 : now.getDate());
    }

    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth();
    this.buildGrid();
  }

  clear(): void {
    this.value = '';
    this.onChange('');
    this.onTouched();
    this.isOpen = false;
  }

  // ---------- display ----------

  /** dd/MM/yyyy - what the native input showed, so nothing reads differently. */
  get display(): string {
    if (!this.value) {
      return '';
    }

    const [y, m, d] = this.value.split('-');
    return `${d}/${m}/${y}`;
  }

  isSelected(day: number | null): boolean {
    return day !== null && this.isoFrom(this.viewYear, this.viewMonth, day) === this.value;
  }

  isToday(day: number | null): boolean {
    return day !== null && this.isoFrom(this.viewYear, this.viewMonth, day) === this.toIso(new Date());
  }

  isBlocked(iso: string): boolean {
    if (this.min && iso < this.min) {
      return true;
    }

    return !!this.max && iso > this.max;
  }

  isDayBlocked(day: number | null): boolean {
    return day !== null && this.isBlocked(this.isoFrom(this.viewYear, this.viewMonth, day));
  }

  // ---------- internals ----------

  private buildYears(): void {
    // Bounded by min/max where given, so a birth-date field does not offer
    // 2040 and a move-in field does not offer 1900.
    const thisYear = new Date().getFullYear();
    const first = this.min ? Number(this.min.slice(0, 4)) : thisYear - 100;
    const last = this.max ? Number(this.max.slice(0, 4)) : thisYear + 10;

    this.years = [];
    for (let y = last; y >= first; y--) {
      this.years.push(y);
    }
  }

  private buildGrid(): void {
    const firstOfMonth = new Date(this.viewYear, this.viewMonth, 1);
    const daysInMonth = new Date(this.viewYear, this.viewMonth + 1, 0).getDate();

    // Monday-first: getDay() is Sunday-first, so Sunday's 0 becomes 6.
    const lead = (firstOfMonth.getDay() + 6) % 7;

    const cells: (number | null)[] = [
      ...Array<null>(lead).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1)
    ];

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    this.weeks = [];
    for (let i = 0; i < cells.length; i += 7) {
      this.weeks.push(cells.slice(i, i + 7));
    }
  }

  private syncViewToValue(): void {
    const source = this.value || this.toIso(new Date());
    this.viewYear = Number(source.slice(0, 4));
    this.viewMonth = Number(source.slice(5, 7)) - 1;
  }

  private isoFrom(year: number, month: number, day: number): string {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  /**
   * Anything before 1900 is treated as no value at all.
   *
   * .NET's DateTime.MinValue serialises as year 0001 and is how "not set"
   * reaches this component from the API. Nobody using this site was born
   * before 1900, so the cut is safe and the alternative - rendering it - puts
   * a date on screen that somebody may submit unchanged.
   */
  private isSensible(iso: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return false;
    }

    return Number(iso.slice(0, 4)) >= 1900;
  }

  private toIso(value: string | Date | null | undefined): string {
    if (!value) {
      return '';
    }

    if (value instanceof Date) {
      return isNaN(value.getTime())
        ? ''
        : this.isoFrom(value.getFullYear(), value.getMonth(), value.getDate());
    }

    const text = String(value).trim();

    // Already ISO, possibly with a time part the caller does not want back.
    const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) {
      return match[1];
    }

    const parsed = new Date(text);
    return isNaN(parsed.getTime())
      ? ''
      : this.isoFrom(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
}
