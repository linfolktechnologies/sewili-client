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
  }

  get notifications(): AppNotification[] {
    return this.notificationService.items();
  }

  get unreadCount(): number {
    return this.notificationService.unreadCount();
  }


  iconFor(item: AppNotification): string {
    if (item.type?.includes('advert-moderated')) return 'mdi-close-octagon-outline';
    if (item.type?.includes('application-submitted')) return 'mdi-file-document-outline';
    if (item.type?.includes('advert-submitted')) return 'mdi-clipboard-check-outline';
    if (item.type?.includes('order-paid')) return 'mdi-camera-outline';
    return 'mdi-bell-outline';
  }

  /** Drives the existing icon colours: rejection, message or system. */
  toneFor(item: AppNotification): string {
    if (item.type?.includes('advert-moderated')) return 'rejection';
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
