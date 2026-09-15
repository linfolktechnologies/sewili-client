import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { firstValueFrom } from 'rxjs';
import { AdvertDraftService, AdvertDraftSummary } from '../../../shared/services/advert-draft.service';
import { PhotoSlotsService } from '../../../shared/services/photo-slots.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { I18nService } from '../../../shared/i18n/i18n.service';

/**
 * Unfinished ads: everything started in the wizard on this device and not
 * yet posted or saved.
 *
 * Read from the browser, not the server - drafts never leave the device until
 * they are submitted - so this page says as much, and says so again when the
 * browser will not keep them at all.
 */
@Component({
  selector: 'app-user-drafts',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-drafts.component.html'
})
export class UserDraftsComponent implements OnInit {
  readonly draftStore = inject(AdvertDraftService);
  private readonly router = inject(Router);
  private readonly dialog = inject(DialogService);
  private readonly photoSlots = inject(PhotoSlotsService);
  private readonly toastr = inject(ToastrService);
  private readonly i18n = inject(I18nService);

  loading = true;
  discardingIds = new Set<string>();

  private static readonly ADVERT_TYPE_FALLBACK: Record<number, string> = {
    1: 'Rental',
    2: 'Sell Auction',
    3: 'Sell Private',
    4: 'Rental Auction'
  };

  get drafts(): AdvertDraftSummary[] {
    return this.draftStore.unfinished();
  }

  /** Known to be refused, as opposed to not tried yet. */
  get storageUnavailable(): boolean {
    return this.draftStore.available() === false;
  }

  ngOnInit(): void {
    this.draftStore.refresh().finally(() => (this.loading = false));
  }

  advertTypeLabel(draft: AdvertDraftSummary): string {
    if (!draft.advertType) {
      return 'Ad type not chosen';
    }

    return this.i18n.label('AdvertType', draft.advertType)
      || UserDraftsComponent.ADVERT_TYPE_FALLBACK[draft.advertType]
      || 'Ad';
  }

  continueDraft(draft: AdvertDraftSummary): void {
    // The wizard checks whether a create draft was in fact posted before it
    // restores anything, so that answer comes from one place.
    this.router.navigate(['/property/add'], {
      queryParams: AdvertDraftService.wizardQueryParams(draft)
    });
  }

  async discard(draft: AdvertDraftSummary): Promise<void> {
    if (this.discardingIds.has(draft.id)) {
      return;
    }

    this.discardingIds.add(draft.id);

    try {
      const extraSlots = draft.mode === 'create' ? await this.paidSlotsFor(draft) : 0;

      // Slots bought before the ad exists belong to this draft's key, so they
      // go when it does. Said before the confirm, not after.
      const forfeit = extraSlots > 0
        ? ` You bought ${extraSlots} extra photo slots for this ad. They belong to this draft, so discarding it forfeits them.`
        : '';

      const confirmed = await this.dialog.confirm(
        `Discard "${draft.title || 'Untitled ad'}"? Everything you entered and the photos you added will be deleted from this device.${forfeit}`, {
        title: 'Discard unfinished ad',
        confirmText: 'Discard',
        cancelText: 'Keep it'
      });

      if (!confirmed) {
        return;
      }

      await this.draftStore.remove(draft.id);
      this.toastr.success('Unfinished ad discarded.');
    } finally {
      this.discardingIds.delete(draft.id);
    }
  }

  /**
   * How many paid slots a create draft holds.
   *
   * The server's answer when it gives one; the count saved with the draft when
   * it does not, so an unreachable server still gets the warning shown.
   */
  private async paidSlotsFor(draft: AdvertDraftSummary): Promise<number> {
    try {
      const entitlement = await firstValueFrom(this.photoSlots.getEntitlement({ submissionKey: draft.id }));

      if (entitlement) {
        return entitlement.packsBought > 0 ? entitlement.paidSlots || entitlement.packsBought * entitlement.slotsPerPack : 0;
      }
    } catch {
      // Fall through to the saved count.
    }

    return draft.paidPacks * PhotoSlotsService.SLOTS_PER_PACK;
  }
}
