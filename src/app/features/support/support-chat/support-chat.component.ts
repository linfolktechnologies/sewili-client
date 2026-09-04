import { CommonModule } from '@angular/common';
import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { SupportChat, SupportChatMessage, SupportService } from '../support.service';

/**
 * One support conversation, for whichever side is reading it.
 *
 * Both sides get the same screen. A support tool where the customer and the
 * agent see differently shaped transcripts is one where each ends up certain
 * the other said something else, and the difference between them is only ever
 * which buttons are offered - which the server decides and sends back.
 *
 * Kept current over server-sent events. One connection, held open, and the
 * server writes the whole conversation down it whenever anything changes.
 *
 * SSE rather than websockets because the traffic only ever goes one way: the
 * customer's own messages go up over ordinary POSTs, which already carry auth,
 * retry and error handling. It also reconnects by itself, which is most of what
 * a hand-rolled poll was there to imitate.
 *
 * The whole conversation arrives each time rather than a delta, so a dropped or
 * repeated event cannot leave the transcript wrong.
 */
@Component({
  selector: 'app-support-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './support-chat.component.html',
  styleUrl: './support-chat.component.scss'
})
export class SupportChatComponent implements OnInit, OnDestroy {
  @ViewChild('transcript') transcript?: ElementRef<HTMLElement>;

  chat: SupportChat | null = null;
  draft = '';

  isLoading = true;
  isSending = false;
  isClaiming = false;
  loadError = '';
  actionError = '';

  /** True while the stream is connected, so the header can say so. */
  isLive = false;

  private chatCode = '';
  private accessToken: string | null = null;
  private stream?: EventSource;

  /** Set while the reader is at the bottom, so an update does not yank them back. */
  private wasAtBottom = true;

  constructor(
    private route: ActivatedRoute,
    private support: SupportService,
    private zone: NgZone
  ) { }

  ngOnInit(): void {
    this.chatCode = String(this.route.snapshot.paramMap.get('code') ?? '').trim();

    // `k` is the emailed half of a staff link. Absent for the customer, whose
    // own conversation needs no key.
    this.accessToken = this.route.snapshot.queryParamMap.get('k');

    if (!this.chatCode) {
      this.isLoading = false;
      this.loadError = 'That conversation link is incomplete.';
      return;
    }

    this.load(true);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }

  // ---------- reading ----------

  /**
   * The first read goes over an ordinary request.
   *
   * It settles the two things the stream cannot report cleanly - whether this
   * person may see the conversation at all, and why not - and it means the page
   * has something to draw before the stream has said anything.
   */
  private load(first: boolean): void {
    this.support.getChat(this.chatCode, this.accessToken).subscribe({
      next: (chat) => {
        this.isLoading = false;
        this.applyChat(chat);

        if (first) {
          this.connect();
        }
      },
      error: (error) => {
        this.isLoading = false;

        if (first) {
          this.loadError = error?.message || 'This conversation could not be opened.';
        }
      }
    });
  }

  /**
   * Opens the stream.
   *
   * withCredentials sends the auth cookie the API reads; without it the
   * connection is anonymous and refused. EventSource handles its own retry, so
   * there is no reconnect loop here - only the flag that says whether it is
   * currently up.
   */
  private connect(): void {
    this.disconnect();

    if (!this.isOpen || typeof EventSource === 'undefined') {
      return;
    }

    const source = new EventSource(
      this.support.streamUrl(this.chatCode, this.accessToken),
      { withCredentials: true }
    );

    // EventSource fires outside Angular's zone, so every handler comes back in
    // deliberately. Without this the transcript updates in memory and the page
    // does not move.
    source.addEventListener('update', (event) => {
      this.zone.run(() => {
        try {
          this.isLive = true;
          this.applyChat(JSON.parse((event as MessageEvent).data));
        } catch {
          // A malformed frame is not worth tearing the connection down for;
          // the next one carries the whole conversation again.
        }
      });
    });

    // The server says this explicitly when it will not serve the stream -
    // a link that is not theirs, or a role taken away mid-conversation.
    source.addEventListener('denied', (event) => {
      this.zone.run(() => {
        this.disconnect();

        try {
          this.loadError = JSON.parse((event as MessageEvent).data)?.message
            || 'This conversation is no longer available.';
        } catch {
          this.loadError = 'This conversation is no longer available.';
        }
      });
    });

    source.onerror = () => {
      // Retrying is EventSource's own business. This only stops the header
      // claiming to be live while it is not.
      this.zone.run(() => { this.isLive = false; });
    };

    this.stream = source;
  }

