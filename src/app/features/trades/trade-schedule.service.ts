import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One bookable slot. `start`/`end` are UTC instants; `label` is the Colombo time. */
export interface TradeSlot {
  start: string;
  end: string;
  label: string;
  available: boolean;
}

/** One day of the calendar. No working hours that day means no slots. */
export interface TradeAvailabilityDay {
  /** yyyy-MM-dd, in Colombo. */
  date: string;
  dayName: string;
  slots: TradeSlot[];
}

export interface TradeAvailability {
  timeZone: string;
  slotMinutes: number;
  days: TradeAvailabilityDay[];
}

/** One working window. Times are Colombo wall-clock "HH:mm"; 0 = Sunday. */
export interface TradeWorkingHours {
  dayOfWeek: number;
  start: string;
  end: string;
}

export interface TradeTimeOff {
  id: number;
  startsOn: string;
  endsOn: string;
  reason?: string | null;
}

/**
 * A booking as RepairBookingStatus names it. The API may send the number or the
 * name, so both are read through {@link bookingStatusName}.
 */
export type RepairBookingStatusName =
  | 'Proposed'
  | 'TraderAccepted'
  | 'TraderDeclined'
  | 'TraderCountered'
  | 'ManagerConfirmed'
  | 'TenantAccepted'
  | 'TenantRejected'
  | 'Cancelled';

const BOOKING_STATUSES: RepairBookingStatusName[] = [
  'Proposed',
  'TraderAccepted',
  'TraderDeclined',
  'TraderCountered',
  'ManagerConfirmed',
  'TenantAccepted',
  'TenantRejected',
  'Cancelled'
];

/** The status's name, whether the server sent 3 or "TraderCountered". */
export function bookingStatusName(status: unknown): RepairBookingStatusName | '' {
  if (typeof status === 'number') {
    return BOOKING_STATUSES[status] ?? '';
  }

  const text = String(status ?? '').trim();

  if (/^\d+$/.test(text)) {
    return BOOKING_STATUSES[Number(text)] ?? '';
  }

  return BOOKING_STATUSES.find((name) => name.toLowerCase() === text.toLowerCase()) ?? '';
}

/** One job request, as the tradesperson sees it. */
export interface TradeJob {
  bookingId: number;
  status: number | string;
  start: string;
  end: string;
  isCustomTime: boolean;
  counterStart?: string | null;
  counterEnd?: string | null;
  repair: { id: number; title: string; description?: string | null };

  /** Suburb and city until the manager confirms; the full address after. */
  property: { addressText?: string | null };
  manager: { name?: string | null };
  tenantSuggestedStart?: string | null;
  tenantSuggestedEnd?: string | null;
  tenantRejectReason?: string | null;
  traderDeclineReason?: string | null;
  canAccept: boolean;
  canDecline: boolean;
  canCounter: boolean;

  /** The repair's own status: Completed once the manager has closed the whole job. */
  repairStatusName?: string | null;

  // The tradesperson's report on the work, once sent.
  workReportedOn?: string | null;
  workOutcome?: number | null;
  workOutcomeName?: string | null;
  workNote?: string | null;
  workFiles?: WorkFile[] | null;
  completionApprovedOn?: string | null;
  canReport?: boolean;

  // The finished repair's files: kept until the cleaner deletes them.
  filesDeleteAfter?: string | null;
  filesDeletedOn?: string | null;
  canDownloadFiles?: boolean;
}

/** One file of proof on a work report. */
export interface WorkFile {
  path: string;
  fileName?: string | null;
}

/**
 * What the visit came to. The values are RepairWorkOutcome on the server; the
 * words are i18n keys under tradeSchedule.work.outcome.
 */
export const WORK_OUTCOMES: { value: number; key: string; icon: string }[] = [
  { value: 1, key: 'workCompleted', icon: 'mdi-check-decagram-outline' },
  { value: 2, key: 'investigationDone', icon: 'mdi-magnify' }
];

export function workOutcomeKey(value: number | null | undefined): string {
  return WORK_OUTCOMES.find((o) => o.value === Number(value))?.key ?? 'workCompleted';
}

/** A file is shown as a document link unless it is plainly a picture. */
export function isDocumentPath(path: string | null | undefined): boolean {
  return /\.pdf($|\?)/i.test(String(path || ''));
}

export interface TradeSchedule {
  slotMinutes: number;
  hours: TradeWorkingHours[];
  timeOff: TradeTimeOff[];
  bookings: TradeJob[];
}

/**
 * A tradesperson's calendar and the job requests that fill it.
 *
 * Two services behind one class. The calendar - working hours, time off, the
 * free/busy slots - lives in user-api beside the rest of the trade profile; the
 * job requests live in property-api, because a job is a booking against a
 * repair and repairs live there. The page does not care which.
 *
 * Nothing here swallows errors. Every caller is either a page that has to say
 * "the calendar could not be loaded" or a form somebody just submitted, and
 * both need the server's own sentence rather than a silent empty answer.
 */
