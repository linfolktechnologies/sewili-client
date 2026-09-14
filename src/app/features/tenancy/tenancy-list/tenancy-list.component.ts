import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TenancyService } from '../tenancy.service';

/**
 * Every tenancy this account is part of, from either side.
 *
 * One list rather than "my rentals" and "my properties". The row already says
 * which side you are on, and somebody who both rents a flat and lets out a
 * house should not have to remember which page a given tenancy is filed under.
 *
 * Rows are ordered by what is waiting on the reader, because that is the only
 * reason to open this page: a tenancy nobody has to do anything about is a
 * tenancy that is going fine.
 */
@Component({
  selector: 'app-tenancy-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './tenancy-list.component.html'
})
export class TenancyListComponent implements OnInit {
  private readonly tenancy = inject(TenancyService);

  rows: any[] = [];
  isLoading = false;
  loadError = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.loadError = '';

    this.tenancy.getMyAgreements().subscribe({
      next: (response) => {
        this.isLoading = false;

        const content = response?.responseBody?.content;
        const rows = Array.isArray(content) ? content : (content?.entities ?? []);

        this.rows = [...rows].sort(
          (a, b) => Number(b?.actionsWaiting ?? 0) - Number(a?.actionsWaiting ?? 0)
        );
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Your tenancies could not be loaded.'
        ).trim();
      }
    });
  }

  /** What the row's status means to whoever is reading it. */
  statusLabel(row: any): string {
    const status = String(row?.statusName || '').toLowerCase();
    const isTenant = !!row?.viewerIsTenant;

    if (status === 'draft') {
      return isTenant ? 'Landlord is preparing it' : 'Draft';
    }

    if (status === 'offeredtotenant') {
      return isTenant ? 'Waiting for your answer' : 'With the tenant';
    }

    if (status === 'tenantaccepted') return 'Accepted';
    if (status === 'tenantrejected') return 'Declined';
    if (status === 'awaitingconditionreport') return 'Condition report due';
    if (status === 'active') return 'Active';
    if (status === 'ended') return 'Ended';
    if (status === 'cancelled') return 'Cancelled';

    return row?.statusName ?? '';
  }

  statusClass(row: any): string {
    const status = String(row?.statusName || '').toLowerCase();

    if (status === 'active') return 'bg-green-50 text-green-700';
    if (status === 'ended' || status === 'cancelled' || status === 'tenantrejected') {
      return 'bg-slate-100 dark:bg-slate-800 text-slate-500';
    }

    return 'bg-blue-50 text-blue-700';
  }

  money(value: unknown): string {
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      return 'Not set';
    }

    return `LKR ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(parsed)}`;
  }

  /** dd/MM/yyyy, treating .NET's year-0001 "not set" as no value at all. */
  readable(value: unknown): string {
    const raw = String(value || '').trim();

    if (!raw) {
      return 'Not set';
    }

    const parsed = new Date(raw);

    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) {
      return 'Not set';
    }

    const day = String(parsed.getDate()).padStart(2, '0');
    const month = String(parsed.getMonth() + 1).padStart(2, '0');

    return `${day}/${month}/${parsed.getFullYear()}`;
  }
}
