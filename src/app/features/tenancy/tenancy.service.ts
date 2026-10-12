import { HttpResponse, HttpHeaders, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { saveDownload } from '../../shared/common/file-download';
import { ResponseModel } from '../../shared/models/response.mode';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/**
 * Where an agreement has got to.
 *
 * Mirrors sewili.data.domain.Enums.TenantAgreementStatus. Matched by name
 * rather than by number wherever it is shown: the application enum's numbers
 * have already moved once and quietly re-labelled every card on the page.
 */
export type TenantAgreementStatusName =
  | 'Draft'
  | 'OfferedToTenant'
  | 'TenantAccepted'
  | 'AwaitingConditionReport'
  | 'Active'
  | 'Ended'
  | 'Cancelled'
  | 'TenantRejected';

/**
 * Here, or privately. Mirrors TenantAgreementTrack.
 *
 * Typed as plain numbers rather than `as const`: the values are bound to a
 * radio group and compared against a field the server fills in, and literal
 * types turn both of those into compile errors about 0 and 1 not overlapping.
 */
export const AGREEMENT_TRACK: { withSewili: number; outsideSewili: number } = {
  withSewili: 0,
  outsideSewili: 1
};

/**
 * A part of a property, for the walkthrough. Mirrors PropertySectionType.
 *
 * A type plus a free-text label rather than a member per room: a house with
 * three bathrooms should not need three enum members.
 */
export const PROPERTY_SECTIONS: { value: number; label: string }[] = [
  { value: 1, label: 'Kitchen' },
  { value: 2, label: 'Living room' },
  { value: 3, label: 'Dining room' },
  { value: 4, label: 'Bedroom' },
  { value: 5, label: 'Bathroom' },
  { value: 6, label: 'Ensuite' },
  { value: 7, label: 'Laundry' },
  { value: 8, label: 'Hallway' },
  { value: 9, label: 'Staircase' },
  { value: 10, label: 'Balcony' },
  { value: 11, label: 'Garage' },
  { value: 12, label: 'Garden' },
  { value: 13, label: 'Exterior' },
  { value: 14, label: 'Roof' },
  { value: 15, label: 'Storage' },
  { value: 16, label: 'Driveway' },
  { value: 17, label: 'Fence' },
  { value: 18, label: 'Pool area' },
  { value: 19, label: 'Meters' },
  { value: 0, label: 'Other' }
];

/** How urgent a repair is. The values are RepairUrgency on the server. */
export const REPAIR_URGENCY: { value: number; label: string; hint: string }[] = [
  { value: 0, label: 'Low', hint: 'Whenever it suits' },
  { value: 1, label: 'Normal', hint: 'Within a week or two' },
  { value: 2, label: 'High', hint: 'Gets in the way of daily life' },
  { value: 3, label: 'Emergency', hint: 'Danger, flooding, no power or no way to lock up' }
];

/**
 * What lies behind a repair. The values are RepairCause on the server; the
 * words are i18n keys under repairCause.
 */
export const REPAIR_CAUSE: { value: number; key: string; icon: string }[] = [
  { value: 1, key: 'emergencyDamage', icon: 'mdi-hammer-wrench' },
  { value: 2, key: 'buildingDefect', icon: 'mdi-home-alert-outline' }
];

export interface RaiseRepairRequest {
  agreementCode: string;
  sectionType: number;
  sectionLabel?: string | null;
  title: string;
  description?: string | null;
  urgency: number;
  cause: number;
  imagePaths: string[];
}

export interface ScheduleRepairRequest {
  repairId: number;
  /** An instant (toISOString), like every date the site stores. */
  scheduledFor: string;
  assignedProfessionalName?: string | null;
  assignedProfessionalPhone?: string | null;
  assignedProfessionalTrade?: string | null;
  estimatedCost?: number | null;

  /**
   * Set when the manager picked somebody from the list rather than typing a
   * name.
   *
   * The server then takes the name and number from that person's own record,
   * so a booking is tied to an account rather than to a string - which is what
   * lets the tradesperson see the job on their own screen, and what stops a
   * typo in a phone number reaching the tenant.
   */
  handymanUserId?: number | null;
}

/** A row in "my tenancies", from either side. */
export interface TenantAgreementSummary {
  agreementCode: string;
  rentalApplicationId: number | null;
  advertId: number;
  advertTitle: string | null;
  coverImage: string | null;
  statusName: string;
  counterpartyName: string | null;
  monthlyRent: number;
  moveInDate: string | null;
  leaseEndDate: string | null;
  viewerIsTenant: boolean;
  actionsWaiting: number;
}

/** What the applicant sends when they answer the offer. */
export interface RespondToOfferRequest {
  rentalApplicationId: number;
  accept: boolean;
  note?: string | null;

  /**
   * yyyy-MM-dd, or null when they accept without committing to a date.
   *
   * Sent as a plain date rather than an instant on purpose: a move-in day is
   * not a moment, and putting a timezone on it is how a date agreed on the 1st
   * arrives at the landlord as the 31st.
   */
  moveInDate?: string | null;
}

export interface UploadDraftRequest {
  agreementCode: string;
  documentPath: string;
  monthlyRent?: number | null;
  bondAmount?: number | null;
  leaseStartDate?: string | null;
  leaseEndDate?: string | null;
  leaseMonths?: number | null;
}

export interface AddConditionSectionRequest {
  agreementCode: string;
  sectionType: number;
  sectionLabel?: string | null;
  landlordNote?: string | null;
  imagePaths: string[];
}

export interface ConditionSectionResponseRequest {
  itemId: number;
  accept: boolean;
  note?: string | null;
  imagePaths: string[];
}

/**
 * The tenancy: everything after an application is accepted.
 *
 * Served by property-api, not advert-api - a listing ends when somebody is
 * accepted, and what follows is about a property somebody now lives in.
 *
 * No `api/` in the paths. The gateway's cluster address already ends in /api,
 * so a client that includes it produces /api/api/... and a 404 that reads like
 * a missing endpoint.
 */
/**
 * Somebody bookable onto a repair, as the picker lists them.
 *
 * The trade and the town are their own fields rather than decoration on the
 * name, so choosing one can prefill "their trade" without parsing a string
 * back apart - which works until somebody has a bracket in their name.
 */
export interface HandymanOption {
  userId: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  trade?: string | null;
  baseCity?: string | null;
  isVerified: boolean;
  tradeCode?: string | null;

  /**
   * A listed Sewili Trades member with a calendar. Picking one of these sends
   * the repair to them to accept first; anybody else is booked in one step.
   */
  isSewiliTrade?: boolean | null;
}

/** The manager's proposed time for a Sewili Trades member. Instants are UTC. */
export interface ProposeRepairRequest {
  repairId: number;
  tradeUserId: number;
  start: string;
  end: string;
  isCustomTime: boolean;
  note?: string | null;
}

/**
 * Who carries out a routine inspection, when it is not the manager: somebody
 * from Sewili Trades (by account), or an expert from outside (by name).
 */
export interface InspectorChoice {
  conductedByUserId?: number | null;
  isExternal: boolean;
  name?: string | null;
  trade?: string | null;
  phone?: string | null;
}

/** The manager's lease break / lease end form, as the API takes it. */
export interface TenancyExitForm {
  exitDate: string | null;
  paymentsNote: string | null;
  amountOutstanding: number | null;
  keysReturned: boolean;
  keysReturnedOn: string | null;
  keysNote: string | null;
  managerNote: string | null;
  documents: { title: string; path: string }[] | null;
}

@Injectable({ providedIn: 'root' })
export class TenancyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.propertyUrl + 'tenancy/';
  private readonly session = inject(SessionRefreshService);

  /** The media service refuses documents above this; checked here first so nobody waits for the upload to learn it. */
  private static readonly maxDocumentBytes = 15_000_000;

  // ---------- the offer ----------

  /**
   * Accept or decline the landlord's offer.
   *
   * Accepting raises the agreement in Draft and tells the landlord to continue;
   * it does not commit the tenant to anything, because they still have the
   * terms to read before they sign.
   */
  respondToOffer(request: RespondToOfferRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'offer/respond', {
      ...request,
      moveInDate: TenancyService.instant(request.moveInDate)
    });
  }

  /**
   * A yyyy-MM-dd day as the UTC instant that starts it.
   *
   * Every date column behind these routes is `timestamp with time zone`, and a
   * bare "2026-10-01" reaches .NET with no zone attached - which Npgsql refuses
   * to write rather than guess about. Pinning it to UTC midnight here keeps the
   * day the user actually picked: building the Date from parts and letting the
   * browser apply its own offset is how a move-in date agreed on the 1st is
   * stored as the 30th.
   */
  private static instant(day: string | null | undefined): string | null {
    const iso = String(day || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      // Already an instant, or nothing at all. Either way, unchanged.
      return iso || null;
    }

    return `${iso}T00:00:00.000Z`;
  }

  // ---------- the landlord's wizard ----------

  setTrack(agreementCode: string, track: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/track', {
      agreementCode,
      track
    });
  }

  uploadDraft(request: UploadDraftRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/draft', {
      ...request,
      leaseStartDate: TenancyService.instant(request.leaseStartDate),
      leaseEndDate: TenancyService.instant(request.leaseEndDate)
    });
  }

  addConditionSection(request: AddConditionSectionRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/condition/section', request);
  }

  /** The id goes on the query string; the route takes no body. */
  removeConditionSection(itemId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'agreement/condition/section/remove',
      null,
      { params: { itemId: String(itemId) } }
    );
  }

  sendToTenant(agreementCode: string, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/send', {
      agreementCode,
      note: note ?? null
    });
  }

  // ---------- the tenant answers the agreement ----------

  respondToAgreement(
    agreementCode: string,
    accept: boolean,
    note?: string | null
  ): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/respond', {
      agreementCode,
      accept,
      note: note ?? null
    });
  }

  // ---------- bringing it to a close ----------
  //
  // A lease break the tenant asks for, or a lease end the manager prepares in
  // the week before the end date. Every call answers with the whole agreement,
  // flags and all, the same as the rest of this page.

  requestLeaseBreak(agreementCode: string, exitDate: string, reason: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/break/request', { agreementCode, exitDate, reason });
  }

  withdrawLeaseBreak(agreementCode: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/break/withdraw', { agreementCode });
  }

  decideLeaseBreak(agreementCode: string, approve: boolean, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/break/decide', { agreementCode, approve, note: note ?? null });
  }

  startLeaseEnd(agreementCode: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/end/start', { agreementCode });
  }

  saveExit(agreementCode: string, form: TenancyExitForm): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/save', { agreementCode, ...form });
  }

  sendExit(agreementCode: string, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/send', { agreementCode, note: note ?? null });
  }

  answerExit(agreementCode: string, accept: boolean, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/answer', { agreementCode, accept, note: note ?? null });
  }

  endLease(agreementCode: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/end/complete', { agreementCode });
  }

  deleteTenancyImages(agreementCode: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'exit/images/delete', { agreementCode });
  }

  // ---------- the tenancy begins ----------

  setDates(
    agreementCode: string,
    moveInDate: string,
    keyHandoverDate?: string | null
  ): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'agreement/dates', {
      agreementCode,
      moveInDate: TenancyService.instant(moveInDate),
      keyHandoverDate: TenancyService.instant(keyHandoverDate)
    });
  }

  respondToConditionSection(request: ConditionSectionResponseRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'condition/respond', request);
  }

  submitConditionReport(agreementCode: string, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'condition/submit', {
      agreementCode,
      note: note ?? null
    });
  }

  finaliseConditionReport(agreementCode: string, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'condition/finalise', {
      agreementCode,
      note: note ?? null
    });
  }

  // ---------- routine inspections ----------

  /**
   * Proposes a routine inspection. The times are instants - the landlord
   * picks a day and a time in their own zone, and the browser turns that into
   * UTC - unlike move-in dates, which are calendar days.
   */
  scheduleInspection(
    agreementCode: string,
    startIso: string,
    endIso: string,
    note?: string | null,
    inspector?: InspectorChoice | null
  ): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'inspection/schedule', {
      agreementCode,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      intervalMonths: 6,
      note: note || null,
      conductedByUserId: inspector?.conductedByUserId ?? null,
      inspectorIsExternal: inspector?.isExternal ?? false,
      inspectorName: inspector?.name ?? null,
      inspectorTrade: inspector?.trade ?? null,
      inspectorPhone: inspector?.phone ?? null
    });
  }

  /** The tenant accepts a proposed time, or declines it with a note. */
  respondToInspection(inspectionId: number, accept: boolean, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'inspection/respond', {
      inspectionId,
      accept,
      note: note || null
    });
  }

  /** The landlord proposes a different time; it goes back to the tenant. */
  rescheduleInspection(
    inspectionId: number,
    startIso: string,
    endIso: string,
    note?: string | null
  ): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'inspection/reschedule', {
      inspectionId,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      note: note || null
    });
  }

  // ---------- reading ----------

  /**
   * One agreement, by its code rather than its id.
   *
   * The code is what appears in the email and on the paperwork, so it is the
   * thing somebody has in front of them when they come looking.
   */
  getAgreement(agreementCode: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'agreement', {
      params: { agreementCode: String(agreementCode).trim() }
    });
  }

  /**
   * Every agreement this account is a party to, in either role.
   *
   * Pass `quiet` from any page that merely decorates itself with the answer.
   * Without it a refusal goes through the error interceptor's session path: one
   * refresh, then - if the retry is refused too - every auth key cleared and a
   * redirect to /unauthorized. That is right for the tenancy page, where the
   * person is waiting on this call, and was ruinous on the applications page,
   * where it signed everybody out the moment property-api refused their token.
   */
  getMyAgreements(quiet = false): Observable<ResponseModel> {
    // Only the quiet, background form is skipped for a visitor - the answer
    // would be a 401 the browser prints on a page that asked for nothing.
    // The tenancy page itself still asks, so a lapsed session there is
    // handled the way every signed-in page handles one.
    if (quiet && !this.session.looksSignedIn()) {
      return of({ responseBody: { content: [] } } as unknown as ResponseModel);
    }

    return this.http.get<ResponseModel>(
      this.baseUrl + 'mine',
      quiet ? { headers: { 'x-optional-auth': '1', 'x-skip-404-redirect': '1' } } : {}
    );
  }

  // ---------- files ----------

  /**
   * Puts a file in the media store and answers with the URL to record.
   *
   * The title is unique per upload on purpose. The media service files by
   * type, resource and title, and clears that folder before writing anything
   * that is not an advert photograph - so two walkthrough photographs sharing a
   * title means the second one deletes the first.
   */
  uploadFile(file: File, agreementCode: string, kind: 'draft' | 'photo'): Observable<string> {
    if (kind === 'draft' && file.size > TenancyService.maxDocumentBytes) {
      return throwError(() => new Error('The agreement can be up to 15 MB. Please choose a smaller file.'));
    }

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return this.readAsDataUrl(file).pipe(
      switchMap((dataUrl) =>
        kind === 'draft'
          // The agreement goes to the document route, which stores the file
          // exactly as uploaded. The image route decodes every upload with
          // ImageMagick to resize it, and a PDF sent there failed with
          // "FailedToExecuteCommand 'gs'" - Ghostscript is not installed, and
          // installing it would only have turned the agreement into a
          // one-page JPEG.
          ? this.http.post<any>(`${environment.mediaUrl}Images/UploadDocument`, {
              file: dataUrl,
              fileName: file.name,
              title: `tenancy-${agreementCode}-draft`,
              description: `Tenancy ${agreementCode}`
            })
          // 2 is FileResourceType.Property: a photograph of a bathroom is a
          // picture of the property.
          : this.http.post<any>(`${environment.mediaUrl}Images/UploadImageCropped`, {
              id: 0,
              title: `tenancy-${agreementCode}-${kind}-${stamp}`,
              description: `Tenancy ${agreementCode}`,
              file: dataUrl,
              publicId: '',
              url: '',
              relativeUrl: '',
              imageType: 2,
              resourceId: 0,
              fileName: file.name
            })
      ),
      map((response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
        const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
        const absolute = String(content?.url ?? content?.Url ?? '').trim();

        if (!relative && !absolute) {
          throw new Error(
            String(response?.responseBody?.description ?? 'That file could not be uploaded.')
          );
        }

        // Through the gateway rather than the storage provider's own address,
        // so the stored value outlives whichever provider is behind it.
        return relative ? `${environment.mediaUrl}Images/${relative}` : absolute;
      })
    );
  }

  // ---------- repairs ----------

  getRepairs(agreementCode: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'repairs', { params: { agreementCode } });
  }

  raiseRepair(request: RaiseRepairRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/raise', request);
  }

  /** Books a repair, or changes the booking. The tenant is asked to confirm either way. */
  /**
   * People a manager can book onto a repair, matching what they have typed.
   *
   * Both kinds: users holding the HANDYMAN role, granted by hand before the
   * trades directory existed, and listed tradespeople. The server merges them
   * because a manager looking for somebody to fix a leak does not care which.
   *
   * Falls back to an empty list rather than erroring. This feeds a suggestion
   * dropdown, and a manager who can still type a name should not be blocked by
   * the lookup being unavailable.
   */
  findHandymen(search: string): Observable<HandymanOption[]> {
    const term = (search ?? '').trim();

    return this.http
      .get<ResponseModel>(this.baseUrl + 'handymen', term ? { params: { search: term } } : {})
      .pipe(
        map((response) => (response?.responseBody?.content as HandymanOption[]) ?? []),
        catchError(() => of([] as HandymanOption[]))
      );
  }

  scheduleRepair(request: ScheduleRepairRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/schedule', request);
  }

  // ---------- repair bookings with a Sewili Trades member ----------
  //
  // The manager proposes a time; the tradesperson accepts, declines or
  // suggests another; the manager confirms; only then is the tenant asked.
  // Each answer comes back as the server's verdict, and the page reloads the
  // repairs rather than guessing what changed.

  proposeRepair(request: ProposeRepairRequest): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/propose', request);
  }

  /** TraderAccepted -> ManagerConfirmed. The tenant is told now, not before. */
  confirmRepairBooking(bookingId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/booking/confirm', { bookingId });
  }

  /** Takes the tradesperson's own suggested time - they have already agreed to it. */
  acceptRepairCounter(bookingId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/booking/accept-counter', { bookingId });
  }

  cancelRepairBooking(bookingId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/booking/cancel', { bookingId });
  }

  /**
   * Every file on a completed repair as one ZIP, saved by the browser. For
   * the manager, the landlord and the tradesperson who did it, until the file
   * cleaner deletes them. Emits the saved name.
   */
  downloadRepairFiles(repairId: number, requestCode: string): Observable<string> {
    return this.http
      .get(`${this.baseUrl}repairs/${repairId}/files`, {
        responseType: 'blob',
        observe: 'response',
        withCredentials: true,
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(map((response: HttpResponse<Blob>) => saveDownload(response, `repair-${requestCode || repairId}-files.zip`)));
  }

  /** The tenant agrees the tradesperson has finished. The manager then closes the repair. */
  approveRepairCompletion(repairId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/approve-completion', { repairId });
  }

  /** The tenant cannot make the time; a reason and their own suggestion are both required. */
  rejectRepairTime(request: {
    repairId: number;
    reason: string;
    suggestedStart: string;
    suggestedEnd: string;
  }): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/reject-time', request);
  }

  confirmRepair(repairId: number, note?: string | null): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/confirm', {
      repairId,
      note: note ?? null,
      imagePaths: []
    });
  }

  completeRepair(repairId: number, note: string | null, imagePaths: string[]): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/complete', { repairId, note, imagePaths });
  }

  rejectRepair(repairId: number, reason: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'repairs/reject', {
      repairId,
      note: reason,
      imagePaths: []
    });
  }

  /**
   * One piece of proof for a repair. A photo goes through the image route like
   * every other tenancy photo. Anything else - a PDF quote or invoice - goes to
   * the document route, because the image route runs every file through
   * ImageMagick and a PDF fails there.
   */
  uploadRepairProof(file: File, agreementCode: string): Observable<string> {
    if (file.type.startsWith('image/')) {
      return this.uploadFile(file, agreementCode, 'photo');
    }

    if (file.size > TenancyService.maxDocumentBytes) {
      return throwError(() => new Error('Each file can be up to 15 MB. Please choose a smaller one.'));
    }

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return this.readAsDataUrl(file).pipe(
      switchMap((dataUrl) =>
        this.http.post<any>(`${environment.mediaUrl}Images/UploadDocument`, {
          file: dataUrl,
          fileName: file.name,
          // A title of its own. Uploads that share a title replace each other,
          // and a second quote must not delete the first.
          title: `tenancy-${agreementCode}-repair-${stamp}`,
          description: `Tenancy ${agreementCode} repair`
        })
      ),
      map((response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
        const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
        const absolute = String(content?.url ?? content?.Url ?? '').trim();

        if (!relative && !absolute) {
          throw new Error(
            String(response?.responseBody?.description ?? 'That file could not be uploaded.')
          );
        }

        return relative ? `${environment.mediaUrl}Images/${relative}` : absolute;
      })
    );
  }

  /**
   * One document for a lease break or lease end - the break agreement, a
   * statement of what is owed, a legal notice. A scanned page that is a
   * picture goes through the image route; anything else through the document
   * route, which keeps the file exactly as uploaded.
   */
  uploadExitDocument(file: File, agreementCode: string): Observable<string> {
    if (file.type.startsWith('image/')) {
      return this.uploadFile(file, agreementCode, 'photo');
    }

    if (file.size > TenancyService.maxDocumentBytes) {
      return throwError(() => new Error('Each document can be up to 15 MB. Please choose a smaller one.'));
    }

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return this.readAsDataUrl(file).pipe(
      switchMap((dataUrl) =>
        this.http.post<any>(`${environment.mediaUrl}Images/UploadDocument`, {
          file: dataUrl,
          fileName: file.name,
          // A title of its own. Uploads that share a title replace each other,
          // and the second document must not delete the first.
          title: `tenancy-${agreementCode}-exit-${stamp}`,
          description: `Tenancy ${agreementCode} exit`
        })
      ),
      map((response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
        const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
        const absolute = String(content?.url ?? content?.Url ?? '').trim();

        if (!relative && !absolute) {
          throw new Error(
            String(response?.responseBody?.description ?? 'That document could not be uploaded.')
          );
        }

        return relative ? `${environment.mediaUrl}Images/${relative}` : absolute;
      })
    );
  }

  /**
   * A tradesperson's proof of the work on a job: a photo through the image
   * route, a PDF through the document route, like the tenant's proof.
   *
   * Titled by booking rather than by tenancy. The tradesperson never sees the
   * agreement code, and the tenancy's own folders are cleared at move-out;
   * this proof belongs to the job. The stamp keeps two uploads from sharing a
   * title, which would make the second delete the first.
   */
  uploadWorkProof(file: File, bookingId: number): Observable<string> {
    const isImage = file.type.startsWith('image/');

    if (!isImage && file.size > TenancyService.maxDocumentBytes) {
      return throwError(() => new Error('Each file can be up to 15 MB. Please choose a smaller one.'));
    }

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const title = `trade-job-${bookingId}-work-${stamp}`;
    const description = `Trade job ${bookingId}`;

    return this.readAsDataUrl(file).pipe(
      switchMap((dataUrl) =>
        isImage
          ? this.http.post<any>(`${environment.mediaUrl}Images/UploadImageCropped`, {
              id: 0, title, description, file: dataUrl, publicId: '', url: '', relativeUrl: '',
              imageType: 2, resourceId: 0, fileName: file.name
            })
          : this.http.post<any>(`${environment.mediaUrl}Images/UploadDocument`, {
              file: dataUrl, fileName: file.name, title, description
            })
      ),
      map((response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
        const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
        const absolute = String(content?.url ?? content?.Url ?? '').trim();

        if (!relative && !absolute) {
          throw new Error(String(response?.responseBody?.description ?? 'That file could not be uploaded.'));
        }

        return relative ? `${environment.mediaUrl}Images/${relative}` : absolute;
      })
    );
  }

  private readAsDataUrl(file: File): Observable<string> {
    return new Observable<string>((observer) => {
      const reader = new FileReader();

      reader.onerror = () => observer.error(new Error('That file could not be read.'));

      reader.onload = () => {
        observer.next(String(reader.result ?? ''));
        observer.complete();
      };

      reader.readAsDataURL(file);
    });
  }
}
