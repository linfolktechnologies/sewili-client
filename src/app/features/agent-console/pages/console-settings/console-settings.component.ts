import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AgencyImageKind, AgencyImageService } from '../../agency-image.service';
import { TenantAgentProfile, TenantAgentService } from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';

/**
 * The agency's own details and branding.
 *
 * Four images, each with a job: the profile picture and cover that appear on
 * the agency's page and on its people's profiles, the logo stamped on every
 * advert the agency lists, and the watermark that replaces the platform's own
 * on images its staff upload.
 *
 * An image is uploaded as soon as it is chosen, but the profile is not saved
 * until the button is pressed - so a picked file shows in place immediately,
 * and nothing is committed by accident.
 */
@Component({
  selector: 'app-console-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './console-settings.component.html'
})
export class ConsoleSettingsComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);
  private readonly images = inject(AgencyImageService);

  profile: TenantAgentProfile | null = null;

  isLoading = true;
  isSaving = false;
  loadError = '';
  notice = '';

  /** Which image slot is mid-upload, so only that one shows a spinner. */
  uploading: AgencyImageKind | '' = '';
  uploadError = '';

  ngOnInit(): void {
    this.tenant.getProfile().subscribe({
      next: (profile) => {
        this.isLoading = false;
        this.profile = profile;

        if (!profile) {
          this.loadError = 'The agency profile could not be loaded.';
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = error?.message || 'The agency profile could not be loaded.';
      }
    });
  }

  choose(kind: AgencyImageKind, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    // Reset the input, or picking the same file twice after a failure is
    // silently ignored by the browser.
    input.value = '';

    if (!file || !this.profile) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      this.uploadError = 'That file is not an image.';
      return;
    }

    // Five megabytes. Above that the upload is slow enough that people assume
    // it has hung, and nothing here needs a file that large.
    if (file.size > 5 * 1024 * 1024) {
      this.uploadError = 'Images must be smaller than 5 MB.';
      return;
    }

    this.uploading = kind;
    this.uploadError = '';
    this.notice = '';

    this.images.upload(kind, this.profile.agentId, file).subscribe({
      next: (url) => {
        this.uploading = '';
        this.apply(kind, url);

        // Saved straight away. An image that shows on the page but vanishes on
        // reload because the form was never submitted is worse than no image.
        this.save(true);
      },
      error: (error) => {
        this.uploading = '';
        this.uploadError = error?.message || 'The image could not be uploaded.';
      }
    });
  }

  clear(kind: AgencyImageKind): void {
    this.apply(kind, null);
    this.save(true);
  }

  /**
   * Empty rather than null when there is no image: the value is bound straight
   * to an img src, which is typed as a string.
   */
  imageOf(kind: AgencyImageKind): string {
    if (!this.profile) {
      return '';
    }

    switch (kind) {
      case 'profile': return this.profile.profileImage ?? '';
      case 'cover': return this.profile.coverImage ?? '';
      case 'watermark': return this.profile.watermarkImage ?? '';
      case 'logo': return this.profile.logoImage ?? '';
    }
  }

  save(quiet = false): void {
    if (!this.profile) {
      return;
    }

    this.isSaving = true;
    this.loadError = '';

    if (!quiet) {
      this.notice = '';
    }

    this.tenant.saveProfile(this.profile).subscribe({
      next: (saved) => {
        this.isSaving = false;

        if (saved) {
          this.profile = saved;
        }

        this.notice = quiet ? 'Image saved.' : 'Your agency details were saved.';
      },
      error: (error) => {
        this.isSaving = false;
        this.loadError = error?.message || 'The changes could not be saved.';
      }
    });
  }

  private apply(kind: AgencyImageKind, url: string | null): void {
    if (!this.profile) {
      return;
    }

    switch (kind) {
      case 'profile': this.profile.profileImage = url; break;
      case 'cover': this.profile.coverImage = url; break;
      case 'watermark': this.profile.watermarkImage = url; break;
      case 'logo': this.profile.logoImage = url; break;
    }
  }
}
