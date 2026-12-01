import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { MediaWorkItem, MediaWorkScope, MediaWorkService } from './media-work.service';

/**
 * A videographer's 360 and video jobs, in their account on the website.
 *
 * The admin console had this; a videographer signed in to sewili.com had no
 * way to reach their jobs at all. Each one opens its advert, where the video
 * and tour links are the only things they can change.
 */
@Component({
  selector: 'app-media-work-list',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './media-work-list.component.html'
})
export class MediaWorkListComponent implements OnInit {
  readonly scopes: { value: MediaWorkScope; key: string }[] = [
    { value: 'open', key: 'mediaWork.toDo' },
    { value: 'done', key: 'mediaWork.done' },
    { value: 'all', key: 'mediaWork.all' }
  ];

  scope: MediaWorkScope = 'open';
  items: MediaWorkItem[] = [];
  loading = false;
  failed = false;

  constructor(private work: MediaWorkService, private router: Router) { }

  /** The agency dashboard and the personal account both mount these pages. */
  get base(): string {
    return this.router.url.startsWith('/agent') ? '/agent/media-work' : '/user-profile/media-work';
  }

  ngOnInit(): void {
    this.load();
  }

  setScope(scope: MediaWorkScope): void {
    if (scope !== this.scope) {
      this.scope = scope;
      this.load();
    }
  }

  load(): void {
    this.loading = true;
    this.failed = false;

    this.work.list(this.scope).subscribe({
      next: (items) => {
        this.loading = false;
        this.items = items;
      },
      error: () => {
        this.loading = false;
        this.items = [];
        this.failed = true;
      }
    });
  }

  isTour(item: MediaWorkItem): boolean {
    return MediaWorkService.isTour(item.requestType);
  }

  statusKey(status: string): string {
    const known = ['pending', 'confirmed', 'captured', 'published', 'cancelled'];
    const value = (status || '').toLowerCase();
    return known.includes(value) ? `mediaWork.status.${value}` : 'mediaWork.status.confirmed';
  }

  statusClass(status: string): string {
    switch ((status || '').toLowerCase()) {
      case 'published': return 'bg-emerald-50 text-emerald-700';
      case 'cancelled': return 'bg-red-50 text-red-700';
      case 'pending': return 'bg-amber-50 text-amber-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  }

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.display = 'none';
  }
}
