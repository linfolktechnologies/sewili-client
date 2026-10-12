import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { I18nService } from '../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../shared/widgets/date-picker/date-picker.component';
import { from } from 'rxjs';
import { concatMap, map, toArray } from 'rxjs/operators';
import { formatSiteDateTime, formatSiteRange, halfHours, minutesOf, siteDate, siteInstant, siteTime, siteToday } from '../../shared/common/site-time';
import { TenancyService } from '../tenancy/tenancy.service';
import { blobErrorMessage } from '../../shared/common/file-download';
import {
  TradeJob,
  TradeScheduleService,
  WORK_OUTCOMES,
  WorkFile,
  bookingStatusName,
  describeError,
  isDocumentPath,
  workOutcomeKey
} from './trade-schedule.service';

/** The "suggest another time" form for one job. */
interface CounterDraft {
  date: string;
  start: string;
  end: string;
}

/** The report on a job, while the tradesperson writes it. */
interface ReportDraft {
  outcome: number;
  note: string;

  /** Files already on the report. A new report replaces the list, so these go with it. */
  kept: WorkFile[];
  files: File[];
}

/** Proof per report: enough for a job, few enough to upload one after another. */
const MAX_WORK_FILES = 10;

/**
 * A tradesperson's job requests: the repairs managers want them for.
 *
 * Each one arrives as a proposed time. The tradesperson accepts it, declines
 * it with a reason, or suggests a time that suits them better - and the
 * manager answers that. Which of those buttons a job shows comes from the
 * server's can* flags, never from reading the status here: whether a
 * suggestion can still be changed, say, is the server's rule to state.
 *
 * The address is the suburb and city until the manager confirms; the full
 * address arrives after that. The page prints whatever it is given.
 */
@Component({
  selector: 'app-trade-jobs',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe, DatePickerComponent],
  templateUrl: './trade-jobs.component.html',
  styleUrl: './trade-jobs.component.scss'
})
export class TradeJobsComponent implements OnInit {
  private readonly schedule = inject(TradeScheduleService);
  private readonly tenancy = inject(TenancyService);
  private readonly i18n = inject(I18nService);

  jobs: TradeJob[] = [];
  isLoading = true;
  loadError = '';

  /** Open forms and saves, by booking id, so one job never disturbs another. */
  declines: Record<number, { reason: string }> = {};
  counters: Record<number, CounterDraft> = {};
  saving: Record<number, string | undefined> = {};
  errors: Record<number, string | undefined> = {};
  done: Record<number, string | undefined> = {};

  readonly startTimes = halfHours(0, 23 * 60);
  readonly endTimes = halfHours(30, 23 * 60 + 30);
  readonly today = siteToday();
  readonly outcomes = WORK_OUTCOMES;
  readonly maxFiles = MAX_WORK_FILES;

  /** A job whose files are being zipped and saved. */
  downloading: Record<number, boolean> = {};

  /** The report window: one job at a time. */
  reportFor: TradeJob | null = null;
  reportDraft: ReportDraft | null = null;
  reportSaving = false;
  reportError = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading = this.jobs.length === 0;
    this.loadError = '';

