import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

export type SupportChatStatus = 'Waiting' | 'Active' | 'Closed' | 'Abandoned';

export interface SupportChatMessage {
  id: number;
  senderUserId: number;
  senderName: string;
  isFromStaff: boolean;
  isSystemMessage: boolean;
  body: string;
  createdOn: string;
  readOn: string | null;
}

export interface SupportChat {
  id: number;
  chatCode: string;

  /** Staff only, and only for the chat they were let into. Echoed back on every call. */
  accessToken: string | null;

  status: SupportChatStatus;
  statusName: string;
  subject: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  relatedEntityLabel: string | null;
  requesterUserId: number;
  requesterName: string | null;
  agentUserId: number | null;
  agentName: string | null;
  createdOn: string;
  claimedOn: string | null;
  closedOn: string | null;
  lastMessageOn: string | null;

  /**
   * What this viewer may do, as decided by the server. The page draws its
   * buttons from these rather than working the rules out a second time.
   */
  canPost: boolean;
  canClaim: boolean;
  canClose: boolean;
  viewerIsStaff: boolean;

  messages: SupportChatMessage[];
}

export interface SupportChatSummary {
  chatCode: string;
  accessToken: string;
  status: SupportChatStatus;
  statusName: string;
  subject: string | null;
  requesterName: string | null;
  agentName: string | null;
  createdOn: string;
  lastMessageOn: string | null;
  waitingMinutes: number;
}

/** One of the customer's own adverts, for the "which listing?" step. */
export interface SupportAdvertOption {
  id: number;
  title: string;
  coverImage: string;
  statusLabel: string;
}

/**
 * Support: the ticket queue and the live chat behind it.
 *
 * Both live under admin-api, which already owns the ticket table and its staff
 * screens. The routes are open to any signed-in account; who may see a given
 * conversation is decided per call by the server rather than by the route.
 */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.adminUrl}support/`;
  private readonly chatUrl = `${this.baseUrl}chat/`;

  /**
   * A 404 here is an answer, not a page to redirect to - a chat code that does
   * not exist should say so in place rather than throwing the reader onto the
   * 404 screen and losing what they had typed.
   */
  private readonly quiet = new HttpHeaders({ 'x-skip-404-redirect': '1' });

  // ---------- chat ----------

  startChat(payload: {
    subject?: string;
    message?: string;
    relatedEntityType?: string | null;
    relatedEntityId?: string | null;
    supportRequestId?: number | null;
  }): Observable<SupportChat> {
    return this.http
      .post<any>(`${this.chatUrl}start`, payload, { headers: this.quiet })
      .pipe(map((response) => this.content<SupportChat>(response)));
  }

  /**
   * One conversation. The token is the emailed half of a staff link and is
   * simply passed back; the customer never has one and never needs one.
   */
  getChat(chatCode: string, accessToken?: string | null): Observable<SupportChat> {
    let params = new HttpParams().set('chatCode', chatCode);

    if (accessToken) {
      params = params.set('accessToken', accessToken);
    }

    return this.http
      .get<any>(`${this.chatUrl}get`, { params, headers: this.quiet })
      .pipe(map((response) => this.content<SupportChat>(response)));
  }

  postMessage(chatCode: string, body: string, accessToken?: string | null): Observable<SupportChat> {
    return this.http
      .post<any>(`${this.chatUrl}message`, { chatCode, body, accessToken: accessToken || null },
        { headers: this.quiet })
      .pipe(map((response) => this.content<SupportChat>(response)));
  }

  claimChat(chatCode: string, accessToken?: string | null): Observable<SupportChat> {
    return this.http
      .post<any>(`${this.chatUrl}claim`, { chatCode, accessToken: accessToken || null },
        { headers: this.quiet })
      .pipe(map((response) => this.content<SupportChat>(response)));
  }

  closeChat(chatCode: string, accessToken?: string | null): Observable<SupportChat> {
    return this.http
      .post<any>(`${this.chatUrl}close`, { chatCode, accessToken: accessToken || null },
        { headers: this.quiet })
      .pipe(map((response) => this.content<SupportChat>(response)));
  }

  myChats(): Observable<SupportChatSummary[]> {
    return this.http
      .get<any>(`${this.chatUrl}mine`, { headers: this.quiet })
      .pipe(map((response) => this.content<SupportChatSummary[]>(response) ?? []));
  }

  /**
   * The live conversation, as a server-sent event stream.
   *
   * A URL rather than an object, because EventSource opens its own connection:
   * it cannot carry an Authorization header, which is exactly why this works -
   * the API reads the JWT from the `token` cookie, and `withCredentials` sends
   * it. Nothing else on the page needs changing for that.
   */
  streamUrl(chatCode: string, accessToken?: string | null): string {
    const query = accessToken
      ? `?chatCode=${encodeURIComponent(chatCode)}&accessToken=${encodeURIComponent(accessToken)}`
      : `?chatCode=${encodeURIComponent(chatCode)}`;

    return `${this.chatUrl}stream${query}`;
  }

  /** The staff queue. Refused for anyone not on support. */
  queue(includeClosed = false): Observable<SupportChatSummary[]> {
    const params = new HttpParams().set('includeClosed', String(includeClosed));

    return this.http
      .get<any>(`${this.chatUrl}queue`, { params, headers: this.quiet })
      .pipe(map((response) => this.content<SupportChatSummary[]>(response) ?? []));
  }

  // ---------- tickets ----------

  /** The dropdown contents for the ticket wizard - types, priorities. */
  ticketMeta(): Observable<any> {
    return this.http
      .get<any>(`${this.baseUrl}meta`, { headers: this.quiet })
      .pipe(map((response) => this.content<any>(response)));
  }

  raiseTicket(payload: {
    requestType: number | string;
    description: string;
    relatedEntityType?: string | null;
    relatedEntityId?: string | null;
    contactEmail?: string | null;
  }): Observable<any> {
    return this.http
      .post<any>(`${this.baseUrl}raise`, payload, { headers: this.quiet })
      .pipe(map((response) => this.content<any>(response)));
  }

  myTickets(): Observable<any[]> {
    return this.http
      .get<any>(`${this.baseUrl}mine`, { headers: this.quiet })
      .pipe(map((response) => this.content<any[]>(response) ?? []));
  }

  /** Every API here answers in the same envelope. */
  private content<T>(response: any): T {
    return (response?.responseBody?.content ?? response?.ResponseBody?.Content ?? response) as T;
  }
}
