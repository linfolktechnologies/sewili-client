import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { MessageService, MessageThread } from '../../../shared/services/message.service';
import { NotificationService } from '../../../shared/services/notification.service';

/**
 * Every conversation, named by the property it is about.
 *
 * Its own page rather than a panel inside the profile area: messages here are
 * always about a listing, and the profile is where somebody manages their
 * account. The icon in the navigation bar lands on this, and opening a
 * conversation goes to the listing's own thread - so the property is on screen
 * for the whole exchange rather than being something both sides have to
 * remember.
 *
 * Titled by the advert, not the person. Somebody with three enquiries running
 * learns nothing from three rows all saying the same name; the address tells
 * them which is which.
 */
@Component({
  selector: 'app-advert-inbox',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent],
  templateUrl: './advert-inbox.component.html',
  styleUrl: './advert-inbox.component.scss'
})
export class AdvertInboxComponent implements OnInit, OnDestroy {
  private readonly messages = inject(MessageService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();

  threads: MessageThread[] = [];
  isLoading = true;

  private lastSeenNotificationId = 0;

  /** A message landing while the list is open reorders it. */
  private readonly arrivals = effect(() => {
    const items = this.notifications.messageItems();

    if (items.length === 0 || items[0].id <= this.lastSeenNotificationId) {
      return;
    }

    this.lastSeenNotificationId = items[0].id;
    this.load();
  });

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private load(): void {
    this.messages.loadThreads().pipe(takeUntil(this.destroy$)).subscribe((rows) => {
      this.isLoading = false;
      this.threads = rows;
    });
  }

  /**
   * Opens the conversation with its property on screen.
   *
   * Every conversation started from a listing carries one. A handful from
   * before that was recorded do not, and there is no property page to show
   * them against - they are left in place rather than pointed at a dead link.
   */
  open(thread: MessageThread): void {
    if (!thread.advertId) {
      return;
    }

    // Named, because the owner of the advert has several conversations about
    // it and the page cannot work out which one from the listing alone.
    this.router.navigate(['/advert', 'message', thread.advertId], {
      queryParams: { with: thread.withUserId }
    });
  }

  /** Whether this row can be opened at all. */
  canOpen(thread: MessageThread): boolean {
    return !!thread.advertId;
  }

  /** The property, when the conversation records one. The person otherwise. */
  titleFor(thread: MessageThread): string {
    return String(thread.advertTitle ?? '').trim() || thread.withName;
  }

  trackByThread = (_: number, row: MessageThread) => row.conversationKey;
}
