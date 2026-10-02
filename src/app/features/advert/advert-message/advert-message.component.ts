import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { ChatMessage, MessageService } from '../../../shared/services/message.service';
import { NotificationService } from '../../../shared/services/notification.service';
import { AdvertService } from '../advert.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { UserPlanService } from '../../user-plan/user-plan.service';
import { advertRoute } from '../../../shared/routing/advert-link';

/** A message on screen: either a stored one, or one of ours still on its way. */
interface Bubble {
  key: string;
  text: string;
  mine: boolean;
  at: string;
  isDeleted: boolean;

  /** Ours, on screen, and not yet confirmed by the server. */
  pending: boolean;

  /** Ours, and the server refused it or could not be reached. */
  failed: boolean;
}

/**
 * One of ours, from the moment send is pressed until the server's copy is in
 * the thread.
 */
interface OutgoingMessage {
  key: string;
  text: string;
  at: string;

  /**
   * Where it is going, fixed when it was written. The page can move on to
   * another conversation while this is still queued, and it must not follow.
   */
  toUserId: number;
  advertId: number;

  /** The newest stored id when it was written; its row can only come after. */
  afterId: number;

  /**
   * queued - waiting its turn, so messages land in the order they were written.
   * sending - the request is out.
   * accepted - an older API took it without saying what it stored.
   * failed - refused or unreachable; kept on screen with a retry.
   */
  state: 'queued' | 'sending' | 'accepted' | 'failed';
}

/**
 * What the listing page already knows about who to write to.
 *
 * Handed over in navigation state rather than the address bar, so the
 * conversation can start loading at once instead of after the advert. Only
 * ever a head start: the advert, when it arrives, is still what decides.
 */
export interface MessageHandoff {
  advertId: number;
  userId: number;
  name: string;
  image: string;
  agency: string;
}

