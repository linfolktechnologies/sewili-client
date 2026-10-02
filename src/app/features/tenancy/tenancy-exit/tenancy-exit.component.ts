import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { Observable } from 'rxjs';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';
import { DialogService } from '../../../shared/services/dialog.service';
import { TenancyExitForm, TenancyService } from '../tenancy.service';

/**
 * Bringing a tenancy to a close, from either side.
 *
 * A lease break the tenant asks for: they give a move-out date and a reason,
 * the manager agrees or declines, prepares the documents and sends them, and
 * the tenant reads and accepts them - which closes the tenancy. A lease end
 * runs the same way from the manager's side, opening a week before the end
 * date, and closes when the manager confirms the keys are back. Afterwards,
 * and only after the move-out date, the manager can delete the tenancy's
 * photographs.
 *
 * Which controls appear comes from the server's Can* flags, as everywhere else
 * on the tenancy page; this component only draws them and asks.
 */
@Component({
  selector: 'app-tenancy-exit',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePickerComponent],
  templateUrl: './tenancy-exit.component.html'
})
export class TenancyExitComponent implements OnChanges {
  private readonly tenancy = inject(TenancyService);
  private readonly toastr = inject(ToastrService);
  private readonly dialog = inject(DialogService);

  @Input() agreement: any = null;

  /** The agreement as the server now has it, after anything done here. */
  @Output() changed = new EventEmitter<any>();

  busy = '';

  // ---------- the tenant's request ----------
  showBreakModal = false;
  breakDate = '';
  breakReason = '';

  // ---------- the manager's answer ----------
  decisionNote = '';

  // ---------- the manager's form ----------
  form: ExitFormState = emptyForm();
  uploading = 0;

  // ---------- the tenant's answer ----------
  answerNote = '';

  /** Documents the tenant has opened, by path - all of them before Accept. */
  private opened = new Set<string>();

  ngOnChanges(): void {
    this.seedForm();
    this.readOpened();
  }

  get exit(): any {
    return this.agreement?.exit ?? null;
  }

  get isBreak(): boolean {
    return this.exit?.kindName === 'LeaseBreak';
  }

  get what(): string {
    return this.isBreak ? 'lease break' : 'end of lease';
  }

  statusIs(...names: string[]): boolean {
    return names.includes(String(this.exit?.statusName ?? ''));
  }

  /** Worth a section at all: a running or closed tenancy, or one with an exit on it. */
  get visible(): boolean {
    const status = Number(this.agreement?.status);
    return status === 4 || status === 5 || !!this.exit;
  }

  get counterparty(): string {
    return this.agreement?.viewerIsTenant
      ? (this.agreement?.managedByName || this.agreement?.landlordName || 'your landlord')
      : (this.agreement?.tenantName || 'the tenant');
  }

  /** The lease end opens later: say when, rather than showing nothing. */
  get leaseEndOpensLater(): boolean {
    const opens = this.agreement?.leaseEndOpensOn;
    return !!opens
      && this.agreement?.viewerIsManager
      && !this.agreement?.canStartLeaseEnd
      && !this.statusIs('Requested', 'Preparing', 'SentToTenant', 'TenantAccepted')
      && new Date(opens).getTime() > Date.now();
  }

  /** The move-out date has not passed yet, so the photographs must wait. */
  get imagesWaitForMoveOut(): boolean {
    return !!this.agreement?.viewerIsManager
      && Number(this.agreement?.status) === 5
      && this.statusIs('Completed')
      && !this.exit?.imagesDeletedOn
      && !this.agreement?.canDeleteImages;
  }

  // =====================================================================
  // the tenant asks to break the lease
  // =====================================================================

  get breakMin(): string {
    return isoDate(new Date());
  }

  /** The day before the lease ends: a move-out on the end date is not a break. */
  get breakMax(): string {
    const end = this.agreement?.leaseEndDate;

    if (!end) {
      return '';
    }

    const last = new Date(end);
    last.setUTCDate(last.getUTCDate() - 1);
    return isoDate(last);
  }

  openBreakModal(): void {
    this.breakDate = '';
    this.breakReason = '';
    this.showBreakModal = true;
  }

  requestBreak(): void {
    if (!this.breakDate) {
      this.toastr.error('Choose the date you expect to move out.');
      return;
    }

    if (this.breakReason.trim().length < 10) {
      this.toastr.error('Please say why you want to break the lease.');
      return;
    }

    this.run('request', this.tenancy.requestLeaseBreak(this.agreement.agreementCode, this.breakDate, this.breakReason.trim()),
      'Your request has been sent to your landlord.', () => (this.showBreakModal = false));
  }

