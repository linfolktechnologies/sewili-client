import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type AdvertDraftMode = 'create' | 'edit';

/**
 * One photo in a draft.
 *
 * New photos are kept as the compressed JPEG itself, so the draft survives a
 * closed tab. Photos already on the ad being edited are only referenced: they
 * live in storage already, and the edit either keeps them by id or drops them.
 */
export type AdvertDraftPhoto =
  | { key: string; kind: 'new'; blob: Blob; isCover: boolean }
  | { key: string; kind: 'existing'; fileId: number; url: string; isCover: boolean };

export interface AdvertDraft {
  /** A GUID. For a new ad it is also the submissionKey sent with the create. */
  id: string;
  mode: AdvertDraftMode;
  advertId?: number | null;
  userName: string;
  step: { currentStep: number; isPhotoStep: boolean };
  form: Record<string, any>;
  selectedAddress: any | null;
  selectedAddressId: number | null;
  selectedCityId: number | null;
  nearbyPlaceIds: number[];
  photos: AdvertDraftPhoto[];

  /** The last submit was sent and never answered - the window closed, or the connection went. */
  interrupted?: boolean;

  /** Edit drafts: the ad was live when editing began, so saving will take it down for review. */
  wasLive?: boolean;
  isResubmission?: boolean;

  /** Photo slot packs bought against this draft, as last seen. Only a hint; the server knows. */
  paidPacks?: number | null;

  createdAt: string;
  updatedAt: string;
}

/** What lists and alerts need, without carrying the photos around. */
export interface AdvertDraftSummary {
  id: string;
  mode: AdvertDraftMode;
  advertId: number | null;
  title: string;
  advertType: number;
  photoCount: number;
  interrupted: boolean;
  hasContent: boolean;
  paidPacks: number;
  createdAt: string;
  updatedAt: string;
}

const DB_NAME = 'sewili-drafts';
const DB_VERSION = 1;
const STORE = 'advertDrafts';

/**
 * Unfinished ads, kept on this device for whoever is signed in.
 *
 * IndexedDB rather than localStorage: a draft carries its photos, and
 * localStorage holds about 5 MB of strings, which a handful of photos as
 * base64 fills on its own. IndexedDB stores the JPEG Blobs as they are.
 *
 * Everything here fails soft. Private browsing and locked-down browsers can
 * refuse IndexedDB altogether, and that must cost somebody their drafts, not
 * the ability to post an ad - so every method resolves rather than throws, and
 * `available` says whether saving is actually happening.
 */
@Injectable({ providedIn: 'root' })
export class AdvertDraftService {
  private readonly platformId = inject(PLATFORM_ID);
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private readonly _drafts = signal<AdvertDraftSummary[]>([]);
  private readonly _available = signal<boolean | null>(null);

  /** The signed-in user's drafts, most recently saved first. */
  readonly drafts = this._drafts.asReadonly();

  /** Null until IndexedDB has been tried, then whether it worked. */
  readonly available = this._available.asReadonly();

  /**
   * The drafts worth reminding somebody about.
   *
   * Opening the wizard and choosing an advert type is not an unfinished ad; a
   * title, a photo or an address is.
   */
  readonly unfinished = computed(() => this._drafts().filter((draft) => draft.hasContent));

  /** A fresh GUID for a new draft. */
  newId(): string {
    const cryptoApi = typeof crypto !== 'undefined' ? crypto : null;

    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
      return cryptoApi.randomUUID();
    }

    // randomUUID only exists on secure pages. The same version 4 layout, from
    // the random source that does exist everywhere.
    const bytes = new Uint8Array(16);

