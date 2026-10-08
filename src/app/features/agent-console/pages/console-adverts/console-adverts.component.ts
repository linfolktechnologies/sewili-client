import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  TenantAdvert,
  TenantAdvertOwner,
  TenantAgentService,
  TenantContext
} from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { AgentAccessService } from '../../../user-profile/agent-dashboard/agent-access.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../../shared/i18n/i18n.service';
import { advertPath } from '../../../../shared/routing/advert-link';

/**
 * Every advert the agency has listed, and the decisions its administrators may
 * take on them.
 *
 * Whether a given advert can be decided here is not worked out in the browser:
 * the API sets CanDecide per row, because it depends on whether the agency is
 * verified and whether this caller holds approval rights - and getting that
 * wrong in the client would only mean offering a button the API refuses.
 */
@Component({
  selector: 'app-console-adverts',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './console-adverts.component.html'
})
export class ConsoleAdvertsComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);
  private readonly access = inject(AgentAccessService);
  private readonly i18n = inject(I18nService);

  context: TenantContext | null = null;
  adverts: TenantAdvert[] = [];

  isLoading = true;
  loadError = '';
  notice = '';

  /**
   * '' is everything. The rest are AdvertStatus names verbatim, because the API
   * parses them straight into the enum - a friendlier spelling here would just
   * be silently ignored and show everything.
   */
  filter = '';
  readonly filters = ['', 'PendingApproval', 'Approved', 'Published', 'Rejected'];

  /** The advert whose rejection reason is being typed. */
  rejectingId = 0;
  rejectReason = '';
  busyId = 0;

  ngOnInit(): void {
    this.tenant.getContext().subscribe({
      next: (context) => this.context = context,
      error: () => this.context = null
    });

    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.loadError = '';

    this.tenant.getAdverts(this.filter || undefined).subscribe({
      next: (adverts) => {
        this.isLoading = false;
        this.adverts = adverts;
      },
      error: (error) => {
        this.isLoading = false;
        this.adverts = [];
        this.loadError = error?.message || 'The adverts could not be loaded.';
      }
    });
  }

  setFilter(value: string): void {
    this.filter = value;
    this.load();
  }

  approve(advert: TenantAdvert): void {
    this.decide(advert, 'Approved');
  }

  /**
   * Takes the advert before reviewing it.
   *
   * The reply is the same card the list would have drawn, so the row is
   * replaced rather than reloaded - reloading the whole queue underneath
   * somebody who has just clicked is how the advert they were reading moves.
   */
  claim(advert: TenantAdvert): void {
    this.busyId = advert.advertId;
    this.loadError = '';

    this.tenant.claimAdvert(advert.advertId).subscribe({
      next: (updated) => {
        this.busyId = 0;
        this.replace(advert.advertId, updated);
      },
      error: (error) => {
        this.busyId = 0;

        // The API's own words: it knows whether the advert is somebody else's
        // to review, already held, or not theirs to touch at all.
        this.loadError = error?.message || 'That advert could not be claimed.';
      }
    });
  }

  /** Hands it back, so somebody else can pick it up before the hold lapses. */
  release(advert: TenantAdvert): void {
    this.busyId = advert.advertId;
    this.loadError = '';

    this.tenant.releaseAdvert(advert.advertId).subscribe({
      next: (updated) => {
        this.busyId = 0;
        this.rejectingId = 0;
        this.replace(advert.advertId, updated);
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || 'That advert could not be released.';
      }
    });
  }

  private replace(advertId: number, updated: TenantAdvert | null): void {
    if (!updated) {
      this.load();
      return;
    }

    this.adverts = this.adverts.map((a) => (a.advertId === advertId ? updated : a));
  }

  openReject(advert: TenantAdvert): void {
    this.rejectingId = advert.advertId;
    this.rejectReason = '';
  }

  confirmReject(advert: TenantAdvert): void {
    // Required, not optional. A rejection with no reason leaves the person who
    // wrote the advert with nothing to fix.
    if (!this.rejectReason.trim()) {
      this.loadError = 'Say why it is being rejected.';
      return;
    }

    this.decide(advert, 'Rejected', this.rejectReason.trim());
  }

  private decide(advert: TenantAdvert, action: 'Approved' | 'Rejected', reason?: string): void {
    this.busyId = advert.advertId;
    this.notice = '';
    this.loadError = '';

    this.tenant.decide(advert.advertId, action, reason).subscribe({
      next: () => {
        this.busyId = 0;
        this.rejectingId = 0;
        this.rejectReason = '';
        this.notice = action === 'Approved'
          ? `"${advert.title}" is now published.`
          : `"${advert.title}" was sent back.`;
        this.load();
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || 'The decision could not be saved.';
      }
    });
  }

  // ---------- moving a listing to another member ----------

  /**
   * Offered to administrators of the agency only. An approver reaches this
   * page too, but the owners and transfer endpoints are Tenant.Admin, and a
   * button that can only be refused is worse than none.
   */
  get canTransfer(): boolean {
    return this.access.status()?.isTenantAdmin === true;
  }

  /** The advert whose new owner is being picked, and who was picked. */
  transferringId = 0;
  transferTo = 0;

  /** Loaded the first time a transfer is opened, then kept for the page. */
  owners: TenantAdvertOwner[] | null = null;
  isLoadingOwners = false;

  openTransfer(advert: TenantAdvert): void {
    this.transferringId = advert.advertId;
    this.transferTo = 0;
    this.rejectingId = 0;
    this.loadError = '';
    this.notice = '';

    if (this.owners === null && !this.isLoadingOwners) {
      this.isLoadingOwners = true;

      this.tenant.getAdvertOwners().subscribe({
        next: (owners) => {
          this.isLoadingOwners = false;
          this.owners = owners;
        },
        error: (error) => {
          this.isLoadingOwners = false;
          this.loadError = error?.message || this.i18n.t('account.adverts.ownersFailed');
        }
      });
    }
  }

  /** Everyone the listing could go to - which is never the person who has it. */
  ownersFor(advert: TenantAdvert): TenantAdvertOwner[] {
    return (this.owners ?? []).filter((owner) =>
      owner.userId !== advert.ownerUserId && owner.isActive && !owner.isDeactivated);
  }

  confirmTransfer(advert: TenantAdvert): void {
    const target = (this.owners ?? []).find((owner) => owner.userId === Number(this.transferTo));

    if (!target) {
      return;
    }

    this.busyId = advert.advertId;
    this.loadError = '';
    this.notice = '';

    this.tenant.transferAdvert(advert.advertId, target.userId).subscribe({
      next: (moved) => {
        this.busyId = 0;
        this.transferringId = 0;
        this.transferTo = 0;

        // The row is refreshed in place rather than the list reloaded, for
        // the reason claim() gives. The reply comes from admin-api, whose row
        // need not carry every field advert-api's list does, so only what it
        // did send is laid over the row - and the new owner is written in
        // from the picker either way, since that is the part that changed.
        const sent = Object.fromEntries(
          Object.entries(moved ?? {}).filter(([, value]) => value !== undefined && value !== null)
        ) as Partial<TenantAdvert>;

        this.adverts = this.adverts.map((a) => a.advertId === advert.advertId
          ? {
              ...a,
              ownerUserId: target.userId,
              ownerName: target.name,
              ownerDeactivated: false,
              ...sent,
              advertId: a.advertId
            }
          : a);

        this.notice = this.i18n.t('account.adverts.transferred', { title: advert.title, name: target.name });
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || this.i18n.t('account.adverts.transferFailed');
      }
    });
  }

  /** The public page for an advert, so a decision can be made on what visitors see. */
  publicUrl(advert: TenantAdvert): string {
    return advertPath(advert);
  }

  statusTone(status: string): string {
    switch ((status || '').toLowerCase()) {
      case 'published': case 'approved': return 'ok';
      case 'pendingapproval': return 'warn';
      case 'rejected': return 'danger';
      default: return '';
    }
  }

  imageOf(advert: TenantAdvert): string {
    return advert.coverImage || 'assets/images/property/single/1.jpg';
  }
}