    this.schedule.jobs().subscribe({
      next: (jobs) => {
        this.jobs = jobs ?? [];
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = describeError(error, this.i18n.t('tradeSchedule.jobs.loadFailed'));
      }
    });
  }

  /** Waiting on this tradesperson's answer. */
  get waiting(): TradeJob[] {
    return this.jobs.filter((job) => this.needsAnswer(job));
  }

  get others(): TradeJob[] {
    return this.jobs.filter((job) => !this.needsAnswer(job));
  }

  needsAnswer(job: TradeJob): boolean {
    return !!(job.canAccept || job.canDecline || job.canCounter);
  }

  status(job: TradeJob): string {
    return bookingStatusName(job.status) || 'Proposed';
  }

  /**
   * Where the job is. The booking's status stops at TenantAccepted - the date
   * is agreed - and what follows is the work: reported, approved by the
   * tenant, closed by the manager.
   */
  stage(job: TradeJob): string {
    if (job.repairStatusName === 'Completed') {
      return 'JobClosed';
    }

    if (job.completionApprovedOn) {
      return 'CompletionApproved';
    }

    if (job.workReportedOn) {
      return 'WorkReported';
    }

    return this.status(job);
  }

  statusClass(job: TradeJob): string {
    switch (this.stage(job)) {
      case 'WorkReported':
        return 'tj-pill-blue';
      case 'CompletionApproved':
        return 'tj-pill-green';
      case 'JobClosed':
        return 'tj-pill-grey';
      case 'Proposed':
        return 'tj-pill-amber';
      case 'TraderAccepted':
      case 'TraderCountered':
        return 'tj-pill-blue';
      case 'ManagerConfirmed':
      case 'TenantAccepted':
        return 'tj-pill-green';
      case 'TraderDeclined':
      case 'TenantRejected':
        return 'tj-pill-red';
      default:
        return 'tj-pill-grey';
    }
  }

  range(start: string | null | undefined, end: string | null | undefined): string {
    return formatSiteRange(start, end, this.i18n.current());
  }

  when(instant: string | null | undefined): string {
    return formatSiteDateTime(instant, this.i18n.current());
  }

  outcomeKey(value: number | null | undefined): string {
    return workOutcomeKey(value);
  }

  isDocument(path: string | null | undefined): boolean {
    return isDocumentPath(path);
  }

  /** Every file on the finished repair as one ZIP, before the cleaner deletes them. */
  downloadFiles(job: TradeJob): void {
    const id = job.bookingId;

    if (this.downloading[id]) {
      return;
    }

    this.downloading[id] = true;
    this.errors[id] = undefined;

    this.tenancy.downloadRepairFiles(job.repair.id, '').subscribe({
      next: () => delete this.downloading[id],
      error: async (error) => {
        delete this.downloading[id];
        this.errors[id] = (await blobErrorMessage(error)) || this.i18n.t('repairFiles.failed');
      }
    });
  }

  // ---------- report the work ----------

  /** A second report starts from the first, so a correction is one change. */
  openReport(job: TradeJob): void {
    this.reportFor = job;
    this.reportDraft = {
      outcome: job.workOutcome || 1,
      note: job.workNote || '',
      kept: [...(job.workFiles ?? [])],
      files: []
    };
    this.reportError = '';
  }

  closeReport(): void {
    if (this.reportSaving) {
      return;
    }

    this.reportFor = null;
    this.reportDraft = null;
  }

  get reportFileCount(): number {
    return (this.reportDraft?.kept.length ?? 0) + (this.reportDraft?.files.length ?? 0);
  }

  onReportFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const draft = this.reportDraft;

    if (!draft) {
      return;
    }

    const picked = Array.from(input.files ?? []);
    const room = MAX_WORK_FILES - this.reportFileCount;

    draft.files = [...draft.files, ...picked.slice(0, Math.max(room, 0))];
    this.reportError = picked.length > room ? this.i18n.t('tradeSchedule.work.tooManyFiles', { max: MAX_WORK_FILES }) : '';

    // The same file can be picked again after it was removed.
    input.value = '';
  }

  removeKept(index: number): void {
    this.reportDraft?.kept.splice(index, 1);
  }

  removeNew(index: number): void {
    this.reportDraft?.files.splice(index, 1);
  }

  /** The new files first, one after another, then the report that lists them. */
  saveReport(): void {
    const job = this.reportFor;
    const draft = this.reportDraft;

    if (!job || !draft || this.reportSaving) {
      return;
    }

    const note = draft.note.trim();

    if (note.length < 2) {
      this.reportError = this.i18n.t('tradeSchedule.work.noteRequired');
      return;
    }

    this.reportSaving = true;
    this.reportError = '';

    from(draft.files)
      .pipe(
        concatMap((file) =>
          this.tenancy.uploadWorkProof(file, job.bookingId).pipe(map((path) => ({ path, fileName: file.name } as WorkFile)))
        ),
        toArray(),
        concatMap((uploaded) =>
          this.schedule.reportWork(job.bookingId, draft.outcome, note, [...draft.kept, ...uploaded])
        )
      )
      .subscribe({
        next: () => {
          this.reportSaving = false;
          this.done[job.bookingId] = 'tradeSchedule.work.reported';
          this.reportFor = null;
          this.reportDraft = null;
          this.load();
        },
        error: (error) => {
          this.reportSaving = false;
          this.reportError = describeError(error, String(error?.message || '') || this.i18n.t('tradeSchedule.jobs.actionFailed'));
        }
      });
  }

  // ---------- accept ----------

  accept(job: TradeJob): void {
    this.run(job, 'accept', this.schedule.acceptJob(job.bookingId), 'tradeSchedule.jobs.accepted');
  }

  // ---------- decline ----------

  openDecline(job: TradeJob): void {
    delete this.counters[job.bookingId];
    this.declines[job.bookingId] = { reason: '' };
    this.errors[job.bookingId] = undefined;
  }

  closeDecline(job: TradeJob): void {
    delete this.declines[job.bookingId];
  }

  /** A reason is required - the manager has to know whether to ask again. */
  decline(job: TradeJob): void {
    const draft = this.declines[job.bookingId];
    const reason = draft?.reason.trim() ?? '';

    if (!reason) {
      this.errors[job.bookingId] = this.i18n.t('tradeSchedule.jobs.reasonRequired');
      return;
    }

    this.run(job, 'decline', this.schedule.declineJob(job.bookingId, reason), 'tradeSchedule.jobs.declined');
  }

  // ---------- suggest another time ----------

  /** Starts from the time asked for, so moving it an hour is one change rather than three. */
  openCounter(job: TradeJob): void {
    delete this.declines[job.bookingId];

    const start = job.counterStart || job.start;
    const end = job.counterEnd || job.end;
    const startTime = siteTime(start);
    const endTime = siteTime(end);

    this.counters[job.bookingId] = {
      date: siteDate(start) >= this.today ? siteDate(start) : '',
      start: this.startTimes.includes(startTime) ? startTime : '09:00',
      end: this.endTimes.includes(endTime) ? endTime : '10:00'
    };
    this.errors[job.bookingId] = undefined;
  }

  closeCounter(job: TradeJob): void {
    delete this.counters[job.bookingId];
  }

  counter(job: TradeJob): void {
    const draft = this.counters[job.bookingId];

    if (!draft) {
      return;
    }

    const start = siteInstant(draft.date, draft.start);
    const end = siteInstant(draft.date, draft.end);

    if (!start || !end) {
      this.errors[job.bookingId] = this.i18n.t('tradeSchedule.jobs.chooseTime');
      return;
    }

    if (minutesOf(draft.end) <= minutesOf(draft.start)) {
      this.errors[job.bookingId] = this.i18n.t('tradeSchedule.jobs.endAfterStart');
      return;
    }

    if (new Date(start).getTime() <= Date.now()) {
      this.errors[job.bookingId] = this.i18n.t('tradeSchedule.jobs.inFuture');
      return;
    }

    this.run(job, 'counter', this.schedule.counterJob(job.bookingId, start, end), 'tradeSchedule.jobs.countered');
  }

  // ---------- shared ----------

  private run(job: TradeJob, action: string, request: ReturnType<TradeScheduleService['acceptJob']>, doneKey: string): void {
    const id = job.bookingId;

    if (this.saving[id]) {
      return;
    }

    this.saving[id] = action;
    this.errors[id] = undefined;

    request.subscribe({
      next: () => {
        delete this.saving[id];
        delete this.declines[id];
        delete this.counters[id];
        this.done[id] = doneKey;
        this.load();
      },
      error: (error) => {
        delete this.saving[id];
        this.errors[id] = describeError(error, this.i18n.t('tradeSchedule.jobs.actionFailed'));
      }
    });
  }
}
