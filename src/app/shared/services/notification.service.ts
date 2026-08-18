import { Injectable, NgZone, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  link?: string | null;
  entityType?: string | null;
  entityId?: number | null;
  isRead: boolean;
  createdOn: string;
}

/**
 * The signed in user's notifications, kept live over server sent events.
 *
 * EventSource cannot carry an Authorization header, so the stream relies on the
 * session cookie (withCredentials). That is the same thing every other call to
 * these APIs uses, so nothing extra is needed for it to authenticate.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly baseUrl = environment.userUrl + 'notifications/';

  /** Newest first. Components read these directly. */
  readonly items = signal<AppNotification[]>([]);
  readonly unreadCount = signal(0);
  readonly connected = signal(false);

  private source: EventSource | null = null;
  private retryHandle: any = null;

  /** Backs off on repeated failures rather than hammering a service that is down. */
  private retryDelayMs = 3000;

  /** Loads the existing list, then opens the live stream. */
  start(): void {
    if (!isPlatformBrowser(this.platformId) || this.source) {
      return;
    }

    this.refresh();
    this.connect();
  }

  stop(): void {
    this.source?.close();
    this.source = null;
    this.connected.set(false);

    if (this.retryHandle) {
      clearTimeout(this.retryHandle);
      this.retryHandle = null;
    }
  }

  ngOnDestroy(): void {
    this.stop();
  }

  refresh(): void {
    this.http
      .get<any>(this.baseUrl + 'list', { withCredentials: true })
      .pipe(map((response) => this.content(response)))
      .subscribe({
        next: (content) => {
          this.items.set(content?.items ?? []);
          this.unreadCount.set(content?.unreadCount ?? 0);
        },
        error: () => { }
      });
  }

  markRead(notificationId?: number): Observable<any> {
    return this.http.post<any>(
      this.baseUrl + 'markRead',
      { NotificationId: notificationId ?? 0 },
      { withCredentials: true }
    );
  }

  /** Marks one read locally and on the server, so the badge drops immediately. */
  markReadLocally(notification: AppNotification): void {
    if (notification.isRead) {
      return;
    }

    notification.isRead = true;
    this.items.set([...this.items()]);
    this.unreadCount.set(Math.max(0, this.unreadCount() - 1));

    this.markRead(notification.id).subscribe({ error: () => { } });
  }

  markAllRead(): void {
    this.items.set(this.items().map((item) => ({ ...item, isRead: true })));
    this.unreadCount.set(0);
    this.markRead().subscribe({ error: () => { } });
  }

  private connect(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      const source = new EventSource(this.baseUrl + 'stream', { withCredentials: true });
      this.source = source;

      source.addEventListener('notification', (event: MessageEvent) => {
        // EventSource callbacks land outside Angular, so signals set here would
        // not repaint until something else triggered change detection.
        this.zone.run(() => {
          try {
            const incoming = JSON.parse(event.data) as AppNotification;

            if (this.items().some((item) => item.id === incoming.id)) {
              return;
            }

            this.items.set([incoming, ...this.items()].slice(0, 50));

            if (!incoming.isRead) {
              this.unreadCount.set(this.unreadCount() + 1);
            }
          } catch { }
        });
      });

      source.addEventListener('unread', (event: MessageEvent) => {
        this.zone.run(() => {
          const parsed = Number(event.data);

          if (Number.isFinite(parsed)) {
            this.unreadCount.set(parsed);
          }
        });
      });

      source.onopen = () => this.zone.run(() => {
        this.connected.set(true);
        this.retryDelayMs = 3000;
      });

      source.onerror = () => {
        // The browser retries a dropped stream by itself, but a closed one is
        // ours to reopen.
        this.zone.run(() => this.connected.set(false));

        if (source.readyState === EventSource.CLOSED) {
          this.scheduleReconnect();
        }
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    this.source?.close();
    this.source = null;

    if (this.retryHandle) {
      return;
    }

    this.retryHandle = setTimeout(() => {
      this.retryHandle = null;
      this.connect();
    }, this.retryDelayMs);

    // Backs off to a minute so a long outage does not mean constant retries.
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 60000);
  }

  /**
   * Where clicking a notification should land.
   *
   * Derived from the notification's own type and entity rather than only the
   * stored link: the link is written by whichever service raised the event and
   * can point at the admin console, or be stale from an older release. The type
   * is the thing that never changes, so a rejection always reaches the rejection
   * screen.
   */
  routeFor(item: AppNotification): { path: any[]; queryParams: Record<string, string> } {
    const entityId = item.entityId ?? 0;

    if (item.type?.includes('advert-moderated') && entityId > 0) {
      return { path: ['/user-profile', 'listings', 'rejection', entityId], queryParams: {} };
    }

    // Applicants, not applications: this is someone applying to the user, not
    // the user applying to someone.
    // The owner goes straight to the review page for that one application.
    if (item.type?.includes('application-submitted')) {
      return entityId > 0
        ? { path: ['/user-profile', 'applicants', entityId], queryParams: {} }
        : { path: ['/user-profile', 'applicants'], queryParams: {} };
    }

    // The applicant's own status updates belong on their applications list.
    if (item.type?.includes('application-status-changed')) {
      return {
        path: ['/user-profile', 'applications'],
        queryParams: entityId > 0 ? { applicationId: String(entityId) } : {}
      };
    }

    if (item.type?.includes('order-paid') && entityId > 0) {
      return { path: ['/user-profile', 'orders'], queryParams: { orderId: String(entityId) } };
    }

    return this.parseLink(item.link);
  }

  /** Falls back to whatever link the API supplied, query string included. */
  private parseLink(link?: string | null): { path: any[]; queryParams: Record<string, string> } {
    const raw = (link || '').trim();

    if (!raw.startsWith('/')) {
      return { path: ['/user-profile', 'notifications'], queryParams: {} };
    }

    const [pathPart, queryPart] = raw.split('?');
    const segments = pathPart.split('/').filter(Boolean);
    const queryParams: Record<string, string> = {};

    for (const pair of (queryPart || '').split('&').filter(Boolean)) {
      const [key, value] = pair.split('=');

      if (key) {
        queryParams[decodeURIComponent(key)] = decodeURIComponent(value ?? '');
      }
    }

    return { path: ['/', ...segments], queryParams };
  }

  private content(response: any): any {
    return response?.responseBody?.content ?? response?.ResponseBody?.Content ?? response ?? null;
  }
}
