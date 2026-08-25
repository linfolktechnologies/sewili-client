import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { ChatMessage, MessageService, MessageThread } from '../../../shared/services/message.service';
import { NotificationService } from '../../../shared/services/notification.service';
import { AuthLoginService } from '../../auth/auth.service';

/**
 * The messaging area.
 *
 * Conversations on the left, the open one on the right. Sending is queued
 * rather than written, so a sent message does not come back from the API - it
 * arrives a moment later on the notification stream, the same signal that
 * lights the icon in the navigation bar. That is why the composer clears
 * optimistically but the thread waits for the real row: what is on screen is
 * always what the server actually stored.
 */
@Component({
  selector: 'app-user-messages',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './user-messages.component.html',
  styleUrl: './user-messages.component.scss'
})
export class UserMessagesComponent implements OnInit, OnDestroy {
  private readonly messages = inject(MessageService);
  private readonly notifications = inject(NotificationService);
  private readonly auth = inject(AuthLoginService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy$ = new Subject<void>();

  threads: MessageThread[] = [];
  conversation: ChatMessage[] = [];

  activeUserId = 0;
  activeName = '';
  activeAdvertId: number | null = null;

  draft = '';
  isLoading = false;
  isSending = false;
  sendError = '';

  /** The last notification acted on, so one arrival refreshes once. */
  private lastSeenNotificationId = 0;

  /**
   * A message landing while this page is open should appear in it, not only on
   * the icon.
   *
   * Declared as a field so it runs in an injection context and is torn down
   * with the component. It watches the same stream the bell does rather than
   * opening a second one, and it reloads from the server rather than trusting
   * the notification's preview - the notification says something arrived, the
   * server says what.
   */
  private readonly arrivals = effect(() => {
    const items = this.notifications.messageItems();

    if (items.length === 0) {
      return;
    }

    const newest = items[0];

    if (newest.id <= this.lastSeenNotificationId) {
      return;
    }

    this.lastSeenNotificationId = newest.id;

    this.messages.loadThreads().pipe(takeUntil(this.destroy$)).subscribe((rows) => this.threads = rows);

    if (this.activeUserId > 0) {
      this.refreshConversation();
    }
  });

  ngOnInit(): void {
    this.readMyIdentity();

    // Opened from a listing: "Message me" carries who and about what.
    const params = this.route.snapshot.queryParamMap;
    const to = Number(params.get('to') ?? params.get('with') ?? 0);
    this.activeAdvertId = Number(params.get('advertId') ?? 0) || null;

    this.loadThreads(to > 0 ? to : undefined);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadThreads(openWith?: number): void {
    this.isLoading = true;

    this.messages.loadThreads().pipe(takeUntil(this.destroy$)).subscribe((rows) => {
      this.isLoading = false;
      this.threads = rows;

      // Opening a conversation that has no messages yet is normal - it is what
      // "Message me" on a listing does - so the thread list is not the only way
      // in.
      if (openWith && openWith > 0) {
        const existing = rows.find((row) => row.withUserId === openWith);
        this.open(openWith, existing?.withName ?? 'New conversation', existing?.withImage ?? null);
        return;
      }

      if (rows.length > 0) {
        this.open(rows[0].withUserId, rows[0].withName, rows[0].withImage);
      }
    });
  }

  open(withUserId: number, name: string, image: string | null = null): void {
    if (withUserId <= 0) {
      return;
    }

    this.activeUserId = withUserId;
    this.activeName = name;
    this.activeImage = String(image ?? this.threads.find(t => t.withUserId === withUserId)?.withImage ?? '').trim();
    this.sendError = '';

    this.refreshConversation();

    // Reading it is what clears it, on the server and then on the badge.
    this.messages.markThreadRead(withUserId).pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.threads = this.threads.map((row) =>
        row.withUserId === withUserId ? { ...row, unreadCount: 0 } : row);
    });
  }

  private refreshConversation(): void {
    this.messages.loadThread(this.activeUserId)
      .pipe(takeUntil(this.destroy$))
      .subscribe((rows) => this.conversation = rows);
  }

  send(): void {
    const text = this.draft.trim();

    if (text.length === 0 || this.activeUserId <= 0 || this.isSending) {
      return;
    }

    this.isSending = true;
    this.sendError = '';

    this.messages.send(this.activeUserId, text, this.activeAdvertId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.isSending = false;
          this.draft = '';

          // The row is written by the consumer, so it is not there yet. This
          // asks once in case it already landed; the stream covers the rest.
          setTimeout(() => this.refreshConversation(), 600);
        },
        error: (error) => {
          this.isSending = false;
          this.sendError = error?.error?.message || error?.message || 'That message could not be sent.';
        }
      });
  }

  /**
   * Whose side a message belongs on.
   *
   * Decided from the conversation rather than from an id in localStorage: a
   * thread has exactly two people in it, so anything the other one did not
   * write is ours. The stored id is not always there, and when it was missing
   * every message rendered as incoming and stacked down the left.
   */
  isMine(message: ChatMessage): boolean {
    return message.senderId !== this.activeUserId;
  }

  /** The other person's picture, for the bubbles on their side. */
  activeImage = '';

  /** Ours, best effort. The thread reads correctly on initials alone. */
  myImage = '';
  myInitial = 'Y';

  private readMyIdentity(): void {
    try {
      const raw = localStorage.getItem('authUser');
      const parsed = raw ? JSON.parse(raw) : null;
      const name = String(localStorage.getItem('fullName') ?? parsed?.firstName ?? '').trim();

      this.myImage = String(parsed?.profileImage ?? '').trim();
      this.myInitial = (name.charAt(0) || 'Y').toUpperCase();
    } catch {
      this.myImage = '';
      this.myInitial = 'Y';
    }
  }

  trackByThread = (_: number, row: MessageThread) => row.withUserId;
  trackByMessage = (_: number, row: ChatMessage) => row.id;

}
