import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { ChatMessage, MessageService } from '../../../shared/services/message.service';
import { NotificationService } from '../../../shared/services/notification.service';
import { AdvertService } from '../advert.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { UserPlanService } from '../../user-plan/user-plan.service';
import { advertRoute } from '../../../shared/routing/advert-link';

/** A message on screen: either a stored one, or one still on its way. */
interface Bubble {
  key: string;
  text: string;
  mine: boolean;
  at: string;
  isDeleted: boolean;

  /** Queued locally and not yet confirmed by the server. */
  pending: boolean;
}

/**
 * Writing to whoever listed a property, about that property.
 *
 * Its own page rather than a corner of the profile area: a conversation that
 * started from a listing is about the listing, and the two only make sense
 * together - so the advert heads the page, the exchange runs beneath it, and
 * the box to write in sits at the bottom where the thread ends.
 *
 * Sending is queued, which is the thing this page has to hide well. The API
 * accepts a message and returns before the row exists - it is written by a
 * consumer a second or two later - and no notification is raised for the
 * sender, only the recipient. So the sender has no signal of their own to wait
 * for: without the optimistic bubble and the reconcile below, pressing send
 * looked like it did nothing at all.
 */
@Component({
  selector: 'app-advert-message',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, TranslatePipe],
  templateUrl: './advert-message.component.html',
  styleUrl: './advert-message.component.scss'
})
export class AdvertMessageComponent implements OnInit, OnDestroy {
  /**
   * The advert's own address, for the template.
   *
   * Exposed as a member because a template can only reach what the class
   * exposes - and it is the shared helper rather than a copy, so this page
   * cannot drift back to linking by row id on its own.
   */
  readonly advertRoute = advertRoute;
  private readonly adverts = inject(AdvertService);
  private readonly messages = inject(MessageService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly userPlans = inject(UserPlanService);
  private readonly destroy$ = new Subject<void>();

  @ViewChild('stream') private streamRef?: ElementRef<HTMLElement>;

  advertId = 0;
  advert: AdvertHeader | null = null;

  /** Named by the caller when known. Otherwise the poster. */
  withUserId = 0;

  sellerId = 0;
  sellerName = '';
  sellerImage = '';
  sellerAgency = '';

  /** Stored messages, plus any of ours still in flight. */
  bubbles: Bubble[] = [];

  draft = '';

  /**
   * Whether this account may send. Null until the answer arrives, so the
   * composer is not swapped for a paywall on every page load while we ask -
   * a box that flickers into a lock and back is worse than one that appears a
   * moment late.
   */
  canMessage: boolean | null = null;

  /**
   * This page, for the round trip through the paywall and Stripe. Built from
   * the advert rather than read off the router, so it is the same address
   * whether they arrived from a listing or the inbox.
   */
  get currentPath(): string {
    return this.advertId > 0 ? `/advert/message/${this.advertId}` : '/messages';
  }

  isLoading = true;
  isSending = false;
  loadError = '';
  sendError = '';

  /**
   * Openers, because a blank box is the hardest thing to answer.
   *
   * The questions sellers are asked anyway - putting them one tap away gets a
   * useful first message instead of "hi", which is what an empty composer
   * tends to produce.
   */
  readonly prompts = [
    'Is this still available?',
    'Could I arrange a viewing?',
    'Is the price negotiable?',
    'What are the nearby amenities?'
  ];

  private lastSeenNotificationId = 0;
  private pendingBubbles: Bubble[] = [];
  private reconcileTimers: any[] = [];

  /**
   * A reply landing while this page is open belongs in it.
   *
   * Watches the notification stream the bell already holds open rather than
   * starting a second one, and reloads from the server instead of trusting the
   * preview: the notification says something arrived, the server says what.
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

    if (this.sellerId > 0) {
      this.refreshConversation();
    }
  });

  ngOnInit(): void {
    this.readMyIdentity();


    this.route.params.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.advertId = Number(params['id'] ?? 0) || 0;

      // Asked about this listing, because the answer depends on it: whoever
      // posted the advert may always reply about it, plan or no plan. Reading
      // the thread never depends on this; only the composer does.
      this.userPlans.getMessagingAccess(this.advertId)
        .pipe(takeUntil(this.destroy$))
        .subscribe((access) => (this.canMessage = access.canMessage));

      // Who the conversation is with, when the caller already knows.
      //
      // Arriving from the listing, it is whoever posted it. Arriving from the
      // inbox or a notification it is named, and it has to be - the owner of
      // an advert opening this page has several conversations about it, and
      // resolving "the other party" to the poster would resolve it to
      // themselves. That produced a thread keyed on their own id twice, which
      // is always empty: a reply appeared to vanish.
      this.withUserId = Number(this.route.snapshot.queryParamMap.get('with') ?? 0) || 0;

      this.loadAdvert();
    });
  }

  ngOnDestroy(): void {
    this.clearReconcile();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * The advert is the page's subject and the source of who to write to.
   *
   * Resolved here rather than taken from a query string: the recipient is a
   * fact about the listing, and a page that trusted the URL for it would let
   * anyone address anyone by editing the address bar.
   */
  private loadAdvert(): void {
    if (this.advertId <= 0) {
      this.isLoading = false;
      this.loadError = 'That listing could not be found.';
      return;
    }

    this.isLoading = true;
    this.loadError = '';

    this.adverts.getAdvertById(String(this.advertId))
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          this.isLoading = false;

          const ad = response?.responseBody?.content ?? null;

          if (!ad) {
            this.loadError = 'That listing could not be found.';
            return;
          }

          const property = ad.property ?? {};
          const address = property.address ?? property.addressBook ?? {};
          const poster = ad.postedUser ?? {};
          const agency = ad.agent ?? {};

          this.advert = {
            id: Number(ad.id ?? this.advertId),
            title: String(ad.title ?? property.name ?? 'Listing'),
            image: this.pickImage(ad),
            price: Number(ad.minimumPrice ?? 0),
            maxPrice: ad.maximumPrice == null ? null : Number(ad.maximumPrice),
            location: [address.street, address.cityName].filter(Boolean).join(', '),
            bedrooms: property.bedRooms ?? null,
            bathrooms: property.bathRooms ?? null,
            area: property.squareFeet ?? null,
            listingType: this.listingTypeOf(ad.advertType),
            closedAs: ad.closedAs ?? null
          };

          // Absolute first: the relative value is a storage key, and putting it
          // in a src resolves it against this route and 404s.
          const posterId = Number(poster.id ?? ad.userId ?? 0) || 0;

          // The named party wins. Only when nobody was named does the poster
          // stand in, which is the case of arriving straight from the listing.
          this.sellerId = this.withUserId > 0 ? this.withUserId : posterId;

          if (this.sellerId === posterId) {
            this.sellerName = [poster.firstName, poster.lastName].filter(Boolean).join(' ').trim()
              || String(poster.userName ?? 'the owner');
            this.sellerImage = String(poster.profileImage ?? poster.profileImageRelative ?? '').trim();
            this.sellerAgency = String(agency.title ?? agency.name ?? '').trim();
          } else {
            // Writing to somebody who enquired rather than to the poster. Their
            // name comes from the conversation list, which is where this page
            // was opened from.
            this.sellerName = 'Loading…';
            this.resolveCounterparty();
          }

          if (this.sellerId > 0) {
            this.refreshConversation();
            this.messages.markThreadRead(this.sellerId, this.advertId).pipe(takeUntil(this.destroy$)).subscribe();
          }
        },
        error: () => {
          this.isLoading = false;
          this.loadError = 'That listing could not be loaded.';
        }
      });
  }

  /**
   * Puts a name and a face to whoever is not the poster.
   *
   * Read from the conversation list rather than passed through the URL: a name
   * in a query string is a name anybody can change.
   */
  private resolveCounterparty(): void {
    this.messages.loadThreads().pipe(takeUntil(this.destroy$)).subscribe((rows) => {
      const thread = rows.find((row) =>
        row.withUserId === this.sellerId && row.advertId === this.advertId);

      this.sellerName = thread?.withName || 'This enquirer';
      this.sellerImage = String(thread?.withImage ?? '').trim();
      this.sellerAgency = '';
    });
  }

  private refreshConversation(): void {
    this.messages.loadThread(this.sellerId, this.advertId)
      .pipe(takeUntil(this.destroy$))
      .subscribe((rows) => {
        this.bubbles = this.merge(rows);
        this.scrollToLatest();
      });
  }

  /**
   * Stored messages, with any of ours still in flight kept on the end.
   *
   * A pending bubble is dropped as soon as the same text comes back from the
   * server, which is what turns "sending" into "sent" without the message
   * appearing twice for a moment in between.
   */
  private merge(stored: ChatMessage[]): Bubble[] {
    const confirmed: Bubble[] = stored.map((message) => ({
      key: `m${message.id}`,
      text: message.messageText,

      // Whose side it belongs on, worked out from the conversation itself: a
      // thread has exactly two people in it, so anything the other one did not
      // write is ours.
      //
      // This used to compare against an id read out of localStorage, which is
      // not always there - and when it was missing every message in the thread
      // rendered as incoming and stacked down the left.
      mine: message.senderId !== this.sellerId,

      at: message.createdOn,
      isDeleted: message.isDeleted,
      pending: false
    }));

    this.pendingBubbles = this.pendingBubbles.filter((pending) =>
      !confirmed.some((row) => row.mine && row.text === pending.text));

    return [...confirmed, ...this.pendingBubbles];
  }

  send(): void {
    const text = this.draft.trim();

    if (text.length === 0 || this.sellerId <= 0 || this.isSending) {
      return;
    }

    this.isSending = true;
    this.sendError = '';

    // On screen immediately. The row is written by a consumer a moment later
    // and no notification comes back to the sender, so without this the page
    // sits unchanged after send and reads as broken.
    const optimistic: Bubble = {
      key: `p${Date.now()}`,
      text,
      mine: true,
      at: new Date().toISOString(),
      isDeleted: false,
      pending: true
    };

    this.pendingBubbles = [...this.pendingBubbles, optimistic];
    this.bubbles = [...this.bubbles, optimistic];
    this.draft = '';
    this.scrollToLatest();

    this.messages.send(this.sellerId, text, this.advertId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.isSending = false;
          this.reconcile();
        },
        error: (error) => {
          this.isSending = false;
          this.sendError = error?.error?.message || error?.message || 'That message could not be sent.';

          // Taken back off screen: it never reached the queue, so claiming it
          // was sent would be a lie the reader acts on.
          this.pendingBubbles = this.pendingBubbles.filter((row) => row.key !== optimistic.key);
          this.bubbles = this.bubbles.filter((row) => row.key !== optimistic.key);
          this.draft = text;
        }
      });
  }

  /**
   * Looks for the stored row over the next few seconds.
   *
   * The write goes outbox, then Kafka, then a consumer, so how long it takes is
   * not something this page can know. Spaced attempts rather than one, and they
   * stop as soon as nothing is pending.
   */
  private reconcile(): void {
    this.clearReconcile();

    [1000, 2500, 5000, 9000].forEach((delay) => {
      this.reconcileTimers.push(setTimeout(() => {
        if (this.pendingBubbles.length === 0) {
          this.clearReconcile();
          return;
        }

        this.refreshConversation();
      }, delay));
    });
  }

  private clearReconcile(): void {
    this.reconcileTimers.forEach((handle) => clearTimeout(handle));
    this.reconcileTimers = [];
  }

  usePrompt(prompt: string): void {
    this.draft = prompt;
  }

  /** Our own picture, for the bubbles on our side. Initials when there is none. */
  myImage = '';
  myInitial = 'Y';

  trackByBubble = (_: number, row: Bubble) => row.key;

  private scrollToLatest(): void {
    setTimeout(() => {
      const element = this.streamRef?.nativeElement;

      if (element) {
        element.scrollTop = element.scrollHeight;
      }
    });
  }

  private listingTypeOf(advertType: any): string {
    const type = Number(advertType ?? 0);

    if (type === 1) return 'For rent';
    if (type === 4) return 'Rental auction';
    if (type === 2) return 'Auction';

    return 'For sale';
  }

  private pickImage(ad: any): string {
    const files = Array.isArray(ad?.files) ? ad.files : [];
    const fromFiles = files.find((f: any) => f?.absolutePath)?.absolutePath;

    return String(fromFiles ?? ad?.coverImage ?? '').trim();
  }

  /**
   * What to draw on our own bubbles.
   *
   * Best effort and never required: the thread reads correctly on initials
   * alone, so a missing picture costs nothing.
   */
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

}

/** Just enough of the advert to head the page with. */
interface AdvertHeader {
  id: number;
  title: string;
  image: string;
  price: number;
  maxPrice: number | null;
  location: string;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  listingType: string;
  closedAs: string | null;
}