  async withdraw(): Promise<void> {
    const sure = await this.dialog.confirm('Your landlord will be told you no longer want to break the lease.', {
      title: 'Withdraw your request?',
      confirmText: 'Withdraw',
      cancelText: 'Keep it'
    });

    if (sure) {
      this.run('withdraw', this.tenancy.withdrawLeaseBreak(this.agreement.agreementCode), 'Request withdrawn.');
    }
  }

  // =====================================================================
  // the manager answers, starts, prepares and sends
  // =====================================================================

  decide(approve: boolean): void {
    if (!approve && !this.decisionNote.trim()) {
      this.toastr.error('Please tell the tenant why the lease break is refused.');
      return;
    }

    this.run(approve ? 'approve' : 'decline',
      this.tenancy.decideLeaseBreak(this.agreement.agreementCode, approve, this.decisionNote.trim() || null),
      approve ? 'Agreed. Now prepare the documents for the tenant.' : 'The tenant has been told.',
      () => (this.decisionNote = ''));
  }

  startLeaseEnd(): void {
    this.run('start', this.tenancy.startLeaseEnd(this.agreement.agreementCode), 'The end-of-lease paperwork is open.');
  }

  /** Uploads each chosen file and adds it to the list; the list saves with the form. */
  addDocuments(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';

    for (const file of files) {
      this.uploading++;

      this.tenancy.uploadExitDocument(file, this.agreement.agreementCode).subscribe({
        next: (path) => {
          this.uploading--;
          this.form.documents.push({ title: file.name.replace(/\.[^.]+$/, ''), path });
        },
        error: (error) => {
          this.uploading--;
          this.toastr.error(error?.message || `${file.name} could not be uploaded.`);
        }
      });
    }
  }

  removeDocument(index: number): void {
    this.form.documents.splice(index, 1);
  }

  save(): void {
    this.run('save', this.saveRequest(), 'Saved.');
  }

  /** Saves the form, then sends it - one button, as the form is one thing. */
  async saveAndSend(): Promise<void> {
    if (!this.form.exitDate) {
      this.toastr.error('Set the move-out date first.');
      return;
    }

    if (this.form.documents.length === 0) {
      this.toastr.error('Attach at least one document for the tenant to read.');
      return;
    }

    const sure = await this.dialog.confirm(
      `${this.counterparty} will be asked to read the ${this.form.documents.length} document(s) and accept them.`
        + (this.isBreak ? ' Accepting closes the tenancy.' : ''),
      { title: 'Send to the tenant?', confirmText: 'Accept and send', cancelText: 'Not yet' });

    if (!sure) {
      return;
    }

    this.busy = 'send';

    this.saveRequest().subscribe({
      next: (saved) => {
        if (saved?.responseBody?.isSuccessful === false) {
          this.fail(saved);
          return;
        }

        this.run('send', this.tenancy.sendExit(this.agreement.agreementCode, this.form.managerNote.trim() || null),
          'Sent to the tenant.');
      },
      error: (error) => this.fail(error?.error ?? error)
    });
  }

  async endLease(): Promise<void> {
    const sure = await this.dialog.confirm(
      'The tenancy will be closed and the tenant told. Any inspection still booked will be cancelled.',
      { title: 'End the lease?', confirmText: 'End the lease', cancelText: 'Not yet' });

    if (sure) {
      this.run('end', this.tenancy.endLease(this.agreement.agreementCode), 'The lease has ended.');
    }
  }

  async deleteImages(): Promise<void> {
    const sure = await this.dialog.confirm(
      'Every photograph from this tenancy - the condition report walkthroughs and the repair photos - is deleted for good. Documents are kept. This cannot be undone.',
      { title: 'Delete the tenancy photographs?', confirmText: 'Delete them', cancelText: 'Keep them' });

    if (sure) {
      this.run('images', this.tenancy.deleteTenancyImages(this.agreement.agreementCode), 'The photographs have been deleted.');
    }
  }

  // =====================================================================
  // the tenant reads and answers
  // =====================================================================

  isOpened(path: string): boolean {
    return this.opened.has(path);
  }

  markOpened(path: string): void {
    this.opened.add(path);

    try {
      localStorage.setItem(this.openedKey(), JSON.stringify([...this.opened]));
    } catch {
      // Blocked storage: it holds for this visit, which is enough.
    }
  }

  /** Every document opened - accepting is agreeing to what they say. */
  get allOpened(): boolean {
    const documents: any[] = this.exit?.documents ?? [];
    return documents.length > 0 && documents.every((d) => this.opened.has(d.path));
  }