  private disconnect(): void {
    this.stream?.close();
    this.stream = undefined;
    this.isLive = false;
  }

  private applyChat(chat: SupportChat): void {
    this.wasAtBottom = this.isScrolledToBottom();
    this.chat = chat;

    // Staff arriving from the queue rather than the email have no key in the
    // URL; the server hands one back so the next call carries it.
    if (chat.accessToken) {
      this.accessToken = chat.accessToken;
    }

    // Nothing more can happen in a closed conversation, so the connection is
    // let go rather than held open for a page that will never change.
    if (!this.isOpen) {
      this.disconnect();
    }

    // Only follow the conversation if they were already following it. Snapping
    // somebody back down while they are reading history is the single most
    // irritating thing a chat window does.
    if (this.wasAtBottom) {
      queueMicrotask(() => this.scrollToBottom());
    }
  }

  // ---------- writing ----------

  send(): void {
    const body = this.draft.trim();

    if (!body || this.isSending || !this.chat?.canPost) {
      return;
    }

    this.isSending = true;
    this.actionError = '';

    // Cleared now rather than on the response: the message is theirs, and
    // leaving it in the box while the request is in flight invites a second
    // press and a duplicate line.
    this.draft = '';

    this.support.postMessage(this.chatCode, body, this.accessToken).subscribe({
      next: (chat) => {
        this.isSending = false;
        this.wasAtBottom = true;
        this.applyChat(chat);
      },
      error: (error) => {
        this.isSending = false;
        this.actionError = error?.message || 'That message could not be sent.';

        // Handed back so nothing they typed is lost to a failed request.
        this.draft = body;
      }
    });
  }

  onKeydown(event: KeyboardEvent): void {
    // Enter sends, shift+enter breaks the line - what every chat box does, and
    // what fingers expect before they have read anything on the page.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  claim(): void {
    if (this.isClaiming || !this.chat?.canClaim) {
      return;
    }

    this.isClaiming = true;
    this.actionError = '';

    this.support.claimChat(this.chatCode, this.accessToken).subscribe({
      next: (chat) => {
        this.isClaiming = false;
        this.applyChat(chat);
      },
      error: (error) => {
        this.isClaiming = false;

        // Usually "somebody else is already handling this", which is worth
        // reading rather than a generic failure.
        this.actionError = error?.message || 'This conversation could not be picked up.';
        this.load(false);
      }
    });
  }

  close(): void {
    if (!this.chat?.canClose) {
      return;
    }

    this.support.closeChat(this.chatCode, this.accessToken).subscribe({
      next: (chat) => this.applyChat(chat),
      error: (error) => { this.actionError = error?.message || 'This conversation could not be closed.'; }
    });
  }

  // ---------- what the template asks ----------

  get isOpen(): boolean {
    return this.chat?.status === 'Waiting' || this.chat?.status === 'Active';
  }

  get isWaiting(): boolean {
    return this.chat?.status === 'Waiting';
  }

  /** Whose side of the transcript a line belongs on. */
  isMine(message: SupportChatMessage): boolean {
    if (!this.chat) {
      return false;
    }

    return this.chat.viewerIsStaff ? message.isFromStaff : !message.isFromStaff;
  }

  /** The other party's name, for the header. */
  get counterpartName(): string {
    if (!this.chat) {
      return '';
    }

    return this.chat.viewerIsStaff
      ? this.chat.requesterName || 'Customer'
      : this.chat.agentName || 'Support';
  }

  get statusLabel(): string {
    switch (this.chat?.status) {
      case 'Waiting': return 'Waiting for support';
      case 'Active': return `Talking to ${this.chat?.agentName || 'support'}`;
      case 'Closed': return 'Conversation closed';
      case 'Abandoned': return 'Closed without an answer';
      default: return '';
    }
  }

  trackMessage = (_: number, message: SupportChatMessage): number => message.id;

  private isScrolledToBottom(): boolean {
    const element = this.transcript?.nativeElement;

    if (!element) {
      return true;
    }

    // A little slack: "near the bottom" is what a reader means by being at it.
    return element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  }

  private scrollToBottom(): void {
    const element = this.transcript?.nativeElement;

    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }
}