/**
 * Writing to whoever listed a property, about that property.
 *
 * Its own page rather than a corner of the profile area: a conversation that
 * started from a listing is about the listing, and the two only make sense
 * together - so the advert heads the page, the exchange runs beneath it, and
 * the box to write in sits at the bottom where the thread ends.
 *
 * Two things here have to be fast, and neither may wait on the network:
 *
 * Opening. The conversation is asked for as soon as the other party is known -
 * named in the address, or handed over by the listing page - in parallel with
 * the advert, not after it. The panel is on screen from the start with a
 * placeholder thread, never a "start the conversation" that is about to be
 * contradicted.
 *
 * Sending. A message is on screen the moment send is pressed. Messages go out
 * one at a time in the order they were written, however fast they are typed,
 * and each is replaced by the server's copy as soon as the request returns. An
 * older API that only says "accepted" is still handled: the thread is polled
 * until the row turns up.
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
  private readonly router = inject(Router);
  private readonly userPlans = inject(UserPlanService);
  private readonly destroy$ = new Subject<void>();

  /**
   * Read while the navigation that brought us here is still current. The
   * browser keeps history.state across a reload, so a refresh keeps it too.
   */
  private readonly handoff = this.readHandoff();

  @ViewChild('stream') private streamRef?: ElementRef<HTMLElement>;
  @ViewChild('composerInput') private composerRef?: ElementRef<HTMLInputElement>;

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

  /** The advert, which heads the page. */
  isLoading = true;

  /**
   * The conversation, until its first answer. Separate from the advert so the
   * thread can arrive first, and so an empty thread is not announced while it
   * is still being fetched.
   */
  threadLoading = true;

  loadError = '';
  sendError = '';

  /** True when any of ours could not be sent, for the retry. */
  get hasFailed(): boolean {
    return this.outgoing.some((row) => row.state === 'failed');
  }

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

  /** The thread as the server last gave it. */
  private stored: ChatMessage[] = [];

  /**
   * Ours that the send request returned but the thread has not shown yet.
   *
   * Kept until a thread that includes them arrives. A refresh asked for just
   * before the message was saved can answer just after - without this, the
   * message would vanish for a moment and come back.
   */
  private readonly confirmed = new Map<number, ChatMessage>();

  /** Ours, from send until the server's copy is in hand. */
  private outgoing: OutgoingMessage[] = [];

  /**
   * The bubble key each confirmed message was first drawn under. Reused for
   * the stored row so the bubble is updated in place rather than redrawn.
   */
  private readonly keyById = new Map<number, string>();

  private sending = false;
  private outgoingSeq = 0;
  private threadRequestSeq = 0;
  private threadAppliedSeq = 0;
  private reconcileTimers: any[] = [];
  private destroyed = false;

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
      this.resetConversation();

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

      // A head start. Named in the address, or handed over by the listing
      // page: either way the thread is asked for now, alongside the advert,
      // rather than a second or more later once the advert has said who
      // posted it.
      const handoff = this.handoff?.advertId === this.advertId ? this.handoff : null;
      const known = this.withUserId > 0 ? this.withUserId : handoff?.userId ?? 0;

      if (known > 0) {
        this.sellerId = known;
        this.nameFromWhatIsKnown(handoff);
        this.openConversation();
      }

      this.loadAdvert();
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearReconcile();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * The advert is the page's subject and the source of who to write to.
   *
   * Resolved here rather than taken from a query string: the recipient is a
   * fact about the listing, and a page that trusted the URL for it would let
   * anyone address anyone by editing the address bar. A head start taken from
   * the address or the listing page is corrected here if it was wrong.
   */
  private loadAdvert(): void {
    if (this.advertId <= 0) {
      this.isLoading = false;
      this.threadLoading = false;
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
            this.threadLoading = false;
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
          const counterparty = this.withUserId > 0 ? this.withUserId : posterId;

          if (counterparty !== this.sellerId) {
            // No head start, or a wrong one: this is the conversation to show.
            this.sellerId = counterparty;
            this.resetThread();

            if (this.sellerId > 0) {
              this.openConversation();
            }
          }

          if (this.sellerId <= 0) {
            this.threadLoading = false;
            return;
          }

          if (this.sellerId === posterId) {
            this.sellerName = [poster.firstName, poster.lastName].filter(Boolean).join(' ').trim()
              || String(poster.userName ?? 'the owner');
            this.sellerImage = String(poster.profileImage ?? poster.profileImageRelative ?? '').trim();
            this.sellerAgency = String(agency.title ?? agency.name ?? '').trim();
          } else if (!this.sellerName) {
            // Writing to somebody who enquired rather than to the poster. Their
            // name comes from the conversation list, which is where this page
            // was opened from.
            this.resolveCounterparty();
          }
        },
        error: () => {
          this.isLoading = false;
          this.threadLoading = false;
          this.loadError = 'That listing could not be loaded.';
        }
      });
  }

  /** The thread, and marking it read - the two things to do once we know who. */
  private openConversation(): void {
    this.refreshConversation();
    this.messages.markThreadRead(this.sellerId, this.advertId).pipe(takeUntil(this.destroy$)).subscribe();
  }

  /**
   * A name and a face before the advert arrives, from what is already in hand:
   * the listing page's handoff, or the inbox's list of conversations.
   */
  private nameFromWhatIsKnown(handoff: MessageHandoff | null): void {
    if (handoff && handoff.userId === this.sellerId) {
      this.sellerName = handoff.name;
      this.sellerImage = handoff.image;
      this.sellerAgency = handoff.agency;
      return;
    }

    const thread = this.messages.threads().find((row) =>
      row.withUserId === this.sellerId && row.advertId === this.advertId);

    if (thread) {
      this.sellerName = thread.withName;
      this.sellerImage = String(thread.withImage ?? '').trim();
      this.sellerAgency = '';
    }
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
    const withUserId = this.sellerId;
    const advertId = this.advertId;
    const seq = ++this.threadRequestSeq;

    this.messages.loadThread(withUserId, advertId)
      .pipe(takeUntil(this.destroy$))
      .subscribe((rows) => {
        // An answer for a conversation no longer on screen, or one overtaken
        // by a newer answer, would put the thread back as it was.
        if (withUserId !== this.sellerId || advertId !== this.advertId || seq < this.threadAppliedSeq) {
          return;
        }

        this.threadAppliedSeq = seq;

        const before = this.bubbles.length;
        const first = this.threadLoading;

        this.stored = rows;
        this.threadLoading = false;
        this.render();

        if (first || this.bubbles.length > before) {
          this.scrollToLatest();
        }
      });
  }

  /** A different advert or a different person: nothing on screen carries over. */
  private resetConversation(): void {
    this.advert = null;
    this.sellerId = 0;
    this.sellerName = '';
    this.sellerImage = '';
    this.sellerAgency = '';
    this.canMessage = null;
    this.sendError = '';
    this.resetThread();
  }

  private resetThread(): void {
    this.stored = [];
    this.confirmed.clear();
    this.threadLoading = true;
    this.clearReconcile();
    this.render();
  }

  /**
   * What is on screen: the stored thread, our confirmed messages it does not
   * show yet, then ours still on their way, in the order they were written.
   */
  private render(): void {
    const storedIds = new Set(this.stored.map((row) => row.id));

    this.confirmed.forEach((_, id) => {
      if (storedIds.has(id)) {
        this.confirmed.delete(id);
      }
    });

    // An older API said only "accepted". Its row is found by its text, after
    // the point it was written, and each stored row stands for one message -
    // so the same words sent twice are two bubbles, not one.
    this.outgoing = this.outgoing.filter((row) => {
      if (row.state !== 'accepted' || !this.isOnScreen(row)) {
        return true;
      }

      const match = this.stored.find((stored) =>
        stored.id > row.afterId
        && stored.senderId !== this.sellerId
        && stored.messageText === row.text
        && !this.keyById.has(stored.id));

      if (!match) {
        return true;
      }

      this.keyById.set(match.id, row.key);
      return false;
    });

    const rows = [...this.stored, ...this.confirmed.values()].sort((a, b) => a.id - b.id);

    this.bubbles = [
      ...rows.map((message) => this.toBubble(message)),
      ...this.outgoing.filter((row) => this.isOnScreen(row)).map((row) => ({
        key: row.key,
        text: row.text,
        mine: true,
        at: row.at,
        isDeleted: false,
        pending: row.state !== 'failed',
        failed: row.state === 'failed'
      }))
    ];
  }

  private toBubble(message: ChatMessage): Bubble {
    return {
      key: this.keyById.get(message.id) ?? `m${message.id}`,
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
      pending: false,
      failed: false
    };
  }

  /** Whether one of ours belongs to the conversation on screen. */
  private isOnScreen(row: OutgoingMessage): boolean {
    return row.toUserId === this.sellerId && row.advertId === this.advertId;
  }

  private newestId(): number {
    let newest = 0;

    this.stored.forEach((row) => (newest = Math.max(newest, row.id)));
    this.confirmed.forEach((_, id) => (newest = Math.max(newest, id)));

    return newest;
  }

  /**
   * On screen now; to the server in turn.
   *
   * Nothing waits for the previous message. Sending used to be refused while
   * one was in flight, so a second message typed during the first one's
   * round trip did nothing at all, and the first sat greyed out for as long as
   * the server took to store it.
   */
  send(): void {
    const text = this.draft.trim();

    if (text.length === 0 || this.sellerId <= 0) {
      return;
    }

    this.sendError = '';

    this.outgoing = [...this.outgoing, {
      key: `p${++this.outgoingSeq}`,
      text,
      at: new Date().toISOString(),
      toUserId: this.sellerId,
      advertId: this.advertId,
      afterId: this.newestId(),
      state: 'queued'
    }];

    this.draft = '';
    this.render();
    this.scrollToLatest();
    this.focusComposer();
    this.pump();
  }

  /**
   * Sends the oldest queued message, then the next.
   *
   * One at a time so they are stored in the order they were written. Not tied
   * to the page: a message somebody pressed send on is sent even if they
   * leave before it has gone.
   */
  private pump(): void {
    if (this.sending) {
      return;
    }

    const next = this.outgoing.find((row) => row.state === 'queued');

    if (!next) {
      return;
    }

    this.sending = true;
    next.state = 'sending';

    this.messages.send(next.toUserId, next.text, next.advertId).subscribe({
      next: ({ message }) => {
        this.sending = false;

        if (message) {
          // The server's copy, in place of ours - under the same key, so the
          // bubble stays where it is and only its tick changes.
          this.outgoing = this.outgoing.filter((row) => row !== next);

          if (this.isOnScreen(next)) {
            this.keyById.set(message.id, next.key);
            this.confirmed.set(message.id, message);
          }
        } else {
          next.state = 'accepted';
          this.reconcile();
        }

        this.render();
        this.pump();
      },
      error: (error) => {
        this.sending = false;

        // What was queued behind it stops too: sending those now would store
        // them ahead of this one, out of the order they were written in.
        this.outgoing.forEach((row) => {
          if (row === next || row.state === 'queued') {
            row.state = 'failed';
          }
        });

        this.sendError = error?.error?.message || error?.message || 'That message could not be sent.';
        this.render();
      }
    });
  }

  /** Sends again, in order, everything that could not be sent. */
  retryFailed(): void {
    this.sendError = '';
    this.outgoing.forEach((row) => {
      if (row.state === 'failed') {
        row.state = 'queued';
      }
    });

    this.render();
    this.pump();
  }

  /** Takes one that could not be sent off screen, for good. */
  discard(key: string): void {
    this.outgoing = this.outgoing.filter((row) => row.key !== key);

    if (!this.hasFailed) {
      this.sendError = '';
    }

    this.render();
  }

  /**
   * Looks for the stored row over the next while, for an API that does not
   * return it.
   *
   * The write goes outbox, then Kafka, then a consumer, so how long it takes is
   * not something this page can know. Spaced attempts rather than one, and they
   * stop as soon as nothing is waiting.
   */
  private reconcile(): void {
    this.clearReconcile();

    [1000, 2500, 5000, 9000, 15000, 25000].forEach((delay) => {
      this.reconcileTimers.push(setTimeout(() => {
        if (!this.outgoing.some((row) => row.state === 'accepted')) {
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
    this.focusComposer();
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

  /** Back to the box after sending, so the next message can just be typed. */
  private focusComposer(): void {
    setTimeout(() => {
      if (!this.destroyed) {
        this.composerRef?.nativeElement.focus();
      }
    });
  }

  private readHandoff(): MessageHandoff | null {
    const state: any = this.router.getCurrentNavigation()?.extras?.state
      ?? (typeof history !== 'undefined' ? history.state : null);
    const handoff = state?.messageTo;
    const advertId = Number(handoff?.advertId ?? 0) || 0;
    const userId = Number(handoff?.userId ?? 0) || 0;

    if (advertId <= 0 || userId <= 0) {
      return null;
    }

    return {
      advertId,
      userId,
      name: String(handoff.name ?? '').trim(),
      image: String(handoff.image ?? '').trim(),
      agency: String(handoff.agency ?? '').trim()
    };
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