@Injectable({ providedIn: 'root' })
export class TradeScheduleService {
  private readonly http = inject(HttpClient);
  private readonly tradesUrl = `${environment.userUrl}trades/`;
  private readonly tenancyUrl = `${environment.propertyUrl}tenancy/`;

  /**
   * On every read. These are lookups a page makes on its own, not something
   * the reader asked for: a refused one must not sign anybody out (the 401
   * path does that), nor throw the whole profile page over to /404 while the
   * calendar is the only part that failed.
   */
  private readonly quiet = new HttpHeaders({ 'x-optional-auth': '1', 'x-skip-404-redirect': '1' });

  // ---------- the calendar, user-api ----------

  /** Free and busy slots. Anonymous callers are fine; no job details are ever in it. */
  availability(tradeCode: string, from: string, days = 28): Observable<TradeAvailability> {
    const params = new HttpParams().set('from', from).set('days', days);

    return this.http
      .get<any>(`${this.tradesUrl}${encodeURIComponent(tradeCode)}/availability`, { params, headers: this.quiet })
      .pipe(map((response) => this.require(response) as TradeAvailability));
  }

  mySchedule(): Observable<TradeSchedule> {
    return this.http
      .get<any>(`${this.tradesUrl}me/schedule`, { headers: this.quiet })
      .pipe(map((response) => this.require(response) as TradeSchedule));
  }

  /** Replaces every working window at once, with the slot length. */
  saveSchedule(slotMinutes: number, hours: TradeWorkingHours[]): Observable<any> {
    return this.http
      .post<any>(`${this.tradesUrl}me/schedule`, { slotMinutes, hours })
      .pipe(map((response) => this.require(response, true)));
  }

  addTimeOff(startsOn: string, endsOn: string, reason: string | null): Observable<any> {
    return this.http
      .post<any>(`${this.tradesUrl}me/time-off`, { startsOn, endsOn, reason })
      .pipe(map((response) => this.require(response, true)));
  }

  removeTimeOff(id: number): Observable<any> {
    return this.http
      .post<any>(`${this.tradesUrl}me/time-off/delete`, { id })
      .pipe(map((response) => this.require(response, true)));
  }

  // ---------- job requests, property-api ----------

  jobs(): Observable<TradeJob[]> {
    return this.http
      .get<any>(`${this.tenancyUrl}trade-jobs`, { headers: this.quiet })
      .pipe(map((response) => (this.require(response, true) as TradeJob[]) ?? []));
  }

  /**
   * The tradesperson's report: what the visit came to, a note, and the proof.
   * Sent again before the tenant approves, it replaces the earlier one - files
   * included, so the list sent is the whole list.
   */
  reportWork(bookingId: number, outcome: number, note: string, files: WorkFile[]): Observable<any> {
    return this.http
      .post<any>(`${this.tenancyUrl}trade-jobs/report`, { bookingId, outcome, note, files })
      .pipe(map((response) => this.require(response, true)));
  }

  acceptJob(bookingId: number): Observable<any> {
    return this.http
      .post<any>(`${this.tenancyUrl}trade-jobs/accept`, { bookingId })
      .pipe(map((response) => this.require(response, true)));
  }

  declineJob(bookingId: number, reason: string): Observable<any> {
    return this.http
      .post<any>(`${this.tenancyUrl}trade-jobs/decline`, { bookingId, reason })
      .pipe(map((response) => this.require(response, true)));
  }

  counterJob(bookingId: number, start: string, end: string): Observable<any> {
    return this.http
      .post<any>(`${this.tenancyUrl}trade-jobs/counter`, { bookingId, start, end })
      .pipe(map((response) => this.require(response, true)));
  }

  /**
   * The content, or an error carrying the server's sentence.
   *
   * Some routes answer 200 with isSuccessful false for a refusal, so the body
   * decides as well as the status.
   */
  private require(response: any, allowEmpty = false): any {
    const body = response?.responseBody ?? response?.ResponseBody;

    if (body?.isSuccessful === false || body?.IsSuccessful === false) {
      throw { error: response };
    }

    const content = body?.content ?? body?.Content ?? null;

    if (content === null && !allowEmpty) {
      throw { error: response };
    }

    return content;
  }
}

/**
 * The server's sentence from a failed call, or the fallback.
 *
 * Reads the body the error interceptor keeps on its ApiError (4xx only), then
 * the ApiError's own message, which the interceptor has already made safe to
 * show - a 5xx never carries the .NET exception text this far.
 */
export function describeError(error: any, fallback: string): string {
  const body = error?.error?.responseBody ?? error?.error?.ResponseBody;
  const description = body?.description ?? body?.Description;
  const sentence = Array.isArray(description) ? description[0] : description;

  if (String(sentence ?? '').trim()) {
    return String(sentence).trim();
  }

  return error?.name === 'ApiError' && String(error?.message || '').trim()
    ? String(error.message).trim()
    : fallback;
}
