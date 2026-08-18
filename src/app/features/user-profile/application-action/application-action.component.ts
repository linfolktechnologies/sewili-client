import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RentalApplicationService } from '../../rental-application/rental-application.service';

/** Mirrors sewili.data.domain.Enums.ApplicationStatus. */
const STATUS_ORDER = ['None', 'Submitted', 'OnReview', 'Progressing', 'Rejected', 'Successful'];

@Component({
  selector: 'app-application-action',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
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
