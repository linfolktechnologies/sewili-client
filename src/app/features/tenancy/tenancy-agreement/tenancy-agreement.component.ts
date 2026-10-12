import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Subject, debounceTime, takeUntil } from 'rxjs';
import {
  AGREEMENT_TRACK,
  HandymanOption,
  InspectorChoice,
  PROPERTY_SECTIONS,
  REPAIR_CAUSE,
  REPAIR_URGENCY,
  TenancyService
} from '../tenancy.service';
import { ChatMessage, MessageService } from '../../../shared/services/message.service';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';
import { TenancyExitComponent } from '../tenancy-exit/tenancy-exit.component';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import { DialogService } from '../../../shared/services/dialog.service';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import {
  formatSiteDateTime,
  formatSiteRange,
  siteDate,
  siteInstant,
  siteTime,
  siteToday
} from '../../../shared/common/site-time';
import { blobErrorMessage } from '../../../shared/common/file-download';
import { workOutcomeKey, bookingStatusName } from '../../trades/trade-schedule.service';
import { ProposalTrade, RepairProposalComponent } from '../repair-proposal/repair-proposal.component';

/**
 * One tenancy, and whatever its reader is next expected to do with it.
 *
 * Deliberately one page for both sides rather than a landlord page and a tenant
 * page. The agreement is a single conversation with a single state, and two
 * screens showing the same row is how they drift: a step added to one is
 * forgotten on the other, and the two disagree about what has happened.
 *
 * Which buttons appear is not decided here. The server sends Can* flags with
 * every read, and this page draws from them, so the rules about who may do what
 * are stated once - in the service that enforces them - rather than restated in
 * TypeScript where they can only ever be a second opinion.
 */
/** The tenant's repair request, before it is sent. */
type RepairDraft = {
  sectionType: number;
  sectionLabel: string;
  title: string;
  description: string;
  urgency: number;

  /** Emergency damage or a building defect; null until the tenant says. */
  cause: number | null;

  files: File[];
};

/** The manager's booking for one repair: when, and who is doing the work. */
type RepairBooking = {
  day: string;
  time: string;
  name: string;
  phone: string;
  trade: string;
  cost: number | null;

  /** Somebody not on Sewili Trades: typed in by hand, never looked up. */
  outside: boolean;
};

