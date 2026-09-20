import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RentalApplicationService } from '../../rental-application/rental-application.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { SecureDocumentViewerComponent } from '../../../shared/secure-document-viewer/secure-document-viewer.component';

/** Mirrors sewili.data.domain.Enums.ApplicationStatus. */
const STATUS_ORDER = ['None', 'Submitted', 'OnReview', 'Progressing', 'Rejected', 'Successful'];

@Component({
  selector: 'app-application-action',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PlaceLinePipe, TranslatePipe, SecureDocumentViewerComponent],
  templateUrl: './application-action.component.html',
  styleUrl: './application-action.component.scss'
})
export class ApplicationActionComponent implements OnInit {
  application: any = null;

  isLoading = false;
  isSaving = false;
  loadError = '';
  actionError = '';
  notice = '';

  /** The status the owner picked, plus the note that goes with it. */
  selectedStatus = '';
  note = '';

  constructor(
    private rentalApplicationService: RentalApplicationService,
    private route: ActivatedRoute
  ) { }

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id') || 0);

      if (id > 0) {
        this.load(id);
      } else {
        this.loadError = 'No application was specified.';
      }
    });
  }

  load(applicationId: number): void {
    this.isLoading = true;
    this.loadError = '';

    this.rentalApplicationService.getApplicationForReview(applicationId).subscribe({
      next: (response) => {
        this.isLoading = false;
        this.application = response?.responseBody?.content ?? null;
        this.selectedStatus = this.application?.allowedNextStatuses?.[0] ?? '';
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = String(
          error?.error?.responseBody?.description
          ?? error?.error?.message
          ?? 'Failed to load this application.'
        ).trim();
      }
    });
  }

  get renterProfile(): any {
    return this.application?.renterProfile ?? null;
  }

  get attachments(): any[] {
    return this.renterProfile?.attachments ?? [];
  }

  get people(): any[] {
    return this.application?.people ?? [];
  }

  get allowedStatuses(): string[] {
    return this.application?.allowedNextStatuses ?? [];
  }

  /** Terminal statuses come back with nothing allowed, which locks the form. */
  get isLocked(): boolean {
    return this.application != null && this.application.canChangeStatus === false;
  }

  /** Rejecting without a reason leaves the applicant nothing to act on. */
  get isNoteRequired(): boolean {
    return this.selectedStatus === 'Rejected';
  }

  statusTone(status: string): string {
    if (status === 'Rejected') return 'rejected';
    if (status === 'Successful') return 'successful';
    if (status === 'Progressing') return 'progressing';
    if (status === 'OnReview') return 'review';
    return 'submitted';
  }

  /** Renders the trail so the applicant's position is visible at a glance. */
  get timeline(): { name: string; state: 'done' | 'current' | 'todo' }[] {
    const current = this.application?.statusName ?? 'Submitted';
    const currentIndex = STATUS_ORDER.indexOf(current);

    // The two endings are alternatives, so only the one reached is shown.
    const steps = ['Submitted', 'OnReview', 'Progressing'];

    if (current === 'Rejected' || current === 'Successful') {
      steps.push(current);
    }

    return steps.map((name) => {
      const index = STATUS_ORDER.indexOf(name);

      if (index < currentIndex) return { name, state: 'done' as const };
      if (index === currentIndex) return { name, state: 'current' as const };
      return { name, state: 'todo' as const };
    });
  }

  /**
   * Documents gathered under the part of the renter profile they belong to.
   * A flat list of filenames tells a reviewer nothing about what they are
   * looking at; the identity document type is the section the applicant filed
   * it under.
   */
  get documentSections(): { title: string; files: any[] }[] {
    const sections = new Map<string, any[]>();

    for (const file of this.attachments) {
      const title = this.sectionTitle(file);
      const bucket = sections.get(title) ?? [];

      bucket.push(file);
      sections.set(title, bucket);
    }

    // Identity papers first, anything uncategorised last.
    return Array.from(sections.entries())
      .map(([title, files]) => ({ title, files }))
      .sort((a, b) => {
        if (a.title === 'Other documents') return 1;
        if (b.title === 'Other documents') return -1;
        return a.title.localeCompare(b.title);
      });
  }

  private sectionTitle(file: any): string {
    const type = String(file?.identityDocumentTypeName ?? file?.identityDocumentType ?? '').trim();

    switch (type) {
      case 'NationalId':
      case '1': return 'National ID';
      case 'Passport':
      case '2': return 'Passport';
      case 'DrivingLicense':
      case '3': return 'Driving licence';
      case 'StudentCard':
      case '4': return 'Student card';
      default: return 'Other documents';
    }
  }

  /** Which file is currently being fetched, so its button can show progress. */
  downloadingId = 0;
  downloadError = '';

  /** The document on screen right now, if any. */
  viewing: { id: number; label: string } | null = null;

  /**
   * Opens a document for reading instead of handing it over.
   *
   * An applicant's payslips and passport are not the reviewer's to keep: they
   * are shown once, for ten minutes, watermarked with who is looking. The
   * viewer does the rest.
   */
  view(file: any): void {
    const documentId = Number(file?.id ?? 0);

    if (!documentId) {
      return;
    }

    this.downloadError = '';
    this.viewing = { id: documentId, label: this.fileLabel(file) };
  }

  closeViewer(): void {
    this.viewing = null;
  }

  /**
   * Pulls the file through the API and hands it to the browser to save. The
   * bucket URL never reaches the client.
   */
  download(file: any): void {
    const documentId = Number(file?.id ?? 0);

    if (!documentId || this.downloadingId) {
      return;
    }

    this.downloadingId = documentId;
    this.downloadError = '';

    this.rentalApplicationService
      .downloadDocument(this.application?.applicationId ?? 0, documentId)
      .subscribe({
        next: (response) => {
          this.downloadingId = 0;

          const blob = response.body;

          if (!blob) {
            this.downloadError = 'That document came back empty.';
            return;
          }

          // The server names the file in Content-Disposition; fall back to the
          // label shown on screen so the save dialog is never called "blob".
          const suggested = this.fileNameFrom(response.headers.get('content-disposition'))
            ?? this.fileLabel(file);

          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');

          link.href = url;
          link.download = suggested;
          link.click();

          // Revoked once the browser has taken it, or the blob leaks.
          URL.revokeObjectURL(url);
        },
        error: () => {
          this.downloadingId = 0;
          this.downloadError = 'That document could not be downloaded.';
        }
      });
  }

  private fileNameFrom(header: string | null): string | null {
    if (!header) {
      return null;
    }

    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
    return match ? decodeURIComponent(match[1]) : null;
  }

  fileLabel(file: any): string {
    const description = String(file?.description ?? '').trim();

    if (description) {
      return description;
    }

    const path = String(file?.relativePath ?? file?.absolutePath ?? '').trim();
    const name = path.split('/').pop() ?? '';

    return name || 'Document';
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());

    if (Number.isNaN(date.getTime())) {
      return 'Not set';
    }

    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  formatMoney(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
      return 'Not stated';
    }

    return `LKR ${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }

  applyStatus(): void {
    if (!this.application || this.isSaving || !this.selectedStatus) {
      return;
    }

    if (this.isNoteRequired && !this.note.trim()) {
      this.actionError = 'A reason is required when rejecting an application.';
      return;
    }

    this.isSaving = true;
    this.actionError = '';
    this.notice = '';

    this.rentalApplicationService
      .updateApplicationStatus(this.application.applicationId, this.selectedStatus, this.note.trim() || undefined)
      .subscribe({
        next: (response) => {
          this.isSaving = false;
          this.application = response?.responseBody?.content ?? this.application;
          this.selectedStatus = this.application?.allowedNextStatuses?.[0] ?? '';
          this.note = '';
          this.notice = `Application moved to ${this.application?.statusName}. The applicant has been notified.`;
        },
        error: (error) => {
          this.isSaving = false;
          this.actionError = String(
            error?.error?.responseBody?.description
            ?? error?.error?.message
            ?? 'Could not update this application.'
          ).trim();
        }
      });
  }
}