    if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
      cryptoApi.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }

    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  static isDraftId(value: string | null | undefined): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value ?? '').trim());
  }

  /**
   * Whether a draft has anything in it worth keeping: a title, a photo, or an
   * address of any kind.
   */
  static hasContent(draft: Pick<AdvertDraft, 'form' | 'photos' | 'selectedAddress'>): boolean {
    const form = draft.form ?? {};
    const text = (value: unknown) => String(value ?? '').trim().length > 0;

    return text(form['title'])
      || (draft.photos?.length ?? 0) > 0
      || !!draft.selectedAddress
      || text(form['street'])
      || text(form['city']);
  }

  /** Where the wizard picks a draft up again. */
  static wizardQueryParams(draft: Pick<AdvertDraftSummary, 'id' | 'mode' | 'advertId'>): Record<string, string | number> {
    return draft.mode === 'edit' && draft.advertId
      ? { draft: draft.id, mode: 'edit', id: draft.advertId }
      : { draft: draft.id };
  }

  /** The signed-in user, as drafts are filed under them. Empty when nobody is. */
  currentUserName(): string {
    if (!isPlatformBrowser(this.platformId)) {
      return '';
    }

    // Either store, as AuthLoginService.loggedIn() reads it: a session-only
    // sign-in writes sessionStorage and leaves localStorage saying false.
    if (this.readEach('isLoggedIn') !== 'true') {
      return '';
    }

    // The same lookup the listings page uses: the stored profile first, and
    // the loose key when an older sign-in did not store the profile.
    try {
      const raw = this.readStorage('authUser');

      if (raw) {
        const parsed = JSON.parse(raw);
        const fromProfile = String(parsed?.userName ?? parsed?.username ?? '').trim();

        if (fromProfile) {
          return fromProfile.toLowerCase();
        }
      }
    } catch {
      // Unreadable profile; fall through to the plain key.
    }

    return String(this.readStorage('userName') ?? '').trim().toLowerCase();
  }

  /** Re-reads the signed-in user's drafts into `drafts`. */
  async refresh(): Promise<void> {
    const userName = this.currentUserName();

    if (!userName) {
      this._drafts.set([]);
      return;
    }

    try {
      const all = await this.request<AdvertDraft[]>('readonly',
        (store) => store.index('userName').getAll(userName));

      // The user may have changed while this was being read.
      if (this.currentUserName() !== userName) {
        return;
      }

      this._drafts.set(this.sort((all ?? []).map((draft) => this.summarise(draft))));
    } catch {
      this._drafts.set([]);
    }
  }

  /** One of the signed-in user's drafts, or null - including when it belongs to someone else. */
  async get(id: string): Promise<AdvertDraft | null> {
    const userName = this.currentUserName();

    if (!userName || !id) {
      return null;
    }

    try {
      const draft = await this.request<AdvertDraft | undefined>('readonly', (store) => store.get(id));
      return draft && draft.userName === userName ? draft : null;
    } catch {
      return null;
    }
  }

  /** The signed-in user's unsaved edit of a particular ad, if there is one. */
  async findEditDraft(advertId: number): Promise<AdvertDraft | null> {
    await this.refresh();

    const match = this._drafts().find((draft) => draft.mode === 'edit' && draft.advertId === advertId);
    return match ? this.get(match.id) : null;
  }

  /**
   * Writes a draft. Resolves false when it could not be kept - nobody signed
   * in, IndexedDB refused, or the device is out of space.
   */
  async save(draft: AdvertDraft): Promise<boolean> {
    const userName = this.currentUserName();

    if (!userName) {
      return false;
    }

    const record: AdvertDraft = { ...draft, userName, updatedAt: new Date().toISOString() };

    try {
      await this.request('readwrite', (store) => store.put(record));
    } catch {
      return false;
    }

    const summary = this.summarise(record);
    this._drafts.update((list) => this.sort([summary, ...list.filter((item) => item.id !== record.id)]));

    return true;
  }

  /** Deletes a draft, and its photos with it - they are inside the same record. */
  async remove(id: string): Promise<void> {
    this._drafts.update((list) => list.filter((item) => item.id !== id));

    try {
      await this.request('readwrite', (store) => store.delete(id));
    } catch {
      // Nothing more to do. A draft that cannot be deleted cannot be read either.
    }
  }

  private summarise(draft: AdvertDraft): AdvertDraftSummary {
    const form = draft.form ?? {};

    return {
      id: draft.id,
      mode: draft.mode,
      advertId: draft.advertId ?? null,
      title: String(form['title'] ?? '').trim(),
      advertType: Number(form['advertType'] ?? 0) || 0,
      photoCount: draft.photos?.length ?? 0,
      interrupted: draft.interrupted === true,
      hasContent: AdvertDraftService.hasContent(draft),
      paidPacks: Number(draft.paidPacks ?? 0) || 0,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt
    };
  }

  private sort(list: AdvertDraftSummary[]): AdvertDraftSummary[] {
    return [...list].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  /**
   * One request in its own transaction, resolved when the transaction
   * completes - a write is not safe until then, and a tab closed before it
   * loses it.
   */
  private async request<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.open();

    if (!db) {
      throw new Error('Drafts are not available in this browser.');
    }

    return new Promise<T>((resolve, reject) => {
      let transaction: IDBTransaction;
      let request: IDBRequest;

      try {
        transaction = db.transaction(STORE, mode);
        request = work(transaction.objectStore(STORE));
      } catch (error) {
        // A connection closed underneath us, usually by another tab upgrading
        // the database. The next call opens a fresh one.
        this.dbPromise = null;
        reject(error);
        return;
      }

      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onerror = () => reject(transaction.error ?? request.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('The draft transaction was aborted.'));
    });
  }

  private open(): Promise<IDBDatabase | null> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      if (!isPlatformBrowser(this.platformId) || typeof indexedDB === 'undefined') {
        this._available.set(false);
        resolve(null);
        return;
      }

      let opening: IDBOpenDBRequest;

      try {
        opening = indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        this._available.set(false);
        resolve(null);
        return;
      }

      opening.onupgradeneeded = () => {
        const db = opening.result;

        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('userName', 'userName', { unique: false });
        }
      };

      opening.onsuccess = () => {
        const db = opening.result;

        // Let a newer version in another tab take over rather than blocking it.
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };

        this._available.set(true);
        resolve(db);
      };

      opening.onerror = () => {
        this._available.set(false);
        this.dbPromise = null;
        resolve(null);
      };
    });

    return this.dbPromise;
  }

  private readStorage(key: string): string | null {
    try {
      return localStorage.getItem(key) || sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /** 'true' when either store says so, which is how the auth service reads the sign-in flag. */
  private readEach(key: string): string | null {
    try {
      return localStorage.getItem(key) === 'true' || sessionStorage.getItem(key) === 'true'
        ? 'true'
        : null;
    } catch {
      return null;
    }
  }
}
