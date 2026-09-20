import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter,
  Input, NgZone, OnDestroy, OnInit, Output, ViewChild
} from '@angular/core';
import { RentalApplicationService } from '../../features/rental-application/rental-application.service';

/**
 * Shows one of an applicant's documents on screen, and only on screen.
 *
 * The rules this has to hold up, in the order they matter:
 *
 *  - the link works once. The token is spent by the request that fetches the
 *    file, so a copied URL in someone's history gets nothing;
 *  - ten minutes, then the pages are wiped and the component is closed;
 *  - nothing to download. The bytes are never given to the browser as a file:
 *    no object URL, no <a download>, no <embed>, no PDF plugin with its own
 *    save button. Every page is painted into a canvas and the blob is dropped;
 *  - the reader's name, the time, and the application number are drawn across
 *    every page, so a copy that escapes says who made it.
 *
 * On screenshots, plainly: a browser cannot stop one. Nothing here claims to.
 * What it does is make the obvious routes - right click, save, print, drag the
 * image out - fail, blank the pages when the window is genuinely left, and make
 * a photograph of the screen carry the watermark of whoever took it. That is
 * deterrence and attribution, not prevention, and it is the most any web page
 * can honestly offer.
 */
@Component({
  selector: 'app-secure-document-viewer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './secure-document-viewer.component.html',
  styleUrl: './secure-document-viewer.component.scss',

  // The pages are painted, not bound, and rendering happens outside Angular.
  // Without this the one-second timer made the whole application re-check
  // itself every second while canvases were being drawn.
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SecureDocumentViewerComponent implements OnInit, OnDestroy {
  /** The application the document belongs to. */
  @Input() applicationId = 0;

  /** The document to open. */
  @Input() documentId = 0;

  /** What to call it on screen. Never used as a file name - nothing is saved. */
  @Input() label = 'Document';

  @Output() closed = new EventEmitter<void>();

  @ViewChild('pages', { static: false }) pagesRef?: ElementRef<HTMLDivElement>;

  isLoading = true;
  error = '';

  /** Drawn over every page: who is reading, and when. */
  watermark = '';

  /** Seconds left in the viewing window. */
  secondsLeft = 0;

  /** True while the window has actually been left, which blanks the pages. */
  isHidden = false;

  /** True once the ten minutes are up; the pages are gone by then. */
  hasExpired = false;

  /** "3 of 11" while the rest of a long document is still being drawn. */
  renderedPages = 0;
  totalPages = 0;

  /**
   * How long the window may be unfocused before the pages are blanked.
   *
   * Not instant on purpose. A blur arrives for a great many harmless reasons -
   * a click landing on the browser's own chrome, a password manager, the
   * developer tools taking focus - and blanking the page for each of those is
   * what made the warning appear while the window was plainly in front.
   */
  private static readonly GraceMs = 1200;

  private countdown?: ReturnType<typeof setInterval>;
  private blurTimer?: ReturnType<typeof setTimeout>;
  private readonly listeners: Array<() => void> = [];
  private loadingTask: any = null;
  private patterns = new Map<number, CanvasPattern | null>();

  constructor(
    private rentalApplicationService: RentalApplicationService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.guardTheWindow();
    this.open();
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  close(): void {
    this.closed.emit();
  }

  get minutesLabel(): string {
    const minutes = Math.floor(this.secondsLeft / 60);
    const seconds = this.secondsLeft % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  /**
   * Asks for a one-time token, spends it immediately, and paints what comes
   * back. The two steps are separate on the server so the permission check and
   * the file read are not the same request, and so the token can be tied to
   * the person it was issued to.
   */
  private open(): void {
    this.isLoading = true;
    this.error = '';

    this.rentalApplicationService
      .createDocumentViewSession(this.applicationId, this.documentId)
      .subscribe({
        next: (response) => {
          const session = response?.responseBody?.content;

          if (!session?.token) {
            this.fail(String(response?.responseBody?.description ?? 'This document could not be opened.'));
            return;
          }

          this.watermark = String(session.watermarkText ?? '');
          this.startCountdown(Number(session.viewingSeconds ?? 600));
          this.fetch(session.token);
        },
        error: (failure) => this.fail(String(
          failure?.error?.responseBody?.description ?? 'This document could not be opened.'
        ))
      });
  }

  private fetch(token: string): void {
    this.rentalApplicationService.viewDocument(token).subscribe({
      next: (response) => {
        const blob = response.body;

        if (!blob || !blob.size) {
          this.fail('That document came back empty.');
          return;
        }

        const type = (response.headers.get('content-type') ?? '').toLowerCase();

        // Painting is canvas work, not Angular work: kept off the zone so a
        // long document does not drag the application through change detection
        // on every page.
        this.zone.runOutsideAngular(async () => {
          try {
            // The bytes live as an ArrayBuffer for exactly as long as it takes
            // to paint them. No object URL is ever created, so there is no
            // address the page could be told to save.
            if (type.includes('pdf')) {
              await this.paintPdf(await blob.arrayBuffer());
            } else {
              await this.paintImage(blob);
            }

            this.settle(() => { this.isLoading = false; });
          } catch {
            this.settle(() => { this.isLoading = false; this.error = 'That document could not be displayed.'; });
          }
        });
      },
      error: (failure) => this.fail(String(
        failure?.error?.responseBody?.description
        ?? 'This document link has already been used, or has expired.'
      ))
    });
  }

  /**
   * Every page of the PDF, rendered to its own canvas - the first one shown as
   * soon as it exists rather than after the last.
   *
   * A twenty page document used to show nothing at all until every page had
   * been drawn; now the reader is reading page one while the rest arrive.
   */
  private async paintPdf(buffer: ArrayBuffer): Promise<void> {
    const pdfjs: any = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = 'assets/pdf.worker.min.mjs';

    this.loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
    const document_ = await this.loadingTask.promise;

    const width = this.pageWidth();
    this.settle(() => { this.totalPages = document_.numPages; });

    for (let number = 1; number <= document_.numPages; number++) {
      if (this.hasExpired) {
        break;
      }

      const page = await document_.getPage(number);
      const unscaled = page.getViewport({ scale: 1 });

      // Capped at twice the CSS size. Beyond that the text is no sharper to
      // the eye, and on a high-density screen a long document was drawing
      // canvases several times larger than anything it displayed.
      const density = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (width / unscaled.width) * density });

      const canvas = this.addCanvas(viewport.width, viewport.height, width);
      const context = canvas.getContext('2d');

      if (context) {
        await page.render({ canvasContext: context, viewport }).promise;
        this.stamp(canvas);
      }

      page.cleanup();

      // The first page is enough to start reading.
      this.settle(() => {
        this.renderedPages = number;
        if (number === 1) { this.isLoading = false; }
      });

      await this.yieldToBrowser();
    }

    await document_.destroy();
    this.loadingTask = null;
  }

  /** A photo or a scan: decoded off-screen, drawn once, then let go. */
  private async paintImage(blob: Blob): Promise<void> {
    const bitmap = await createImageBitmap(blob);
    const width = this.pageWidth();
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const height = (bitmap.height / bitmap.width) * width;

    const canvas = this.addCanvas(width * density, height * density, width);
    const context = canvas.getContext('2d');

    if (context) {
      context.drawImage(bitmap, 0, 0, width * density, height * density);
      this.stamp(canvas);
    }

    bitmap.close();
    this.settle(() => { this.totalPages = 1; this.renderedPages = 1; });
  }

  private pageWidth(): number {
    return Math.min(1100, this.pagesRef?.nativeElement.clientWidth || 900);
  }

  private addCanvas(pixelWidth: number, pixelHeight: number, cssWidth: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');

    canvas.width = Math.floor(pixelWidth);
    canvas.height = Math.floor(pixelHeight);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = 'auto';
    canvas.className = 'doc-page';

    this.pagesRef?.nativeElement.appendChild(canvas);
    return canvas;
  }

  /**
   * The watermark, drawn into the page rather than laid over it in CSS: an
   * overlay can be removed from the DOM in a second, a watermark baked into the
   * pixels cannot.
   *
   * Painted as one repeating pattern. Writing the text a few hundred times per
   * page, which is what this did before, is the slowest thing a canvas can be
   * asked to do.
   */
  private stamp(canvas: HTMLCanvasElement): void {
    const context = canvas.getContext('2d');

    if (!context || !this.watermark) {
      return;
    }

    const pattern = this.watermarkPattern(context, canvas.width);

    if (!pattern) {
      return;
    }

    context.save();
    context.fillStyle = pattern;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }

  /** One tile of rotated text, reused by every page of the same width. */
  private watermarkPattern(context: CanvasRenderingContext2D, canvasWidth: number): CanvasPattern | null {
    const size = Math.max(14, Math.round(canvasWidth / 46));

    if (this.patterns.has(size)) {
      return this.patterns.get(size) ?? null;
    }

    const tile = document.createElement('canvas');
    const measure = tile.getContext('2d');

    if (!measure) {
      return null;
    }

    measure.font = `600 ${size}px sans-serif`;
    const textWidth = measure.measureText(this.watermark).width;

    tile.width = Math.ceil(textWidth + size * 5);
    tile.height = Math.ceil(size * 8);

    const tileContext = tile.getContext('2d');

    if (!tileContext) {
      return null;
    }

    tileContext.globalAlpha = 0.16;
    tileContext.fillStyle = '#111827';
    tileContext.font = `600 ${size}px sans-serif`;
    tileContext.textAlign = 'center';
    tileContext.textBaseline = 'middle';
    tileContext.translate(tile.width / 2, tile.height / 2);
    tileContext.rotate(-Math.PI / 6);
    tileContext.fillText(this.watermark, 0, 0);

    const pattern = context.createPattern(tile, 'repeat');
    this.patterns.set(size, pattern);
    return pattern;
  }

  /** Lets the browser paint what has been drawn before the next page starts. */
  private yieldToBrowser(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  private startCountdown(seconds: number): void {
    this.secondsLeft = Math.max(30, seconds);

    this.zone.runOutsideAngular(() => {
      this.countdown = setInterval(() => {
        this.secondsLeft--;

        if (this.secondsLeft <= 0) {
          this.zone.run(() => this.expire());
          return;
        }

        // Only this component re-renders, and only the timer text changes.
        this.cdr.markForCheck();
        this.cdr.detectChanges();
      }, 1000);
    });
  }

  /** The window is over: the pixels go, and there is nothing left to copy. */
  private expire(): void {
    this.hasExpired = true;
    this.wipe();
    this.teardown();
    this.cdr.markForCheck();
  }

  private wipe(): void {
    const host = this.pagesRef?.nativeElement;

    if (!host) {
      return;
    }

    for (const canvas of Array.from(host.querySelectorAll('canvas'))) {
      const page = canvas as HTMLCanvasElement;
      page.getContext('2d')?.clearRect(0, 0, page.width, page.height);
      page.width = 0;
    }

    host.innerHTML = '';
    this.patterns.clear();
  }

  /** Back on the zone, with a re-render, from wherever the painting left off. */
  private settle(change: () => void): void {
    this.zone.run(() => {
      change();
      this.cdr.markForCheck();
    });
  }

  private fail(message: string): void {
    this.isLoading = false;
    this.error = message;
    this.cdr.markForCheck();
  }

  /**
   * Closes the easy doors: the context menu that offers "save image as", the
   * keyboard shortcuts for saving and printing, dragging a page out of the
   * window, and selecting it. None of this stops a determined person, and it is
   * not meant to - it stops the accidental copy and the casual one.
   */
  private guardTheWindow(): void {
    const block = (event: Event) => { event.preventDefault(); return false; };

    const onKey = (event: KeyboardEvent) => {
      const key = event.key?.toLowerCase();

      if ((event.ctrlKey || event.metaKey) && ['s', 'p', 'c'].includes(key)) {
        event.preventDefault();
      }

      // On Windows this fires as the key is released, after the capture has
      // been taken. The pages are blanked anyway so a second attempt gets
      // nothing, and they come back on their own rather than leaving the
      // reader staring at a covered document.
      if (key === 'printscreen') {
        navigator.clipboard?.writeText('').catch(() => { });
        this.setHidden(true);
        setTimeout(() => this.evaluateFocus(), 2000);
      }
    };

    // Only the window's own focus counts. Listening in the capture phase, as
    // this used to, caught the blur of every button and input inside the
    // viewer - so clicking anything raised "not in front" while it plainly was.
    const onBlur = (event: FocusEvent) => {
      if (event.target !== window) {
        return;
      }

      clearTimeout(this.blurTimer);
      this.blurTimer = setTimeout(() => this.evaluateFocus(), SecureDocumentViewerComponent.GraceMs);
    };

    const onFocus = (event: FocusEvent) => {
      if (event.target !== window) {
        return;
      }

      clearTimeout(this.blurTimer);
      this.setHidden(false);
    };

    // A tab that is not on screen at all: hidden at once, no grace period.
    const onVisibility = () => {
      clearTimeout(this.blurTimer);
      this.setHidden(document.visibilityState === 'hidden' || !document.hasFocus());
    };

    const on = (target: Document | Window, type: string, handler: any, capture = false) => {
      target.addEventListener(type, handler, capture);
      this.listeners.push(() => target.removeEventListener(type, handler, capture));
    };

    on(document, 'contextmenu', block, true);
    on(document, 'dragstart', block, true);
    on(document, 'copy', block, true);
    on(document, 'keydown', onKey, true);
    on(document, 'keyup', onKey, true);
    on(document, 'visibilitychange', onVisibility);
    on(window, 'blur', onBlur);
    on(window, 'focus', onFocus);
  }

  /** The browser's own answer, rather than whatever the last event implied. */
  private evaluateFocus(): void {
    this.setHidden(document.visibilityState === 'hidden' || !document.hasFocus());
  }

  private setHidden(hidden: boolean): void {
    if (this.isHidden === hidden) {
      return;
    }

    this.zone.run(() => {
      this.isHidden = hidden;
      this.cdr.markForCheck();
    });
  }

  private teardown(): void {
    clearTimeout(this.blurTimer);

    if (this.countdown) {
      clearInterval(this.countdown);
      this.countdown = undefined;
    }

    // The worker behind pdf.js outlives the component unless it is told not to.
    this.loadingTask?.destroy?.();
    this.loadingTask = null;

    while (this.listeners.length) {
      this.listeners.pop()?.();
    }
  }
}
