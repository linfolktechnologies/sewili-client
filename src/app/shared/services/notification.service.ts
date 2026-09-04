import { Injectable, NgZone, OnDestroy, PLATFORM_ID, computed, inject, signal } from '@angular/core';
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

  /**
   * The person has seen it arrive. Weaker than {@link isRead}, which means they
   * clicked into it.
   */
  isViewed: boolean;
  createdOn: string;
}

/** The topic a message raises. Its own icon owns it; the bell ignores it. */
export const MESSAGE_NOTIFICATION_TYPE = 'notify.message-sent.v1';

function isMessage(item: AppNotification): boolean {
  return item.type === MESSAGE_NOTIFICATION_TYPE;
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

  // Moved out of user-api: notifications and messages are one service now,
  // because they are the same thing to the person receiving them.
  private readonly baseUrl = environment.notificationUrl + 'notifications/';

  /**
   * Which inbox this app is. The API files each notification against the
   * application the work belongs in, and only hands back that application's.
   *
   * Without it a superadmin signed in here saw the console's moderation queue
   * in their own bell - "New advert to review", linking to /adverts, a page
   * this app does not have.
   *
   * A query parameter rather than a header because the live feed is an
   * EventSource, and EventSource cannot set headers.
   */
  private readonly audience = 'client';

  /**
   * Everything the stream has delivered, newest first.
   *
   * The raw feed, including message notifications. Nothing draws this directly:
   * the bell reads {@link items} and the message icon reads
   * {@link messageItems}, so one arrival lands in exactly one place.
   */
  private readonly allItems = signal<AppNotification[]>([]);

  /**
   * What the bell shows: everything except messages.
   *
   * A message already has its own icon with its own count. Letting it raise the
   * bell as well meant one message lit two badges and appeared in two lists,
   * which reads as two things having happened.
   */
  readonly items = computed(() => this.allItems().filter((item) => !isMessage(item)));

  /** What the message icon reacts to. The other half of the same feed. */
  readonly messageItems = computed(() => this.allItems().filter(isMessage));

  /** Unread bell notifications. Messages are counted by the message icon. */
  readonly unreadCount = signal(0);

  /**
   * What the badge shows: arrivals the person has not looked at yet.
   *
   * Not {@link unreadCount}. Read only ever flipped when somebody clicked one
   * item, so anyone who opened the bell and acted on nothing kept that count
   * forever - one new arrival on top of fourteen already-seen rows showed as
   * fifteen, which is the whole complaint.
   */
  readonly unviewedCount = signal(0);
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
      .get<any>(this.baseUrl + 'list', {
        params: { audience: this.audience },
        withCredentials: true
      })
      .pipe(map((response) => this.content(response)))
      .subscribe({
        next: (content) => {
          this.allItems.set(content?.items ?? []);
          this.unreadCount.set(content?.unreadCount ?? 0);
          this.unviewedCount.set(content?.unviewedCount ?? 0);
        },
        error: () => { }
      });
  }

  /**
   * Reports that the person has now seen what is in the bell.
   *
   * Called when the pane or the notifications page opens, which is the moment
   * the arrivals stop being news. Read state is untouched: whether they opened
   * any of them is a separate question, and answering it here would either mark
   * everything handled because somebody glanced at a dropdown, or keep the
   * badge lit for anyone who reads their notifications without acting.
   *
   * The count drops locally first so the badge clears on the click rather than
   * on the round trip.
   */
  markViewed(): void {
    if (this.unviewedCount() === 0) {
      return;
    }

    this.allItems.set(this.allItems().map((item) => ({ ...item, isViewed: true })));
    this.unviewedCount.set(0);

    this.http
      .post<any>(
        this.baseUrl + 'markViewed',
        { Audience: this.audience },
        { withCredentials: true }
      )
      .subscribe({ error: () => { } });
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
    this.allItems.set([...this.allItems()]);
    this.unreadCount.set(Math.max(0, this.unreadCount() - 1));

    this.markRead(notification.id).subscribe({ error: () => { } });
  }

  markAllRead(): void {
    this.allItems.set(this.allItems().map((item) => ({ ...item, isRead: true })));
    this.unreadCount.set(0);
    this.markRead().subscribe({ error: () => { } });
  }

  private connect(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      const url = `${this.baseUrl}stream?audience=${encodeURIComponent(this.audience)}`;
      const source = new EventSource(url, { withCredentials: true });
      this.source = source;

      source.addEventListener('notification', (event: MessageEvent) => {
        // EventSource callbacks land outside Angular, so signals set here would
        // not repaint until something else triggered change detection.
        this.zone.run(() => {
          try {
            const incoming = JSON.parse(event.data) as AppNotification;

            if (this.allItems().some((item) => item.id === incoming.id)) {
              return;
            }

            this.allItems.set([incoming, ...this.allItems()].slice(0, 50));

            // The message icon counts its own. Bumping these too would show
            // the same arrival twice, in two places.
            if (!isMessage(incoming)) {
              if (!incoming.isRead) {
                this.unreadCount.set(this.unreadCount() + 1);
              }

              if (!incoming.isViewed) {
                this.unviewedCount.set(this.unviewedCount() + 1);
              }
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

      source.addEventListener('unviewed', (event: MessageEvent) => {
        this.zone.run(() => {
          const parsed = Number(event.data);

          if (Number.isFinite(parsed)) {
            this.unviewedCount.set(parsed);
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

    // One topic, two outcomes. Moderation now raises this for approvals as
    // well - before, approving an advert notified nobody at all - so the
    // destination cannot assume the decision went against the owner. An
    // approved listing goes to the listing; sending it to the rejection screen
    // would head the page with the reason it was turned down, for one that was
    // not.
    if (item.type?.includes('advert-moderated') && entityId > 0) {
      return item.link?.startsWith('/advert/details/')
        ? { path: ['/advert', 'details', entityId], queryParams: {} }
        : { path: ['/user-profile', 'listings', 'rejection', entityId], queryParams: {} };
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

    // A message goes to the conversation it belongs to, with the property on
    // screen. The link carries both halves - which listing, and who wrote -
    // because a notification row has only one entity id and this needs two.
    //
    // Rows from earlier releases point at the old profile inbox, so anything
    // that is not an advert thread falls back to the conversation list rather
    // than following a link that no longer goes anywhere useful.
    if (item.type === MESSAGE_NOTIFICATION_TYPE) {
      const parsed = this.parseLink(item.link);

      // parseLink returns ['/', ...segments], so the first real segment is [1].
      return parsed.path[1] === 'advert'
        ? parsed
        : { path: ['/messages'], queryParams: {} };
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
