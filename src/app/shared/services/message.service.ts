import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { NotificationService } from './notification.service';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/** One conversation, as the inbox lists it. */
export interface MessageThread {
  conversationKey: string;
  withUserId: number;
  withName: string;
  withImage: string | null;
  lastMessage: string;
  lastFromMe: boolean;

  /** The listing the conversation is about, and what it is called. */
  advertId: number | null;
  advertTitle: string | null;
  advertImage: string | null;
  unreadCount: number;
  lastAt: string;
}

/** One message inside a conversation. */
export interface ChatMessage {
  id: number;
  senderId: number;
  receiverId: number;
  messageText: string;
  isDeleted: boolean;
  advertId: number | null;
  isRead: boolean;
  createdOn: string;
}

/** What sending answers with: the stored message, when the API says what it is. */
export interface SentMessage {
  message: ChatMessage | null;
}

/**
 * Messages between people.
 *
 * Sending stores the message and returns it; telling the recipient is queued,
 * and a consumer raises the notification. The recipient's thread is refreshed
 * off the back of that notification, which is also what lights the icon in the
 * navigation bar - one signal, so the badge and the open conversation can never
 * disagree about what has arrived.
 */
@Injectable({ providedIn: 'root' })
export class MessageService {
  private readonly http = inject(HttpClient);
  private readonly notifications = inject(NotificationService);
  private readonly baseUrl = environment.notificationUrl + 'messages/';

  readonly threads = signal<MessageThread[]>([]);
  readonly unreadCount = signal(0);
  readonly hasUnread = computed(() => this.unreadCount() > 0);
  private readonly session = inject(SessionRefreshService);

  /** The newest notification already accounted for, so one arrival counts once. */
  private lastSeenNotificationId = 0;

  constructor() {
    // The badge rides on the notification stream rather than opening a second
    // one. Every message raises a notification anyway - that is what lights the
    // bell - so watching the same signal keeps the two counts from disagreeing
    // and costs no extra connection.
    effect(() => {
      const items = this.notifications.messageItems();
      const fresh = items.filter(item => item.id > this.lastSeenNotificationId);

      if (items.length > 0) {
        this.lastSeenNotificationId = Math.max(this.lastSeenNotificationId, items[0].id);
      }

      if (fresh.length === 0) {
        return;
      }

      // Asked for rather than incremented: the arrival is the trigger, the
      // server is the authority. Another tab may already have read it.
      this.refreshUnreadCount().subscribe();
      this.loadThreads().subscribe();
    });
  }

  /**
   * How many conversations are waiting.
   *
   * Read from the server rather than counted from the loaded threads: the inbox
   * shows a page of them and the badge has to speak for all of them.
   */
  refreshUnreadCount(): Observable<number> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    if (!this.session.looksSignedIn()) {
      this.unreadCount.set(0);
      return of(0);
    }

    // The navbar badge: a background lookup, so a 401 here keeps the last
    // count rather than signing the tab out.
    return this.http.get<any>(this.baseUrl + 'unreadCount', {
      withCredentials: true,
      headers: { 'x-optional-auth': '1' }
    }).pipe(
      map((response) => Number(response?.unread ?? 0)),
      tap((count) => this.unreadCount.set(count)),
      catchError(() => of(this.unreadCount()))
    );
  }

  loadThreads(): Observable<MessageThread[]> {
    return this.http.get<any>(this.baseUrl + 'threads', { withCredentials: true }).pipe(
      map((response) => (response?.items ?? []) as MessageThread[]),
      tap((items) => this.threads.set(items)),
      catchError(() => of([] as MessageThread[]))
    );
  }

  /**
   * One conversation: one listing, two people.
   *
   * The advert is part of the identity, not a filter. The same two people
   * enquiring about two properties are having two conversations, and leaving it
   * out merged them into one thread where neither could tell which house a
   * question was about.
   */
  loadThread(withUserId: number, advertId?: number | null): Observable<ChatMessage[]> {
    return this.http
      .get<any>(this.baseUrl + 'thread', {
        params: {
          withUserId: String(withUserId),
          advertId: String(advertId ?? 0)
        },
        withCredentials: true
      })
      .pipe(
        map((response) => (response?.items ?? []) as ChatMessage[]),
        catchError(() => of([] as ChatMessage[]))
      );
  }

  /**
   * Sends a message. Errors are not swallowed: somebody pressed send and is
   * watching for it to land.
   *
   * The API stores the row before it answers and returns it, so the caller can
   * put the real message in place of its optimistic one at once. An API from
   * before that answers with nothing but "accepted"; then `message` is null and
   * the caller has to find the row in the thread itself.
   */
  send(receiverId: number, messageText: string, advertId?: number | null): Observable<SentMessage> {
    return this.http.post<any>(
      this.baseUrl + 'send',
      { ReceiverId: receiverId, MessageText: messageText, AdvertId: advertId ?? null },
      { withCredentials: true }
    ).pipe(
      map((response) => {
        const stored = response?.message;

        return { message: stored && Number(stored.id) > 0 ? (stored as ChatMessage) : null };
      })
    );
  }

  markThreadRead(withUserId: number, advertId?: number | null): Observable<unknown> {
    return this.http
      .post<any>(
        this.baseUrl + 'markRead',
        { WithUserId: withUserId, AdvertId: advertId ?? 0 },
        { withCredentials: true })
      .pipe(
        tap(() => this.refreshUnreadCount().subscribe()),
        catchError(() => of(null))
      );
  }

  /**
   * Whether a notification is about a message.
   *
   * The bell carries every kind of event; the message icon only cares about
   * one, and matching on the topic keeps that decision in one place.
   */
  isMessageNotification(type: string | null | undefined): boolean {
    return String(type ?? '') === 'notify.message-sent.v1';
  }
}