@Component({
  selector: 'app-tenancy-agreement',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    DatePickerComponent,
    FullCalendarModule,
    TenancyExitComponent,
    TranslatePipe,
    RepairProposalComponent
  ],
  templateUrl: './tenancy-agreement.component.html',

  // Inline, because the rest of this page is Tailwind in the template and a
  // stylesheet for one dropdown would be the only one in the feature. What
  // Tailwind cannot express here is the overlay itself: it has to escape its
  // field without pushing the form about, which needs position and z-index on
  // a named element.
  styles: [`
    .tn-who { position: relative; }

    .tn-who-list {
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      right: 0;
      z-index: 30;
      margin: 0;
      padding: 4px;
      list-style: none;
      max-height: 280px;
      overflow-y: auto;
      background: #fff;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 10px;
      box-shadow: 0 16px 36px -22px rgba(15, 23, 42, 0.5);
    }

    :host-context(.dark) .tn-who-list {
      background: #0f172a;
      border-color: rgba(148, 163, 184, 0.3);
    }

    .tn-who-option {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      cursor: pointer;
    }

    .tn-who-option:hover { background: rgba(37, 99, 235, 0.08); }

    .tn-who-avatar {
      flex: 0 0 auto;
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: rgba(37, 99, 235, 0.12);
      color: #2563eb;
      font-size: 11.5px;
      font-weight: 700;
    }

    .tn-who-text { flex: 1; min-width: 0; }

    .tn-who-text strong {
      display: block;
      font-size: 13.5px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tn-who-text em {
      display: block;
      font-style: normal;
      font-size: 12px;
      color: #64748b;
    }

    .tn-who-tick { color: #0284c7; font-size: 14px; }
    .tn-who-has-phone { color: #16a34a; font-size: 15px; flex: 0 0 auto; }

    .tn-who-busy,
    .tn-who-none {
      padding: 10px;
      font-size: 12.5px;
      color: #64748b;
    }
  `]
})
export class TenancyAgreementComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly tenancy = inject(TenancyService);
  private readonly toastr = inject(ToastrService);
  private readonly messages = inject(MessageService);
  private readonly dialogs = inject(DialogService);
  private readonly i18n = inject(I18nService);

  readonly sections = PROPERTY_SECTIONS;
  readonly tracks = AGREEMENT_TRACK;

  agreement: any = null;
  isLoading = false;
  loadError = '';

  /** The one request in flight, so every button can disable together. */
  busy = '';

  // ---------- step one: the track ----------
  track = AGREEMENT_TRACK.withSewili;

  // ---------- step two: the draft and the terms ----------
  draftFile: File | null = null;
  draftFileName = '';
  monthlyRent: number | null = null;
  bondAmount: number | null = null;
  leaseStartDate = '';
  leaseEndDate = '';
  leaseMonths: number | null = null;

  // ---------- step three: the walkthrough ----------
  sectionType = 1;
  sectionLabel = '';
  sectionNote = '';
  sectionFiles: File[] = [];

  // ---------- step four ----------
  sendNote = '';

  // ---------- the tenant's answer ----------
  responseNote = '';

  /**
   * Whether the tenant has opened the agreement document.
   *
   * Accepting is agreeing to what it says, so the button waits until it has
   * been opened. Remembered in this browser against the document itself, so
   * coming back to the page does not ask again - but a revised document the
   * landlord sends after a decline has to be opened afresh.
   */
  agreementOpened = false;

  /**
   * True while Accept has to wait. Never when there is no document to open:
   * that would leave the tenant with no way to accept at all.
   */
  get mustOpenAgreementFirst(): boolean {
    return !!this.agreement?.draftDocumentPath && !this.agreementOpened;
  }

  markAgreementOpened(): void {
    this.agreementOpened = true;

    try {
      localStorage.setItem(this.openedKey(), String(this.agreement?.draftDocumentPath ?? ''));
    } catch {
      // Private browsing or blocked storage: it holds for this visit, which is enough.
    }
  }

  private readOpened(): boolean {
    try {
      const path = String(this.agreement?.draftDocumentPath ?? '');
      return !!path && localStorage.getItem(this.openedKey()) === path;
    } catch {
      return false;
    }
  }

  private openedKey(): string {
    return `sewili.agreement-opened.${this.agreement?.agreementCode ?? ''}`;
  }

  // ---------- the dates ----------
  datesMoveIn = '';
  datesHandover = '';

  // ---------- the move-in condition report ----------

  /**
   * Open "something is wrong" forms, by section id. One per section, so
   * writing a note on one area never disturbs another.
   */
  openNotes: Record<number, { note: string; files: File[] }> = {};

  /**
   * Which sections are being saved, and with which answer. Per section, not
   * the page-wide busy flag: a save takes over a second against the database,
   * and disabling every section for that second made one click look like it
   * had answered them all.
   */
  sectionSaving: Record<number, 'accept' | 'reject' | undefined> = {};

  /** The covering note sent with the whole report, by either side. */
  reportNote = '';

  // ---------- routine inspections ----------

  /** The day picked for an inspection, as yyyy-MM-dd in the reader's own zone. */
  inspectionDate = '';
  inspectionFrom = '10:00';
  inspectionTo = '11:00';
  inspectionNote = '';

  // ---------- who carries out the inspection ----------
  //
  // The manager, unless they say otherwise: an expert from Sewili Trades,
  // picked from the same list repairs use, or - ticked - somebody from
  // outside the platform, a surveyor or a pest inspector, by name.
  inspectorMode: 'me' | 'expert' = 'me';
  inspectorOutside = false;
  inspectorQuery = '';
  inspectorPicked: HandymanOption | null = null;
  inspectorMatches: HandymanOption[] = [];
  inspectorListOpen = false;
  inspectorLooking = false;
  outsideName = '';
  outsideTrade = '';
  outsidePhone = '';
  private inspectorTimer: any = null;

  /** The inspection being given a new time, or null when the form schedules a new one. */
  reschedulingId: number | null = null;

  /** The inspection whose "can't make it" note is open, for the tenant. */
  declineId: number | null = null;
  declineNote = '';

  /** Half-hour steps across a working day. */
  readonly inspectionTimes: string[] = Array.from({ length: 25 }, (_, i) => {
    const minutes = 7 * 60 + i * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });

  // ---------- repairs ----------

  readonly urgencies = REPAIR_URGENCY;
  readonly causes = REPAIR_CAUSE;

  repairs: any[] = [];
  repairsLoaded = false;

  /** The tenant's "request a repair" form. */
  repairFormOpen = false;
  repairDraft: RepairDraft = this.emptyRepairDraft();

  /** Open forms, by repair id, so working on one repair never disturbs another. */
  bookings: Record<number, RepairBooking> = {};
  completions: Record<number, { note: string; files: File[] }> = {};
  rejections: Record<number, { reason: string }> = {};

  /** Which repairs are being saved, and doing what. */
  repairSaving: Record<number, string | undefined> = {};

  /**
   * The "when should they come" dialog for a Sewili Trades member, while open.
   * One at a time: it is a dialog, and it covers the page.
   */
  proposal: {
    repair: any;
    trade: ProposalTrade;
    suggestedStart: string | null;
    suggestedEnd: string | null;
  } | null = null;

  /** The tenant's "can't make this time" forms, by repair id. Times are Sri Lanka time. */
  timeRejections: Record<number, { reason: string; date: string; start: string }> = {};

  /** Today in Sri Lanka - the earliest day a repair can be booked for, wherever the reader is. */
  readonly repairToday = siteToday();

  /** Half-hour steps across the whole day, for the tenant's own suggested time. */
  readonly dayTimes: string[] = Array.from({ length: 48 }, (_, i) =>
    `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
  );

  /** The conversation with the other side, opened from one repair. */
  talkRepairId: number | null = null;
  talk: ChatMessage[] = [];
  talkText = '';
  talkLoading = false;
  talkSending = false;

  /** The landlord's month view. Clicking a day picks it for the form. */
  calendarOptions: CalendarOptions = {
    plugins: [dayGridPlugin, interactionPlugin],
    initialView: 'dayGridMonth',
    height: 'auto',
    fixedWeekCount: false,
    headerToolbar: { left: 'prev,next today', center: 'title', right: '' },
    dateClick: (arg) => this.pickInspectionDate(arg.dateStr),
    eventClick: (arg) => this.focusInspection(Number(arg.event.id)),
    events: []
  };

  /** Today, as yyyy-MM-dd. */
  readonly today = new Date().toISOString().slice(0, 10);

  /**
   * Closed when the page goes, so the debounced lookup stops with it.
   *
   * A stream that outlives its component keeps answering into a form nobody is
   * looking at, and on a page somebody opens and closes repeatedly that is a
   * leak per visit.
   */
  private readonly destroyed$ = new Subject<void>();

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  ngOnInit(): void {
    this.watchHandymanTyping();

    this.route.paramMap.subscribe((params) => {
      const code = String(params.get('code') || '').trim();

      if (!code) {
        this.loadError = 'No agreement was specified.';
        return;
      }

      this.load(code);
    });
  }

  load(code: string): void {
    this.isLoading = true;
    this.loadError = '';

    this.tenancy.getAgreement(code).subscribe({
      next: (response) => {
        this.isLoading = false;
        this.agreement = response?.responseBody?.content ?? null;

        if (!this.agreement) {
          this.loadError = this.describe(response) || 'That agreement could not be found.';
          return;
        }

        this.agreementOpened = this.readOpened();
        this.seedFromAgreement();
        this.refreshInspections();
        this.loadRepairs();
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = this.describe(error?.error) || 'That agreement could not be loaded.';
      }
    });
  }

  // =====================================================================
  // Where the wizard is up to
  // =====================================================================

  /**
   * Which numbered step the landlord is on.
   *
   * Read from the agreement rather than held as a variable, so refreshing the
   * page or coming back to it tomorrow lands in the same place. A wizard whose
   * position lives only in the component is a wizard that starts again every
   * time somebody closes the tab.
   */
  get currentStep(): number {
    if (!this.agreement) {
      return 1;
    }

    if (this.statusIs('Draft')) {
      if (!this.agreement.draftDocumentPath && this.trackIsWithSewili) {
        return 2;
      }

      return this.sectionCount === 0 ? 3 : 4;
    }

    // Sent, and out of the landlord's hands.
    return 5;
  }

  get trackIsWithSewili(): boolean {
    return Number(this.agreement?.track ?? 0) === AGREEMENT_TRACK.withSewili;
  }

  get sectionCount(): number {
    return this.agreement?.moveInReport?.items?.length ?? 0;
  }

  get conditionItems(): any[] {
    return this.agreement?.moveInReport?.items ?? [];
  }

  statusIs(name: string): boolean {
    return String(this.agreement?.statusName || '').toLowerCase() === name.toLowerCase();
  }

  /** The status, in words somebody waiting for a lease can act on. */
  get statusLabel(): string {
    const status = String(this.agreement?.statusName || '').toLowerCase();
    const isTenant = !!this.agreement?.viewerIsTenant;

    if (status === 'draft') {
      return isTenant
        ? 'The landlord is preparing your agreement'
        : 'Draft - the tenant cannot see this yet';
    }

    if (status === 'offeredtotenant') {
      return isTenant
        ? 'Please read the agreement and answer'
        : 'Sent to the tenant, waiting for their answer';
    }

    if (status === 'tenantaccepted') return 'The tenant accepted the agreement';
    if (status === 'tenantrejected') return 'The tenant declined the agreement';
    if (status === 'awaitingconditionreport') return 'Waiting on the move-in condition report';
    if (status === 'active') return 'The tenancy is running';
    if (status === 'ended') return 'The tenancy has ended';
    if (status === 'cancelled') return 'The agreement was cancelled';

    return this.agreement?.statusName ?? '';
  }

  sectionName(value: number): string {
    return this.sections.find((s) => s.value === Number(value))?.label ?? 'Other';
  }

  // =====================================================================
  // Step one: here, or privately
  // =====================================================================

  saveTrack(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    this.busy = 'track';

    this.tenancy.setTrack(this.agreement.agreementCode, this.track).subscribe({
      next: (response) => this.after(response, 'Saved.', 'track'),
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // Step two: the draft, and the terms that go with it
  // =====================================================================

  onDraftPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.draftFile = file;
    this.draftFileName = file?.name ?? '';
  }

  saveDraft(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!this.draftFile && !this.agreement.draftDocumentPath) {
      this.toastr.error('Please choose the agreement document first.');
      return;
    }

    this.busy = 'draft';

    // Nothing new chosen means the terms are being edited, not the document.
    if (!this.draftFile) {
      this.sendDraft(this.agreement.draftDocumentPath);
      return;
    }

    this.tenancy.uploadFile(this.draftFile, this.agreement.agreementCode, 'draft').subscribe({
      next: (path) => this.sendDraft(path),
      error: (error) => this.failed(error)
    });
  }

  private sendDraft(documentPath: string): void {
    this.tenancy.uploadDraft({
      agreementCode: this.agreement.agreementCode,
      documentPath,
      monthlyRent: this.monthlyRent,
      bondAmount: this.bondAmount,
      leaseStartDate: this.leaseStartDate || null,
      leaseEndDate: this.leaseEndDate || null,
      leaseMonths: this.leaseMonths
    }).subscribe({
      next: (response) => {
        this.draftFile = null;
        this.draftFileName = '';
        this.after(response, 'Draft saved.', 'terms');
      },
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // Step three: the move-in walkthrough
  // =====================================================================

  onSectionPhotosPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.sectionFiles = Array.from(input.files ?? []);
  }

  addSection(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    this.busy = 'section';

    // The photographs first, because the section records their paths. Uploading
    // them one after another rather than all at once: the media service files
    // by folder, and two writes racing into the same folder is how one of them
    // disappears.
    this.uploadNext([...this.sectionFiles], [], (paths) => {
      this.tenancy.addConditionSection({
        agreementCode: this.agreement.agreementCode,
        sectionType: Number(this.sectionType),
        sectionLabel: this.sectionLabel.trim() || null,
        landlordNote: this.sectionNote.trim() || null,
        imagePaths: paths
      }).subscribe({
        next: (response) => {
          this.sectionLabel = '';
          this.sectionNote = '';
          this.sectionFiles = [];
          this.after(response, 'Section added.');
        },
        error: (error) => this.failed(error)
      });
    });
  }

  private uploadNext(queue: File[], done: string[], then: (paths: string[]) => void): void {
    const next = queue.shift();

    if (!next) {
      then(done);
      return;
    }

    this.tenancy.uploadFile(next, this.agreement.agreementCode, 'photo').subscribe({
      next: (path) => this.uploadNext(queue, [...done, path], then),
      error: (error) => this.failed(error)
    });
  }

  removeSection(itemId: number): void {
    if (this.busy) {
      return;
    }

    this.busy = 'remove';

    this.tenancy.removeConditionSection(itemId).subscribe({
      next: (response) => this.after(response, 'Section removed.'),
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // Step four: send it
  // =====================================================================

  sendToTenant(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (this.termsUnsaved) {
      this.toastr.error('Save the draft first. Your changes to the terms have not been saved yet.');
      return;
    }

    this.busy = 'send';

    this.tenancy.sendToTenant(this.agreement.agreementCode, this.sendNote.trim() || null).subscribe({
      next: (response) => {
        this.sendNote = '';
        this.after(response, 'Sent to the tenant.');
      },
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // The tenant's answer
  // =====================================================================

  answerAgreement(accept: boolean): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!accept && !this.responseNote.trim()) {
      this.toastr.error('Please say what is wrong, so the landlord can fix it.');
      return;
    }

    if (accept && this.mustOpenAgreementFirst) {
      this.toastr.error('Open the agreement and read it before accepting.');
      return;
    }

    this.busy = accept ? 'accept' : 'decline';

    this.tenancy.respondToAgreement(
      this.agreement.agreementCode,
      accept,
      this.responseNote.trim() || null
    ).subscribe({
      next: (response) => {
        this.responseNote = '';
        this.after(response, accept ? 'Agreement accepted.' : 'Answer sent to the landlord.');
      },
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // The dates that start the tenancy
  // =====================================================================

  saveDates(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!this.datesMoveIn) {
      this.toastr.error('A move-in date is needed.');
      return;
    }

    this.busy = 'dates';

    this.tenancy.setDates(
      this.agreement.agreementCode,
      this.datesMoveIn,
      this.datesHandover || null
    ).subscribe({
      next: (response) => this.after(response, 'Dates saved.', 'dates'),
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // The move-in condition report
  // =====================================================================

  /** Where the report is, by name, so the enum's numbers never matter. */
  get reportStatusName(): string {
    return String(this.agreement?.moveInReport?.statusName || '').toLowerCase();
  }

  /** 'pending', 'accepted' or 'rejected' for one section. */
  responseOf(item: any): 'pending' | 'accepted' | 'rejected' {
    const name = String(item?.tenantResponseName || '').toLowerCase();

    if (name === 'accepted') return 'accepted';
    if (name === 'rejected') return 'rejected';
    return 'pending';
  }

  responseLabel(item: any): string {
    const response = this.responseOf(item);

    if (response === 'accepted') return 'Matches';
    if (response === 'rejected') return 'Disputed';
    return 'Not answered yet';
  }

  get answeredCount(): number {
    return this.conditionItems.filter((i) => this.responseOf(i) !== 'pending').length;
  }

  get allAnswered(): boolean {
    return this.sectionCount > 0 && this.answeredCount === this.sectionCount;
  }

  /** Photos by who took them - which decides whose evidence they are. */
  landlordPhotos(item: any): any[] {
    return (item?.photos || []).filter((p: any) => Number(p?.source) === 0);
  }

  tenantPhotos(item: any): any[] {
    return (item?.photos || []).filter((p: any) => Number(p?.source) === 1);
  }

  /** True while any section is still being saved; the report waits for it. */
  get anySectionSaving(): boolean {
    return Object.values(this.sectionSaving).some((v) => !!v);
  }

  /** "Looks right" needs no note and no photo, so it saves at once. */
  acceptSection(item: any): void {
    const id = Number(item.id);

    if (!this.agreement || this.sectionSaving[id] || this.responseOf(item) !== 'pending') {
      return;
    }

    this.sectionSaving[id] = 'accept';

    this.tenancy.respondToConditionSection({
      itemId: id,
      accept: true,
      note: null,
      imagePaths: []
    }).subscribe({
      next: (response) => this.applySectionAnswer(response, id, 'Marked as matching.'),
      error: (error) => this.sectionFailed(id, error)
    });
  }

  /** Opens this section's note form - empty, or with the note already on record. */
  openAnswer(item: any): void {
    const id = Number(item.id);

    this.openNotes[id] = {
      note: this.responseOf(item) === 'rejected' ? (item.tenantNote || '') : '',
      files: []
    };
  }

  cancelAnswer(item: any): void {
    delete this.openNotes[Number(item.id)];
  }

  onAnswerPhotosPicked(event: Event, item: any): void {
    const draft = this.openNotes[Number(item.id)];
    const input = event.target as HTMLInputElement;

    if (draft) {
      // The server keeps ten per answer; the rest would be dropped silently.
      draft.files = Array.from(input.files ?? []).slice(0, 10);
    }
  }

  /**
   * Records what is wrong with one section. The note is required - the server
   * refuses a bare "no" too - because months later, at the bond, "no" settles
   * nothing.
   */
  saveDisagreement(item: any): void {
    const id = Number(item.id);
    const draft = this.openNotes[id];

    if (!this.agreement || !draft || this.sectionSaving[id]) {
      return;
    }

    if (!draft.note.trim()) {
      this.toastr.error('Say what is wrong with this area, so it is on the record.');
      return;
    }

    this.sectionSaving[id] = 'reject';

    const queue = [...draft.files];
    const paths: string[] = [];

    // Photographs first, one after another, then the answer that records them.
    const next = (): void => {
      const file = queue.shift();

      if (!file) {
        this.tenancy.respondToConditionSection({
          itemId: id,
          accept: false,
          note: draft.note.trim(),
          imagePaths: paths
        }).subscribe({
          next: (response) => this.applySectionAnswer(response, id, 'Your note is on the record.'),
          error: (error) => this.sectionFailed(id, error)
        });
        return;
      }

      this.tenancy.uploadFile(file, this.agreement.agreementCode, 'photo').subscribe({
        next: (path) => {
          paths.push(path);
          next();
        },
        error: (error) => this.sectionFailed(id, error)
      });
    };

    next();
  }

  /**
   * Takes the answered section from the reply and puts it in place - that
   * section only. Replacing the whole agreement would also overwrite any other
   * section answered in the meantime with the state it had when this request
   * started.
   */
  private applySectionAnswer(response: any, id: number, message: string): void {
    delete this.sectionSaving[id];

    if (response?.responseBody?.isSuccessful === false) {
      this.toastr.error(this.describe(response) || 'That did not save.');
      return;
    }

    const fresh = (response?.responseBody?.content?.moveInReport?.items ?? [])
      .find((i: any) => Number(i.id) === id);
    const items = this.agreement?.moveInReport?.items;

    if (fresh && Array.isArray(items)) {
      const at = items.findIndex((i: any) => Number(i.id) === id);

      if (at >= 0) {
        items[at] = fresh;
      }
    }

    delete this.openNotes[id];
    this.toastr.success(message);
  }

  private sectionFailed(id: number, error: any): void {
    delete this.sectionSaving[id];
    this.toastr.error(
      this.describe(error?.error) || String(error?.message || 'That did not save.')
    );
  }

  submitReport(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!this.allAnswered) {
      this.toastr.error('Answer every area first.');
      return;
    }

    this.busy = 'submit';

    this.tenancy.submitConditionReport(this.agreement.agreementCode, this.reportNote.trim() || null).subscribe({
      next: (response) => {
        this.reportNote = '';
        this.after(response, 'Report sent to the landlord.');
      },
      error: (error) => this.failed(error)
    });
  }

  finaliseReport(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    this.busy = 'finalise';

    this.tenancy.finaliseConditionReport(this.agreement.agreementCode, this.reportNote.trim() || null).subscribe({
      next: (response) => {
        this.reportNote = '';
        this.after(response, 'Report finalised. The tenancy is now active.');
      },
      error: (error) => this.failed(error)
    });
  }

  // =====================================================================
  // Routine inspections
  // =====================================================================

  /** Shown once there is a running tenancy, or inspections to show. */
  get showInspections(): boolean {
    return !!this.agreement
      && (this.agreement.canScheduleInspections
        || this.statusIs('Active')
        || this.inspections.length > 0);
  }

  /** Soonest first. */
  get inspections(): any[] {
    return [...(this.agreement?.routineInspections ?? [])]
      .sort((a, b) => String(a.scheduledStart).localeCompare(String(b.scheduledStart)));
  }

  /**
   * Six months after the last inspection, or after the tenancy began when
   * there has not been one. Never in the past: an overdue inspection is
   * suggested for the next week instead.
   */
  get suggestedInspectionDate(): string {
    const last = this.inspections
      .filter((i) => !['cancelled', 'missed'].includes(String(i.statusName).toLowerCase()))
      .map((i) => new Date(i.scheduledStart))
      .sort((a, b) => b.getTime() - a.getTime())[0];

    const base = last
      ?? new Date(this.agreement?.activatedOn || this.agreement?.moveInDate || Date.now());

    const suggested = new Date(base);
    suggested.setMonth(suggested.getMonth() + 6);

    const soonest = new Date();
    soonest.setDate(soonest.getDate() + 7);

    return this.localDay(suggested < soonest ? soonest : suggested);
  }

  /** What the suggestion counts from, in words. */
  get suggestionBasis(): string {
    return this.inspections.some((i) => !['cancelled', 'missed'].includes(String(i.statusName).toLowerCase()))
      ? 'six months after the last inspection'
      : 'six months after the tenancy began';
  }

  pickInspectionDate(day: string): void {
    if (!this.agreement?.canScheduleInspections || this.busy) {
      return;
    }

    if (day < this.localDay(new Date())) {
      this.toastr.error('Pick a day from today onwards.');
      return;
    }

    this.inspectionDate = day;
    this.refreshCalendar();
  }

  focusInspection(id: number): void {
    document.getElementById(`inspection-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  startReschedule(inspection: any): void {
    const start = new Date(inspection.scheduledStart);
    const end = new Date(inspection.scheduledEnd);

    this.reschedulingId = Number(inspection.id);
    this.inspectionDate = this.localDay(start);
    this.inspectionFrom = this.localTime(start);
    this.inspectionTo = this.localTime(end);
    this.inspectionNote = '';
    this.refreshCalendar();

    document.getElementById('inspection-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  cancelReschedule(): void {
    this.reschedulingId = null;
    this.inspectionNote = '';
    this.inspectionDate = this.suggestedInspectionDate;
    this.refreshCalendar();
  }

  onInspectorInput(): void {
    // Typed over, so no longer the person picked.
    this.inspectorPicked = null;
    this.inspectorListOpen = true;
    clearTimeout(this.inspectorTimer);
    this.inspectorTimer = setTimeout(() => this.lookUpInspectors(), 250);
  }

  onInspectorFocus(): void {
    this.inspectorListOpen = true;

    if (this.inspectorMatches.length === 0) {
      this.lookUpInspectors();
    }
  }

  private lookUpInspectors(): void {
    this.inspectorLooking = true;

    this.tenancy.findHandymen(this.inspectorQuery).subscribe((matches) => {
      this.inspectorLooking = false;
      this.inspectorMatches = matches;
    });
  }

  pickInspector(option: HandymanOption): void {
    this.inspectorPicked = option;
    this.inspectorQuery = option.name;
    this.inspectorListOpen = false;
  }

  closeInspectorList(): void {
    // After the click on a suggestion has landed, not before.
    setTimeout(() => (this.inspectorListOpen = false), 150);
  }

  /** What goes with the request, or an error message when the choice is incomplete. */
  private inspectorChoice(): { choice: InspectorChoice | null; problem: string | null } {
    if (this.inspectorMode === 'me') {
      return { choice: null, problem: null };
    }

    if (this.inspectorOutside) {
      const name = this.outsideName.trim();

      return name.length < 2
        ? { choice: null, problem: 'Give the name of the expert from outside Sewili Trades.' }
        : {
            choice: {
              isExternal: true,
              name,
              trade: this.outsideTrade.trim() || null,
              phone: this.outsidePhone.trim() || null
            },
            problem: null
          };
    }

    return this.inspectorPicked
      ? { choice: { isExternal: false, conductedByUserId: this.inspectorPicked.userId }, problem: null }
      : { choice: null, problem: 'Pick somebody from Sewili Trades, or tick "From outside Sewili Trades".' };
  }

  private resetInspector(): void {
    this.inspectorMode = 'me';
    this.inspectorOutside = false;
    this.inspectorQuery = '';
    this.inspectorPicked = null;
    this.inspectorMatches = [];
    this.outsideName = '';
    this.outsideTrade = '';
    this.outsidePhone = '';
  }

  /** Who carries out an inspection, as the row says it. */
  inspectorLine(inspection: any): string {
    const name = String(inspection?.inspectorName ?? '').trim();

    if (!name) {
      return '';
    }

    const trade = String(inspection?.inspectorTrade ?? '').trim();
    return trade ? `${name} (${trade})` : name;
  }

  /** Sends a first proposal, or a new time for the one being rescheduled. */
  scheduleOrReschedule(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!this.inspectionDate) {
      this.toastr.error('Pick a day for the inspection.');
      return;
    }

    if (this.inspectionTo <= this.inspectionFrom) {
      this.toastr.error('The end time must be after the start.');
      return;
    }

    // A day and a time in the reader's own zone, as the instant they mean.
    const start = new Date(`${this.inspectionDate}T${this.inspectionFrom}:00`);
    const end = new Date(`${this.inspectionDate}T${this.inspectionTo}:00`);

    if (start.getTime() <= Date.now()) {
      this.toastr.error('Choose a time in the future.');
      return;
    }

    const rescheduling = this.reschedulingId;

    // Who carries it out is chosen with the first proposal; a new time keeps them.
    const { choice, problem } = rescheduling ? { choice: null, problem: null } : this.inspectorChoice();

    if (problem) {
      this.toastr.error(problem);
      return;
    }

    this.busy = 'inspection';

    const request = rescheduling
      ? this.tenancy.rescheduleInspection(rescheduling, start.toISOString(), end.toISOString(), this.inspectionNote.trim())
      : this.tenancy.scheduleInspection(this.agreement.agreementCode, start.toISOString(), end.toISOString(), this.inspectionNote.trim(), choice);

    request.subscribe({
      next: (response) => {
        if (response?.responseBody?.isSuccessful === false) {
          this.busy = '';
          this.toastr.error(this.describe(response) || 'That did not send.');
          return;
        }

        this.reschedulingId = null;
        this.inspectionNote = '';
        this.inspectionDate = '';
        this.resetInspector();
        this.reloadAgreement(rescheduling
          ? 'The new time has been sent to the tenant.'
          : 'The inspection request has been sent to the tenant.');
      },
      error: (error) => this.failed(error)
    });
  }

  acceptInspection(inspection: any): void {
    if (this.busy) {
      return;
    }

    this.busy = 'inspection';

    this.tenancy.respondToInspection(Number(inspection.id), true).subscribe({
      next: (response) => this.afterInspectionAnswer(response, 'You accepted the inspection time.'),
      error: (error) => this.failed(error)
    });
  }

  openDecline(inspection: any): void {
    this.declineId = Number(inspection.id);
    this.declineNote = '';
  }

  cancelDecline(): void {
    this.declineId = null;
    this.declineNote = '';
  }

  /** Declining needs a note - the server refuses one without it too. */
  sendDecline(inspection: any): void {
    if (this.busy) {
      return;
    }

    if (!this.declineNote.trim()) {
      this.toastr.error('Say why this time does not suit, and when would.');
      return;
    }

    this.busy = 'inspection';

    this.tenancy.respondToInspection(Number(inspection.id), false, this.declineNote.trim()).subscribe({
      next: (response) => this.afterInspectionAnswer(response, 'Sent back to the landlord with your note.'),
      error: (error) => this.failed(error)
    });
  }

  private afterInspectionAnswer(response: any, message: string): void {
    if (response?.responseBody?.isSuccessful === false) {
      this.busy = '';
      this.toastr.error(this.describe(response) || 'That did not send.');
      return;
    }

    this.declineId = null;
    this.declineNote = '';
    this.reloadAgreement(message);
  }

  /**
   * Reads the agreement again without the page-wide loading state. Inspection
   * actions answer with the one inspection, but the page shows them all, and
   * reading the lot back keeps every card and the calendar honest.
   */
  private reloadAgreement(message: string): void {
    this.tenancy.getAgreement(this.agreement.agreementCode).subscribe({
      next: (response) => {
        this.busy = '';
        const content = response?.responseBody?.content;

        if (content) {
          this.agreement = content;
          this.refreshInspections();
        }

        this.toastr.success(message);
      },
      error: (error) => this.failed(error)
    });
  }

  /** Keeps the form's suggestion and the calendar in step with the agreement. */
  private refreshInspections(): void {
    if (this.agreement?.canScheduleInspections && !this.inspectionDate && !this.reschedulingId) {
      this.inspectionDate = this.suggestedInspectionDate;
    }

    this.refreshCalendar();
  }

  private refreshCalendar(): void {
    const colours: Record<string, string> = {
      scheduled: '#f59e0b',
      confirmed: '#16a34a',
      reschedulerequested: '#dc2626',
      completed: '#64748b',
      cancelled: '#94a3b8',
      missed: '#94a3b8'
    };

    const events: EventInput[] = this.inspections.map((i) => ({
      id: String(i.id),
      title: this.inspectionStatusLabel(i),
      start: i.scheduledStart,
      end: i.scheduledEnd,
      color: colours[String(i.statusName).toLowerCase()] ?? '#103e7b'
    }));

    // The day picked in the form, so the calendar shows what will be sent.
    if (this.inspectionDate) {
      events.push({
        start: this.inspectionDate,
        allDay: true,
        display: 'background',
        backgroundColor: '#bfdbfe'
      });
    }

    this.calendarOptions = { ...this.calendarOptions, events };
  }

  inspectionWhen(inspection: any): string {
    const start = new Date(inspection.scheduledStart);
    const end = new Date(inspection.scheduledEnd);

    const day = start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

    return `${day}, ${this.localTime(start)} to ${this.localTime(end)}`;
  }

  /** The status in words for whoever is reading. */
  inspectionStatusLabel(inspection: any): string {
    const status = String(inspection?.statusName || '').toLowerCase();
    const isTenant = !!this.agreement?.viewerIsTenant;

    if (status === 'scheduled') return isTenant ? 'Waiting for your answer' : 'Waiting for the tenant';
    if (status === 'confirmed') return 'Confirmed';
    if (status === 'reschedulerequested') return isTenant ? 'Waiting for a new time' : 'Tenant asked for another time';
    if (status === 'completed') return 'Completed';
    if (status === 'cancelled') return 'Cancelled';
    if (status === 'missed') return 'Missed';

    return inspection?.statusName ?? '';
  }

  inspectionStatusClass(inspection: any): string {
    const status = String(inspection?.statusName || '').toLowerCase();

    if (status === 'confirmed') return 'bg-green-50 text-green-700';
    if (status === 'reschedulerequested') return 'bg-red-50 text-red-700';
    if (status === 'scheduled') return 'bg-amber-50 text-amber-700';

    return 'bg-slate-100 dark:bg-slate-800 text-slate-500';
  }

  /** yyyy-MM-dd in the reader's own zone. */
  private localDay(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  /** HH:mm in the reader's own zone. */
  private localTime(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  // =====================================================================
  // Repairs
  //
  // The tenant reports a problem with proof. The manager books a date and
  // who is doing the work; the tenant confirms it, or messages the manager
  // first and the manager books another. Once the work is done the manager
  // marks it completed. What each reader may do comes from the server's flags.
  // =====================================================================

  /** Somebody has the keys: the condition report stage, or running. */
  get tenancyUnderWay(): boolean {
    return this.statusIs('Active') || this.statusIs('AwaitingConditionReport');
  }

  /** Shown once somebody lives there, or when there are repairs to show. */
  get showRepairs(): boolean {
    return !!this.agreement && (this.tenancyUnderWay || this.repairs.length > 0);
  }

  /**
   * Only once the tenancy is active: the agreement signed and the move-in
   * condition report finalised by the landlord. While the report is still
   * open, something found belongs in the report, where it is recorded against
   * the move-in. The API refuses it too.
   */
  get canRaiseRepair(): boolean {
    return !!this.agreement?.viewerIsTenant && this.statusIs('Active');
  }

  /** The section shows, but repairs wait for the condition report to be finalised. */
  get repairsAwaitConditionReport(): boolean {
    return !!this.agreement?.viewerIsTenant && this.statusIs('AwaitingConditionReport');
  }

  private loadRepairs(): void {
    const code = this.agreement?.agreementCode;

    if (!code) {
      return;
    }

    this.tenancy.getRepairs(code).subscribe({
      next: (response) => {
        const content = response?.responseBody?.content;
        this.repairs = Array.isArray(content) ? content : [];
        this.repairsLoaded = true;
      },
      // The rest of the page is still useful without the list.
      error: () => (this.repairsLoaded = true)
    });
  }

  openRepairForm(): void {
    this.repairDraft = this.emptyRepairDraft();
    this.repairFormOpen = true;
  }

  cancelRepairForm(): void {
    this.repairFormOpen = false;
  }

  onRepairFilesPicked(event: Event): void {
    const input = event.target as HTMLInputElement;

    // The server keeps ten per repair; the rest would be dropped silently.
    this.repairDraft.files = Array.from(input.files ?? []).slice(0, 10);
  }

  submitRepair(): void {
    if (!this.agreement || this.busy) {
      return;
    }

    const draft = this.repairDraft;

    if (!draft.title.trim()) {
      this.toastr.error('Say what needs fixing.');
      return;
    }

    // Asked every time rather than defaulted: a default would be the answer
    // for everybody who did not read the question.
    if (draft.cause === null) {
      this.toastr.error(this.i18n.t('repairCause.required'));
      return;
    }

    this.busy = 'repair';

    const code = this.agreement.agreementCode;
    const queue = [...draft.files];
    const paths: string[] = [];

    // The proof first, one file after another, then the request that carries it.
    const next = (): void => {
      const file = queue.shift();

      if (!file) {
        this.tenancy.raiseRepair({
          agreementCode: code,
          sectionType: Number(draft.sectionType),
          sectionLabel: draft.sectionLabel.trim() || null,
          title: draft.title.trim(),
          description: draft.description.trim() || null,
          urgency: Number(draft.urgency),
          cause: Number(draft.cause),
          imagePaths: paths
        }).subscribe({
          next: (response) => {
            this.busy = '';

            if (response?.responseBody?.isSuccessful === false) {
              this.toastr.error(this.describe(response) || 'That did not send.');
              return;
            }

            const created = response?.responseBody?.content;

            if (created) {
              this.repairs = [created, ...this.repairs];
            }

            this.repairFormOpen = false;
            this.toastr.success(`Sent to ${this.agreement?.managedByName || 'your manager'}.`);
          },
          error: (error) => this.failed(error)
        });
        return;
      }

      this.tenancy.uploadRepairProof(file, code).subscribe({
        next: (path) => {
          paths.push(path);
          next();
        },
        error: (error) => this.failed(error)
      });
    };

    next();
  }

  // ---------- who is doing the work ----------

  /**
   * The suggestions under "who is doing the work", per repair.
   *
   * Keyed by repair id because several booking forms can be open at once, and
   * one shared list would put one repair's suggestions under another's field.
   */
  handymanMatches: Record<number, HandymanOption[]> = {};

  /** Which field is showing its list. Only ever one. */
  handymanOpenFor: number | null = null;

  handymanLooking: Record<number, boolean> = {};

  /**
   * Typing into the name field asks the server who matches.
   *
   * Debounced per repair, because a keystroke is not a search: at a third of a
   * second per round trip, firing on each one means the answers arrive out of
   * order and the list flickers between them.
   */
  private readonly handymanTyped = new Subject<number>();

  /**
   * Somebody chosen from the list, per repair.
   *
   * Kept so the booking can be sent as an account rather than a name. Cleared
   * the moment the manager edits the name by hand: at that point they are
   * booking somebody else, and sending the old id would silently book the
   * person they just typed over.
   */
  private handymanPicked: Record<number, HandymanOption | null> = {};

  private watchHandymanTyping(): void {
    this.handymanTyped
      .pipe(debounceTime(250), takeUntil(this.destroyed$))
      .subscribe((repairId) => this.lookUpHandymen(repairId));
  }

  onHandymanInput(repair: any): void {
    const id = Number(repair.id);

    if (this.bookings[id]?.outside) {
      return;
    }

    // Typed over, so no longer the person they picked.
    this.handymanPicked[id] = null;
    this.handymanOpenFor = id;
    this.handymanTyped.next(id);
  }

  /** Opens the list on focus, so a manager sees who is available before typing. */
  onHandymanFocus(repair: any): void {
    const id = Number(repair.id);

    if (this.bookings[id]?.outside) {
      return;
    }

    this.handymanOpenFor = id;

    if (!this.handymanMatches[id]) {
      this.lookUpHandymen(id);
    }
  }

  private lookUpHandymen(repairId: number): void {
    const booking = this.bookings[repairId];

    if (!booking) {
      return;
    }

    this.handymanLooking[repairId] = true;

    this.tenancy.findHandymen(booking.name).subscribe((matches) => {
      this.handymanLooking[repairId] = false;
      this.handymanMatches[repairId] = matches;
    });
  }

  /**
   * Fills the form from the person chosen.
   *
   * The trade and the number come from their record, which is the point of the
   * list: a manager should not be retyping a number they are about to send to
   * a tenant. Anything the manager had already typed in those fields is kept -
   * they may have booked a tiler to do a bit of grouting.
   */
  pickHandyman(repair: any, option: HandymanOption): void {
    const id = Number(repair.id);
    const booking = this.bookings[id];

    if (!booking) {
      return;
    }

    // A Sewili Trades member with a calendar is asked first, in their own
    // free time, rather than booked straight onto the tenant's day. The
    // one-step form below stays for everybody else.
    if (option.isSewiliTrade && option.tradeCode && repair.canPropose) {
      this.handymanOpenFor = null;
      this.openProposal(repair, { userId: Number(option.userId), name: option.name, tradeCode: option.tradeCode });
      return;
    }

    booking.name = option.name;
    booking.phone = option.phone || booking.phone;
    booking.trade = booking.trade?.trim() ? booking.trade : (option.trade || '');

    this.handymanPicked[id] = option;
    this.handymanOpenFor = null;
  }

  /**
   * Closes the list.
   *
   * On a timeout rather than immediately: a click on a suggestion blurs the
   * input first, and hiding the list on blur would remove the thing being
   * clicked before the click lands.
   */
  closeHandymanList(): void {
    setTimeout(() => (this.handymanOpenFor = null), 150);
  }

  /** The line under a suggestion: what they do and where, when known. */
  handymanSubtitle(option: HandymanOption): string {
    return [option.trade, option.baseCity].filter((part) => !!part && String(part).trim()).join(' · ');
  }

  initialsOf(name: string): string {
    return (
      String(name || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || '?'
    );
  }

  openBooking(repair: any): void {
    const at = repair.scheduledFor ? new Date(repair.scheduledFor) : null;
    const upcoming = !!at && at.getTime() > Date.now();

    // Sri Lanka time, like every other repair time: the house is there, and
    // so is the tenant who has to be in.
    const time = upcoming ? siteTime(at) : '';

    this.bookings[Number(repair.id)] = {
      day: upcoming ? siteDate(at) : '',
      time: this.inspectionTimes.includes(time) ? time : '10:00',
      name: repair.assignedProfessionalName || '',
      phone: repair.assignedProfessionalPhone || '',
      trade: repair.assignedProfessionalTrade || '',
      cost: repair.estimatedCost ?? null,

      // A booking already made with somebody who has no account here opens
      // the way it was made.
      outside: !!repair.assignedProfessionalName && !repair.assignedUserId
    };

    // A booking already tied to an account stays tied to it unless the manager
    // types over the name.
    const id = Number(repair.id);

    this.handymanPicked[id] = repair.assignedUserId
      ? {
          userId: Number(repair.assignedUserId),
          name: repair.assignedProfessionalName || '',
          phone: repair.assignedProfessionalPhone || null,
          trade: repair.assignedProfessionalTrade || null,
          isVerified: false
        }
      : null;

    this.handymanOpenFor = null;
    delete this.handymanMatches[id];
  }

  /**
   * Switches between picking from Sewili Trades and naming somebody else.
   *
   * Going outside drops the link to the person picked: the booking is then
   * with whoever is typed in, not with an account that happens to share the
   * name. Coming back clears a name that was never picked from the list.
   */
  setBookingOutside(repair: any, outside: boolean): void {
    const id = Number(repair.id);
    const booking = this.bookings[id];

    if (!booking) {
      return;
    }

    booking.outside = outside;
    this.handymanOpenFor = null;

    if (outside) {
      this.handymanPicked[id] = null;
    } else if (!this.handymanPicked[id]) {
      // The matches were for the name just cleared; the next focus looks again.
      booking.name = '';
      delete this.handymanMatches[id];
    }
  }

  cancelBooking(repair: any): void {
    delete this.bookings[Number(repair.id)];
  }

  saveBooking(repair: any): void {
    const id = Number(repair.id);
    const booking = this.bookings[id];

    if (!booking || this.repairSaving[id]) {
      return;
    }

    if (!booking.day) {
      this.toastr.error('Choose the day.');
      return;
    }

    // The day and time in Sri Lanka, sent as one instant. Built from the
    // browser's own zone it was off by hours for a manager abroad.
    const instant = siteInstant(booking.day, booking.time);
    const when = new Date(instant ?? NaN);

    if (!instant || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      this.toastr.error('Choose a day and time in the future.');
      return;
    }

    if (booking.outside && !booking.name.trim()) {
      this.toastr.error('Say who is doing the work, so the tenant knows who to let in.');
      return;
    }

    // Only when the name on screen is still the one they picked. The server
    // prefers this over the typed fields, so sending a stale id would book
    // somebody the manager had already replaced.
    const picked = this.handymanPicked[id];
    const handymanUserId = !booking.outside && picked && picked.name === booking.name.trim()
      ? picked.userId
      : null;

    if (!booking.outside && !handymanUserId) {
      this.toastr.error(this.i18n.t('tradeSchedule.booking.pickOrOutside'));
      return;
    }

    this.repairSaving[id] = 'book';

    this.tenancy.scheduleRepair({
      repairId: id,
      scheduledFor: instant,
      assignedProfessionalName: booking.name.trim(),
      assignedProfessionalPhone: booking.phone.trim() || null,
      assignedProfessionalTrade: booking.trade.trim() || null,
      estimatedCost: this.numberOrNull(booking.cost),
      handymanUserId
    }).subscribe({
      next: (response) => this.applyRepair(response, id, repair.scheduledFor
        ? 'The new booking is sent to the tenant to confirm.'
        : 'Booked. The tenant is asked to confirm the date.'),
      error: (error) => this.repairFailed(id, error)
    });
  }

  confirmRepair(repair: any): void {
    const id = Number(repair.id);

    if (this.repairSaving[id]) {
      return;
    }

    this.repairSaving[id] = 'confirm';

    this.tenancy.confirmRepair(id).subscribe({
      next: (response) => this.applyRepair(response, id, 'Confirmed. Your manager has been told.'),
      error: (error) => this.repairFailed(id, error)
    });
  }

  openCompletion(repair: any): void {
    this.completions[Number(repair.id)] = { note: '', files: [] };
  }

  cancelCompletion(repair: any): void {
    delete this.completions[Number(repair.id)];
  }

  onCompletionFilesPicked(event: Event, repair: any): void {
    const draft = this.completions[Number(repair.id)];
    const input = event.target as HTMLInputElement;

    if (draft) {
      draft.files = Array.from(input.files ?? []).slice(0, 10);
    }
  }

  saveCompletion(repair: any): void {
    const id = Number(repair.id);
    const draft = this.completions[id];

    if (!this.agreement || !draft || this.repairSaving[id]) {
      return;
    }

    this.repairSaving[id] = 'complete';

    const code = this.agreement.agreementCode;
    const queue = [...draft.files];
    const paths: string[] = [];

    const next = (): void => {
      const file = queue.shift();

      if (!file) {
        this.tenancy.completeRepair(id, draft.note.trim() || null, paths).subscribe({
          next: (response) => this.applyRepair(response, id, 'Marked completed. The tenant has been told.'),
          error: (error) => this.repairFailed(id, error)
        });
        return;
      }

      this.tenancy.uploadRepairProof(file, code).subscribe({
        next: (path) => {
          paths.push(path);
          next();
        },
        error: (error) => this.repairFailed(id, error)
      });
    };

    next();
  }

  openRejection(repair: any): void {
    this.rejections[Number(repair.id)] = { reason: '' };
  }

  cancelRejection(repair: any): void {
    delete this.rejections[Number(repair.id)];
  }

  /** A refusal needs a reason - the server refuses one without it too. */
  saveRejection(repair: any): void {
    const id = Number(repair.id);
    const draft = this.rejections[id];

    if (!draft || this.repairSaving[id]) {
      return;
    }

    if (!draft.reason.trim()) {
      this.toastr.error('Say why, so the tenant knows where they stand.');
      return;
    }

    this.repairSaving[id] = 'reject';

    this.tenancy.rejectRepair(id, draft.reason.trim()).subscribe({
      next: (response) => this.applyRepair(response, id, 'Refused. The tenant has been told why.'),
      error: (error) => this.repairFailed(id, error)
    });
  }

  // ---------- booking a Sewili Trades member ----------
  //
  // The manager proposes a time; the tradesperson accepts, declines or
  // suggests another; the manager confirms; only then is the tenant asked.
  // The tenant can still say the time does not work, with one of their own,
  // and the manager sends it round again. Which buttons show is the server's
  // can* flags; the booking's status only decides the words.

  openProposal(repair: any, trade: ProposalTrade, suggestedStart: string | null = null, suggestedEnd: string | null = null): void {
    this.proposal = { repair, trade, suggestedStart, suggestedEnd };
  }

  closeProposal(): void {
    this.proposal = null;
  }

  /** Sent to the tradesperson. The one-step form is closed too: this replaced it. */
  onProposalSent(response: any): void {
    const repair = this.proposal?.repair;
    const name = this.proposal?.trade.name ?? '';

    this.proposal = null;

    if (repair) {
      delete this.bookings[Number(repair.id)];
    }

    this.toastr.success(this.i18n.t('tradeSchedule.booking.proposed', { name }));
    this.takeRepairOrReload(response, Number(repair?.id));
  }

  /** The latest booking's status name, or '' for none. */
  bookingStatus(repair: any): string {
    return repair?.booking ? bookingStatusName(repair.booking.status) : '';
  }

  bookingRange(start: string | null | undefined, end: string | null | undefined): string {
    return formatSiteRange(start, end, this.i18n.current());
  }

  /** The tradesperson on this repair's booking, as the dialog wants them. */
  private bookingTrade(repair: any): ProposalTrade | null {
    const trade = repair?.booking?.trade;

    return trade?.userId && trade?.tradeCode
      ? { userId: Number(trade.userId), name: trade.name || '', tradeCode: trade.tradeCode }
      : null;
  }

  /** The same tradesperson, another time - after a decline or a counter-proposal. */
  proposeAgain(repair: any): void {
    const trade = this.bookingTrade(repair);

    if (trade) {
      this.openProposal(repair, trade);
    } else {
      this.openBooking(repair);
    }
  }

  /** After the tenant said no: their suggested time, pre-filled as a custom time. */
  sendAgain(repair: any): void {
    const trade = this.bookingTrade(repair);

    if (!trade) {
      this.openBooking(repair);
      return;
    }

    this.openProposal(repair, trade, repair.booking?.tenantSuggestedStart ?? null, repair.booking?.tenantSuggestedEnd ?? null);
  }

  confirmTradeBooking(repair: any): void {
    this.runBookingAction(repair, 'bookingConfirm',
      () => this.tenancy.confirmRepairBooking(Number(repair.booking.id)), 'tradeSchedule.booking.confirmed');
  }

  acceptTradeCounter(repair: any): void {
    this.runBookingAction(repair, 'bookingCounter',
      () => this.tenancy.acceptRepairCounter(Number(repair.booking.id)), 'tradeSchedule.booking.counterAccepted');
  }

  /** The tenant agrees the work is done. The manager is told, and closes it. */
  async approveCompletion(repair: any): Promise<void> {
    const ok = await this.dialogs.confirm(this.i18n.t('tradeSchedule.work.approveConfirm', {
      name: repair?.booking?.trade?.name || ''
    }));

    if (!ok) {
      return;
    }

    this.runBookingAction(repair, 'approveCompletion',
      () => this.tenancy.approveRepairCompletion(Number(repair.id)), 'tradeSchedule.work.approved');
  }

  workOutcomeKey(value: number | null | undefined): string {
    return workOutcomeKey(value);
  }

  /** Every file on the repair as one ZIP, before the cleaner deletes them. */
  downloadRepairFiles(repair: any): void {
    const id = Number(repair.id);

    if (this.repairSaving[id]) {
      return;
    }

    this.repairSaving[id] = 'files';

    this.tenancy.downloadRepairFiles(id, repair.requestCode).subscribe({
      next: () => delete this.repairSaving[id],
      error: async (error) => {
        delete this.repairSaving[id];
        this.toastr.error((await blobErrorMessage(error)) || this.i18n.t('repairFiles.failed'));
      }
    });
  }

  async cancelTradeBooking(repair: any): Promise<void> {
    const ok = await this.dialogs.confirm(this.i18n.t('tradeSchedule.booking.cancelConfirm', {
      name: repair?.booking?.trade?.name || ''
    }));

    if (!ok) {
      return;
    }

    this.runBookingAction(repair, 'bookingCancel',
      () => this.tenancy.cancelRepairBooking(Number(repair.booking.id)), 'tradeSchedule.booking.cancelled');
  }

  private runBookingAction(
    repair: any,
    action: string,
    call: () => ReturnType<TenancyService['cancelRepairBooking']>,
    messageKey: string
  ): void {
    const id = Number(repair.id);

    if (this.repairSaving[id] || !repair?.booking?.id) {
      return;
    }

    this.repairSaving[id] = action;

    call().subscribe({
      next: (response) => {
        delete this.repairSaving[id];

        if (response?.responseBody?.isSuccessful === false) {
          this.toastr.error(this.describe(response) || this.i18n.t('tradeSchedule.booking.failed'));
          return;
        }

        this.toastr.success(this.i18n.t(messageKey, { name: repair?.booking?.trade?.name || '' }));
        this.takeRepairOrReload(response, id);
      },
      error: (error) => this.repairFailed(id, error)
    });
  }

  // ---------- the tenant cannot make the time ----------

  openTimeRejection(repair: any): void {
    this.timeRejections[Number(repair.id)] = { reason: '', date: '', start: '10:00' };
  }

  cancelTimeRejection(repair: any): void {
    delete this.timeRejections[Number(repair.id)];
  }

  /**
   * A reason and a time of their own, both required: "not Tuesday" leaves the
   * manager guessing, "Saturday at ten" can be sent straight on. The suggestion
   * is as long as the booking it replaces.
   */
  saveTimeRejection(repair: any): void {
    const id = Number(repair.id);
    const draft = this.timeRejections[id];

    if (!draft || this.repairSaving[id]) {
      return;
    }

    if (!draft.reason.trim()) {
      this.toastr.error(this.i18n.t('tradeSchedule.tenant.reasonRequired'));
      return;
    }

    const start = siteInstant(draft.date, draft.start);

    if (!start) {
      this.toastr.error(this.i18n.t('tradeSchedule.tenant.suggestRequired'));
      return;
    }

    if (new Date(start).getTime() <= Date.now()) {
      this.toastr.error(this.i18n.t('tradeSchedule.jobs.inFuture'));
      return;
    }

    const booked = repair.booking;
    const length = booked?.start && booked?.end
      ? new Date(booked.end).getTime() - new Date(booked.start).getTime()
      : 0;
    const end = new Date(new Date(start).getTime() + (length > 0 ? length : 60 * 60_000)).toISOString();

    this.repairSaving[id] = 'rejectTime';

    this.tenancy.rejectRepairTime({
      repairId: id,
      reason: draft.reason.trim(),
      suggestedStart: start,
      suggestedEnd: end
    }).subscribe({
      next: (response) => {
        delete this.repairSaving[id];

        if (response?.responseBody?.isSuccessful === false) {
          this.toastr.error(this.describe(response) || this.i18n.t('tradeSchedule.booking.failed'));
          return;
        }

        delete this.timeRejections[id];
        this.toastr.success(this.i18n.t('tradeSchedule.tenant.sent', {
          name: this.agreement?.managedByName || this.i18n.t('tradeSchedule.tenant.yourManager')
        }));
        this.takeRepairOrReload(response, id);
      },
      error: (error) => this.repairFailed(id, error)
    });
  }

  /**
   * The repair the server sent back, when it sent one; otherwise the list again.
   *
   * The booking routes are new, and whether they answer with the repair, the
   * booking or nothing at all is theirs to choose - reloading is never wrong,
   * only a round trip slower.
   */
  private takeRepairOrReload(response: any, id: number): void {
    const fresh = response?.responseBody?.content;

    if (fresh && Number(fresh.id) === id && fresh.requestCode) {
      this.repairs = this.repairs.map((r) => (Number(r.id) === id ? fresh : r));
      return;
    }

    this.loadRepairs();
  }

  /** Puts the server's copy of one repair in place, and closes its forms. */
  private applyRepair(response: any, id: number, message: string): void {
    delete this.repairSaving[id];

    if (response?.responseBody?.isSuccessful === false) {
      this.toastr.error(this.describe(response) || 'That did not save.');
      return;
    }

    const fresh = response?.responseBody?.content;

    if (fresh) {
      this.repairs = this.repairs.map((r) => (Number(r.id) === id ? fresh : r));
    }

    delete this.bookings[id];
    delete this.completions[id];
    delete this.rejections[id];
    delete this.timeRejections[id];
    this.toastr.success(message);
  }

  private repairFailed(id: number, error: any): void {
    delete this.repairSaving[id];
    this.toastr.error(
      this.describe(error?.error) || String(error?.message || 'That did not save.')
    );
  }

  private emptyRepairDraft(): RepairDraft {
    return { sectionType: 0, sectionLabel: '', title: '', description: '', urgency: 1, cause: null, files: [] };
  }

  /** The status in words for whoever is reading. */
  repairStatusLabel(repair: any): string {
    const status = String(repair?.statusName || '').toLowerCase();
    const isTenant = !!this.agreement?.viewerIsTenant;
    const booking = this.bookingStatus(repair);

    // Still Requested while a Sewili Trades member is being asked, but "book
    // it in" would tell the manager to do something they have already done.
    if (status === 'requested' && !isTenant) {
      if (booking === 'Proposed' || booking === 'TraderAccepted' || booking === 'TraderCountered') {
        return this.i18n.t('tradeSchedule.booking.inProgressPill');
      }

      if (booking === 'TenantRejected') {
        return this.i18n.t('tradeSchedule.booking.tenantRejectedPill');
      }
    }

    if (status === 'requested') return isTenant ? 'Sent to your manager' : 'New - book it in';
    if (status === 'acknowledged') return isTenant ? 'Seen by your manager' : 'Acknowledged';
    if (status === 'assigned') return isTenant ? 'Please confirm the date' : 'Waiting for the tenant to confirm';
    if (status === 'inprogress') return 'Date confirmed';
    if (status === 'completed') return 'Completed';
    if (status === 'rejected') return 'Refused';
    if (status === 'cancelled') return 'Cancelled';

    return repair?.statusName ?? '';
  }

  repairStatusClass(repair: any): string {
    const status = String(repair?.statusName || '').toLowerCase();

    if (status === 'completed') return 'bg-green-50 text-green-700';
    if (status === 'inprogress') return 'bg-blue-50 text-blue-700';
    if (status === 'requested' || status === 'acknowledged' || status === 'assigned') return 'bg-amber-50 text-amber-700';
    if (status === 'rejected') return 'bg-red-50 text-red-700';

    return 'bg-slate-100 dark:bg-slate-800 text-slate-500';
  }

  /** The i18n key of a repair's cause, or '' when it was never said. */
  causeKey(repair: any): string {
    return REPAIR_CAUSE.find((c) => c.value === Number(repair?.cause))?.key ?? '';
  }

  urgencyClass(repair: any): string {
    const urgency = String(repair?.urgencyName || '').toLowerCase();

    if (urgency === 'emergency') return 'bg-red-600 text-white';
    if (urgency === 'high') return 'bg-red-50 text-red-700';

    return 'bg-slate-100 dark:bg-slate-800 text-slate-500';
  }

  repairWhen(repair: any): string {
    if (!repair?.scheduledFor) {
      return '';
    }

    return `${formatSiteDateTime(repair.scheduledFor, this.i18n.current())} (${this.i18n.t('tradeSchedule.sriLankaTime')})`;
  }

  /** Where the problem is, in words: "Bathroom - the main bathroom". */
  repairWhere(repair: any): string {
    const section = this.sections.find((s) => s.value === Number(repair?.sectionType))?.label
      ?? repair?.sectionTypeName
      ?? '';

    return [section, repair?.sectionLabel].filter((part) => !!part).join(' - ');
  }

  /** The tenant's proof, or the photos of the finished work. */
  proofOf(repair: any, completion: boolean): any[] {
    return (repair?.photos ?? []).filter((p: any) => !!p.isCompletionPhoto === completion);
  }

  isDocument(path: string): boolean {
    return /\.pdf($|\?)/i.test(String(path || ''));
  }

  /** Who the reader talks to about repairs: the manager, or the tenant. */
  get talkWithUserId(): number {
    const a = this.agreement;
    return Number(a?.viewerIsTenant ? a?.managedByUserId : a?.tenantUserId) || 0;
  }

  get talkWithName(): string {
    const a = this.agreement;

    return a?.viewerIsTenant
      ? (a?.managedByName || 'your manager')
      : (a?.tenantName || 'the tenant');
  }

  openTalk(repair: any): void {
    this.talkRepairId = Number(repair.id);
    this.talkText = '';
    this.talk = [];
    this.loadTalk(true);
  }

  closeTalk(): void {
    this.talkRepairId = null;
    this.talkText = '';
  }

  /**
   * The conversation is the ordinary one about this listing - the same thread
   * as in Messages - so either side can carry on from wherever they are.
   */
  private loadTalk(markRead = false): void {
    const withUserId = this.talkWithUserId;
    const advertId = this.agreement?.advertId;

    if (!withUserId || !advertId) {
      return;
    }

    this.talkLoading = this.talk.length === 0;

    this.messages.loadThread(withUserId, advertId).subscribe((items) => {
      this.talkLoading = false;
      this.talk = items
        .filter((m) => !m.isDeleted)
        .sort((a, b) => new Date(a.createdOn).getTime() - new Date(b.createdOn).getTime())
        .slice(-50);

      if (markRead) {
        this.messages.markThreadRead(withUserId, advertId).subscribe();
      }
    });
  }

  isMine(message: ChatMessage): boolean {
    return Number(message.senderId) !== this.talkWithUserId;
  }

  messageWhen(message: ChatMessage): string {
    const at = new Date(message.createdOn);

    if (Number.isNaN(at.getTime())) {
      return '';
    }

    return `${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${this.localTime(at)}`;
  }

  sendTalk(repair: any): void {
    const text = this.talkText.trim();
    const withUserId = this.talkWithUserId;
    const advertId = this.agreement?.advertId;

    if (!text || this.talkSending || !withUserId || !advertId) {
      return;
    }

    // Marked with the repair's reference: in Messages it is one conversation,
    // and it has to be clear which repair a line is about.
    const code = String(repair.requestCode || '');
    const body = code && !text.includes(code) ? `Repair ${code}: ${text}` : text;

    this.talkSending = true;

    this.messages.send(withUserId, body, advertId).subscribe({
      next: () => {
        this.talkSending = false;
        this.talkText = '';

        // Sending is queued and the row exists a moment later, so it is shown
        // at once and then read back.
        this.talk = [...this.talk, {
          id: -Date.now(),
          senderId: -1,
          receiverId: withUserId,
          messageText: body,
          isDeleted: false,
          advertId,
          isRead: false,
          createdOn: new Date().toISOString()
        }];

        const openId = Number(repair.id);
        setTimeout(() => {
          if (this.talkRepairId === openId) {
            this.loadTalk();
          }
        }, 2500);
      },
      error: (error) => {
        this.talkSending = false;
        this.toastr.error(String(error?.error?.message || 'That message did not send.'));
      }
    });
  }

  // =====================================================================
  // internals
  // =====================================================================

  /**
   * Puts the form back in step with the agreement after every save.
   *
   * The server is the only thing that knows what the row now says - it clamps
   * dates, derives the lease length and decides the next status - so the reply
   * is read back rather than the local copy patched.
   */
  private seedFromAgreement(part: 'track' | 'terms' | 'dates' | 'all' = 'all'): void {
    const a = this.agreement;

    if (part === 'all' || part === 'track') {
      this.track = Number(a.track ?? 0);
    }

    if (part === 'all' || part === 'terms') {
      this.monthlyRent = this.numberOrNull(a.monthlyRent);
      this.bondAmount = this.numberOrNull(a.bondAmount);
      this.leaseStartDate = this.isoDate(a.leaseStartDate);
      this.leaseEndDate = this.isoDate(a.leaseEndDate);
      this.leaseMonths = this.numberOrNull(a.leaseMonths);
    }

    if (part === 'all' || part === 'dates') {
      this.datesMoveIn = this.isoDate(a.moveInDate);
      this.datesHandover = this.isoDate(a.keyHandoverDate);
    }
  }

  /**
   * Whether step two holds anything the server does not have yet.
   *
   * Sending is refused while this is true. Sending takes the saved agreement,
   * not the form, so terms typed and never saved would silently not go.
   */
  get termsUnsaved(): boolean {
    const a = this.agreement;

    if (!a || !a.canEditDraft) {
      return false;
    }

    return !!this.draftFile
      || this.numberOrNull(a.monthlyRent) !== this.numberOrNull(this.monthlyRent)
      || this.numberOrNull(a.bondAmount) !== this.numberOrNull(this.bondAmount)
      || this.isoDate(a.leaseStartDate) !== (this.leaseStartDate || '')
      || this.isoDate(a.leaseEndDate) !== (this.leaseEndDate || '')
      || this.numberOrNull(a.leaseMonths) !== this.numberOrNull(this.leaseMonths);
  }

  /**
   * Terms the saved agreement does not have. Shown before sending and never
   * enforced: a tenancy with no bond, or with no fixed end, is legitimate, but
   * the landlord should choose that rather than find it out afterwards.
   */
  get missingTerms(): string[] {
    const a = this.agreement;

    if (!a) {
      return [];
    }

    const missing: string[] = [];

    if (!(Number(a.monthlyRent) > 0)) missing.push('monthly rent');
    if (!(Number(a.bondAmount) > 0)) missing.push('bond');

    if (!this.isoDate(a.leaseEndDate) && !(Number(a.leaseMonths) > 0)) {
      missing.push('lease end date or length');
    }

    return missing;
  }

  /**
   * Takes the server's copy of the agreement after a save.
   *
   * `reseed` names the one part of the form the action saved, and only that
   * part is reloaded. Reloading everything was a bug: typing the bond and the
   * lease end in step two and then adding a walkthrough room in step three
   * reloaded step two from the server - where both were still empty - so the
   * draft saved afterwards carried neither, and the tenant accepted an
   * agreement showing "Not set" for both.
   */
  private after(
    response: any,
    message: string,
    reseed: 'track' | 'terms' | 'dates' | null = null
  ): void {
    this.busy = '';

    if (response?.responseBody?.isSuccessful === false) {
      this.toastr.error(this.describe(response) || 'That did not save.');
      return;
    }

    const content = response?.responseBody?.content;

    if (content) {
      this.agreement = content;
      this.refreshInspections();

      if (reseed) {
        this.seedFromAgreement(reseed);
      }
    }

    this.toastr.success(message);
  }

  /** The exit section changed the tenancy; take the agreement as the server now has it. */
  onExitChanged(content: any): void {
    if (content) {
      this.agreement = content;
      this.refreshInspections();
    }
  }

  private failed(error: any): void {
    this.busy = '';
    this.toastr.error(
      this.describe(error?.error) || String(error?.message || 'Something went wrong.')
    );
  }

  private describe(payload: any): string {
    const description = payload?.responseBody?.description ?? payload?.description;

    if (Array.isArray(description)) {
      return String(description[0] ?? '').trim();
    }

    return String(description ?? '').trim();
  }

  private numberOrNull(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed !== 0 ? parsed : null;
  }

  /** yyyy-MM-dd, treating .NET's year-0001 "not set" as no value at all. */
  private isoDate(value: unknown): string {
    const raw = String(value || '').trim();

    if (!raw) {
      return '';
    }

    const match = raw.match(/^(\d{4})-\d{2}-\d{2}/);

    if (match) {
      return Number(match[1]) >= 1900 ? match[0] : '';
    }

    const parsed = new Date(raw);

    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) {
      return '';
    }

    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');

    return `${parsed.getFullYear()}-${month}-${day}`;
  }

  /** dd/MM/yyyy, for a date being shown rather than edited. */
  readable(value: unknown): string {
    const iso = this.isoDate(value);

    if (!iso) {
      return 'Not set';
    }

    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  money(value: unknown): string {
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      return 'Not set';
    }

    return `LKR ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(parsed)}`;
  }
}