  async answer(accept: boolean): Promise<void> {
    if (!accept && !this.answerNote.trim()) {
      this.toastr.error('Please say what needs changing, so it can be fixed.');
      return;
    }

    if (accept && !this.allOpened) {
      this.toastr.error('Open and read every document before accepting.');
      return;
    }

    if (accept && this.isBreak) {
      const sure = await this.dialog.confirm(
        'Accepting the lease break documents closes your tenancy, with the move-out date shown.',
        { title: 'Accept and close the tenancy?', confirmText: 'Accept', cancelText: 'Not yet' });

      if (!sure) {
        return;
      }
    }

    this.run(accept ? 'accept' : 'concern',
      this.tenancy.answerExit(this.agreement.agreementCode, accept, this.answerNote.trim() || null),
      accept ? (this.isBreak ? 'Accepted. Your tenancy is now closed.' : 'Accepted. Your landlord will close the lease once the keys are back.')
             : 'Sent to your landlord.',
      () => (this.answerNote = ''));
  }

  // =====================================================================
  // plumbing
  // =====================================================================

  private saveRequest(): Observable<any> {
    const keysOnly = !!this.agreement?.canEditExitKeysOnly && !this.agreement?.canEditExit;
    const f = this.form;

    const payload: TenancyExitForm = {
      exitDate: keysOnly ? null : (f.exitDate || null),
      paymentsNote: keysOnly ? null : (f.paymentsNote.trim() || null),
      amountOutstanding: keysOnly || f.amountOutstanding === null || f.amountOutstanding === ('' as any)
        ? null
        : Number(f.amountOutstanding),
      keysReturned: f.keysReturned,
      keysReturnedOn: f.keysReturned ? (f.keysReturnedOn || null) : null,
      keysNote: f.keysNote.trim() || null,
      managerNote: keysOnly ? null : (f.managerNote.trim() || null),
      documents: keysOnly ? null : f.documents.map((d) => ({ title: d.title.trim(), path: d.path }))
    };

    return this.tenancy.saveExit(this.agreement.agreementCode, payload);
  }

  private run(key: string, request: Observable<any>, message: string, done?: () => void): void {
    this.busy = key;

    request.subscribe({
      next: (response) => {
        this.busy = '';

        if (response?.responseBody?.isSuccessful === false) {
          this.fail(response);
          return;
        }

        const content = response?.responseBody?.content;

        if (content) {
          this.changed.emit(content);
        }

        done?.();
        this.toastr.success(message);
      },
      error: (error) => this.fail(error?.error ?? error)
    });
  }

  private fail(payload: any): void {
    this.busy = '';
    const description = payload?.responseBody?.description ?? payload?.description;
    const text = Array.isArray(description) ? description[0] : description;
    this.toastr.error(String(text || payload?.message || 'That did not go through.'));
  }

  private seedForm(): void {
    const exit = this.exit;

    if (!exit) {
      this.form = emptyForm();
      return;
    }

    this.form = {
      exitDate: exit.exitDate ? isoDate(new Date(exit.exitDate)) : '',
      paymentsNote: exit.paymentsNote ?? '',
      amountOutstanding: exit.amountOutstanding ?? null,
      keysReturned: !!exit.keysReturned,
      keysReturnedOn: exit.keysReturnedOn ? isoDate(new Date(exit.keysReturnedOn)) : '',
      keysNote: exit.keysNote ?? '',
      managerNote: exit.managerNote ?? '',
      documents: (exit.documents ?? []).map((d: any) => ({ title: d.title ?? '', path: d.path }))
    };
  }

  private openedKey(): string {
    return `sewili.exit-opened.${this.agreement?.agreementCode ?? ''}.${this.exit?.id ?? ''}`;
  }

  private readOpened(): void {
    this.opened = new Set<string>();

    try {
      const stored = JSON.parse(localStorage.getItem(this.openedKey()) || '[]');

      if (Array.isArray(stored)) {
        // Only documents still on the exit: a replaced document is a new one to read.
        const current = new Set((this.exit?.documents ?? []).map((d: any) => d.path));
        stored.filter((p) => current.has(p)).forEach((p) => this.opened.add(p));
      }
    } catch {
      // Nothing remembered; nothing lost.
    }
  }
}

interface ExitFormState {
  exitDate: string;
  paymentsNote: string;
  amountOutstanding: number | null;
  keysReturned: boolean;
  keysReturnedOn: string;
  keysNote: string;
  managerNote: string;
  documents: { title: string; path: string }[];
}

function emptyForm(): ExitFormState {
  return {
    exitDate: '',
    paymentsNote: '',
    amountOutstanding: null,
    keysReturned: false,
    keysReturnedOn: '',
    keysNote: '',
    managerNote: '',
    documents: []
  };
}

function isoDate(date: Date): string {
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}
