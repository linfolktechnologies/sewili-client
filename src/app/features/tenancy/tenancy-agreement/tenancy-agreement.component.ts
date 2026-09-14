import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  AGREEMENT_TRACK,
  PROPERTY_SECTIONS,
  TenancyService
} from '../tenancy.service';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';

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
@Component({
  selector: 'app-tenancy-agreement',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DatePickerComponent, FullCalendarModule],
  templateUrl: './tenancy-agreement.component.html'
})
export class TenancyAgreementComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly tenancy = inject(TenancyService);
  private readonly toastr = inject(ToastrService);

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

  // ---------- the dates ----------
  datesMoveIn = '';
  datesHandover = '';

  // ---------- the move-in condition report ----------

  /** The section whose "something is wrong" form is open, or null. */
  answeringId: number | null = null;
  answerNote = '';
  answerFiles: File[] = [];

  /** The covering note sent with the whole report, by either side. */
  reportNote = '';

  // ---------- routine inspections ----------

  /** The day picked for an inspection, as yyyy-MM-dd in the reader's own zone. */
  inspectionDate = '';
  inspectionFrom = '10:00';
  inspectionTo = '11:00';
  inspectionNote = '';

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

  ngOnInit(): void {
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

        this.seedFromAgreement();
        this.refreshInspections();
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

  /** "Looks right" needs no note and no photo, so it saves at once. */
  acceptSection(item: any): void {
    if (!this.agreement || this.busy) {
      return;
    }

    this.busy = 'answer';

    this.tenancy.respondToConditionSection({
      itemId: Number(item.id),
      accept: true,
      note: null,
      imagePaths: []
    }).subscribe({
      next: (response) => this.after(response, 'Marked as matching.'),
      error: (error) => this.failed(error)
    });
  }

  openAnswer(item: any): void {
    this.answeringId = Number(item.id);
    this.answerNote = this.responseOf(item) === 'rejected' ? (item.tenantNote || '') : '';
    this.answerFiles = [];
  }

  cancelAnswer(): void {
    this.answeringId = null;
    this.answerNote = '';
    this.answerFiles = [];
  }

  onAnswerPhotosPicked(event: Event): void {
    const input = event.target as HTMLInputElement;

    // The server keeps ten per answer; the rest would be dropped silently.
    this.answerFiles = Array.from(input.files ?? []).slice(0, 10);
  }

  /**
   * Records a disagreement. The note is required - the server refuses a bare
   * "no" too - because months later, at the bond, "no" settles nothing.
   */
  saveDisagreement(item: any): void {
    if (!this.agreement || this.busy) {
      return;
    }

    if (!this.answerNote.trim()) {
      this.toastr.error('Say what is wrong with this area, so it is on the record.');
      return;
    }

    this.busy = 'answer';

    // Photographs first, one after another, then the answer that records them.
    this.uploadNext([...this.answerFiles], [], (paths) => {
      this.tenancy.respondToConditionSection({
        itemId: Number(item.id),
        accept: false,
        note: this.answerNote.trim(),
        imagePaths: paths
      }).subscribe({
        next: (response) => {
          if (response?.responseBody?.isSuccessful !== false) {
            this.cancelAnswer();
          }

          this.after(response, 'Your note is on the record.');
        },
        error: (error) => this.failed(error)
      });
    });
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
    this.busy = 'inspection';

    const request = rescheduling
      ? this.tenancy.rescheduleInspection(rescheduling, start.toISOString(), end.toISOString(), this.inspectionNote.trim())
      : this.tenancy.scheduleInspection(this.agreement.agreementCode, start.toISOString(), end.toISOString(), this.inspectionNote.trim());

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
