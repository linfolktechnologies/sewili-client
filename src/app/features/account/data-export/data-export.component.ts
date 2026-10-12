import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { formatSiteDateTime } from '../../../shared/common/site-time';
import { readableSize } from '../../../shared/common/file-download';
import { AccountService, StoredExport } from '../account.service';

/**
 * "Download my data", in settings and on the deactivated-account page.
 *
 * The export is built on the server and kept for three days, then deleted by
 * the file cleaner. The page says so every time it shows one, with the date,
 * so nobody is surprised to find it gone - and making a new one is always a
 * button away.
 */
@Component({
  selector: 'app-data-export',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './data-export.component.html',
  styleUrl: './data-export.component.scss'
})
export class DataExportComponent implements OnInit {
  private readonly account = inject(AccountService);
  private readonly i18n = inject(I18nService);
  private readonly toastr = inject(ToastrService);

  /** "row" beside the other settings rows; "stack" under the buttons of a card. */
  @Input() layout: 'row' | 'stack' = 'row';

  current: StoredExport | null = null;
  isPreparing = false;
  isDownloading = false;
  error = '';

  ngOnInit(): void {
    this.account.latestExport().subscribe((item) => {
      // Not over one made while this was loading.
      if (!this.current) {
        this.current = item && this.isLive(item) ? item : null;
      }
    });
  }

  get created(): string {
    return formatSiteDateTime(this.current?.createdOn, this.i18n.current());
  }

  get expires(): string {
    return formatSiteDateTime(this.current?.expiresOn, this.i18n.current());
  }

  get size(): string {
    return readableSize(this.current?.sizeBytes);
  }

  /** Builds a new one, then saves it straight away - what pressing the button always did. */
  prepare(): void {
    if (this.isPreparing || this.isDownloading) {
      return;
    }

    this.isPreparing = true;
    this.error = '';

    this.account.prepareExport().subscribe({
      next: (item) => {
        this.isPreparing = false;
        this.current = item;
        this.toastr.success(this.i18n.t('account.export.readyToast'));
        this.download();
      },
      error: async (error) => {
        this.isPreparing = false;
        this.error = (await this.account.exportErrorMessage(error)) || error?.message || this.i18n.t('account.export.failed');
      }
    });
  }

  download(): void {
    const item = this.current;

    if (!item || this.isDownloading) {
      return;
    }

    if (!this.isLive(item)) {
      this.current = null;
      this.error = this.i18n.t('account.export.expired');
      return;
    }

    this.isDownloading = true;
    this.error = '';

    this.account.downloadStoredExport(item).subscribe({
      next: () => {
        this.isDownloading = false;
        this.toastr.success(this.i18n.t('account.export.done'));
      },
      error: async (error) => {
        this.isDownloading = false;
        this.error = (await this.account.exportErrorMessage(error)) || this.i18n.t('account.export.failed');
      }
    });
  }

  private isLive(item: StoredExport): boolean {
    return new Date(item.expiresOn).getTime() > Date.now();
  }
}
