import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AppNotification, NotificationService } from '../../../shared/services/notification.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-user-notifications',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-notifications.component.html',
  styleUrl: './user-notifications.component.scss'
})
export class UserNotificationsComponent implements OnInit {
  constructor(
    private notificationService: NotificationService,
    private router: Router
  ) { }

  ngOnInit(): void {
    // Safe to call repeatedly: the service ignores a second start while a
    // stream is already open.
    this.notificationService.start();
    this.notificationService.refresh();

    // Opening this page is the clearest case of having seen them. Marking here
    // rather than in refresh(): refresh also runs on every page load from the
    // navbar, which would clear the badge for somebody who never looked.
    this.notificationService.markViewed();
  }

  get notifications(): AppNotification[] {
    return this.notificationService.items();
  }

  get unreadCount(): number {
    return this.notificationService.unreadCount();
  }

  /** Arrivals not yet looked at. What the bell's badge counts. */
  get unviewedCount(): number {
    return this.notificationService.unviewedCount();
  }


  /** An approval and a rejection share one topic; the link is what separates them. */
  isRejection(item: AppNotification): boolean {
    return !!item.type?.includes('advert-moderated')
      && !item.link?.startsWith('/advert/details/');
  }

  iconFor(item: AppNotification): string {
    if (this.isRejection(item)) return 'mdi-close-octagon-outline';
    if (item.type?.includes('advert-moderated')) return 'mdi-check-circle-outline';
    if (item.type?.includes('application-submitted')) return 'mdi-file-document-outline';
    if (item.type?.includes('advert-submitted')) return 'mdi-clipboard-check-outline';
    if (item.type?.includes('advert-media-attached')) return 'mdi-video-check-outline';
    if (item.type?.includes('order-paid')) return 'mdi-camera-outline';
    if (item.type?.includes('favourite-advert-closed')) return 'mdi-heart-off-outline';
    return 'mdi-bell-outline';
  }

  /** Drives the existing icon colours: rejection, message or system. */
  toneFor(item: AppNotification): string {
    if (this.isRejection(item)) return 'rejection';
    if (item.type?.includes('application-submitted')) return 'message';
    return 'system';
  }

  timeAgo(value: string): string {
    const then = new Date(value).getTime();

    if (!Number.isFinite(then)) {
      return '';
    }

    const minutes = Math.max(0, Math.floor((Date.now() - then) / 60000));

    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    return `${Math.floor(hours / 24)}d ago`;
  }

  /** Same destination rule as the navbar pane, so the two never disagree. */
  open(item: AppNotification): void {
    this.notificationService.markReadLocally(item);

    const target = this.notificationService.routeFor(item);
    this.router.navigate(target.path, { queryParams: target.queryParams });
  }

  markAllRead(): void {
    this.notificationService.markAllRead();
  }
}
