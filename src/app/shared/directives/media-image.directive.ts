import {
  Directive,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  Renderer2,
  SimpleChanges,
  inject
} from '@angular/core';

/**
 * The size actually wanted on screen.
 *
 * The media API stores three renditions of every upload and serves them from
 * the same key with a prefix - `/i/thumb/{token}`, `/i/cover/{token}`, or the
 * bare token for the original. It falls back to the original when a rendition
 * is missing, so asking for one is always safe.
 *
 * The difference is not small. A card that asks for the original pulls up to
 * 936 KB where the thumbnail is 10 KB.
 */
export type MediaVariant = 'thumb' | 'cover' | 'original';

/**
 * Points an `<img>` at the right rendition and makes it arrive gracefully.
 *
 * Three things, which were previously three decisions repeated at every call
 * site and mostly not made at all:
 *
 * 1. The variant. Cards get `thumb`, hero images get `cover`, and only a
 *    full-screen viewer gets the original.
 * 2. Lazy loading and async decoding, so a list of twenty cards does not block
 *    the main thread decoding photographs nobody has scrolled to.
 * 3. The blur-up. The element starts blurred and transitions to sharp when the
 *    bytes land, so a slow image reads as arriving rather than as missing. With
 *    `blurUp`, the thumbnail is shown first and the larger rendition swapped in
 *    behind it once decoded - the picture is visible in ~10 KB and sharpens.
 *
 * Non-media URLs (an asset, a data URI, a Gravatar) pass through untouched and
 * still get the loading transition.
 */
@Directive({
  selector: 'img[mediaSrc]',
  standalone: true
})
export class MediaImageDirective implements OnChanges, OnDestroy {
  /** The URL as the API returned it - usually pointing at the original. */
  @Input('mediaSrc') mediaSrc: string | null | undefined;

  /** Which rendition to display. Cards want the default. */
  @Input() variant: MediaVariant = 'thumb';

  /**
   * Show the thumbnail first, then swap in `variant` once it has decoded.
   *
   * For a hero image, where waiting for 900 KB before showing anything is the
   * difference between a page that feels loaded and one that feels broken.
   * Pointless for a card that is already asking for the thumbnail.
   */
  @Input() blurUp = false;

  /**
   * This image is the one the page is waiting on - fetch it now.
   *
   * Everything else here is lazy, which is right for a grid of cards and wrong
   * for the picture at the top of a detail page: a lazy hero is fetched after
   * layout and at low priority, so the reader gets an empty frame for the time
   * it takes the browser to get round to it. Marking the hero eager and high
   * priority is the difference between the thumbnail arriving with the page and
   * arriving after it.
   *
   * Only ever true for one image on a page. Marking several high priority is
   * the same as marking none.
   */
  @Input() priority = false;

  /** Shown when the image fails, instead of a broken-image glyph. */
  @Input() fallback = '/assets/images/placeholder.png';

  private readonly el = inject(ElementRef<HTMLImageElement>);
  private readonly renderer = inject(Renderer2);

  private onLoad?: () => void;
  private onError?: () => void;
  private upgrade?: HTMLImageElement;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['mediaSrc'] && !changes['variant'] && !changes['blurUp']
      && !changes['priority']) {
      return;
    }

    this.teardown();
    this.apply();
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  private apply(): void {
    const img = this.el.nativeElement as HTMLImageElement;
    const source = (this.mediaSrc ?? '').trim();

    // The hero is fetched immediately; everything else waits until it is
    // near the viewport. fetchpriority is what actually moves it up the
    // browser's queue - `eager` alone only means "do not defer".
    this.renderer.setAttribute(img, 'loading', this.priority ? 'eager' : 'lazy');
    this.renderer.setAttribute(img, 'fetchpriority', this.priority ? 'high' : 'auto');

    // Sync decoding on the hero: it is the thing being waited for, and a
    // decode handed to the back of the queue is the same delay by another name.
    this.renderer.setAttribute(img, 'decoding', this.priority ? 'sync' : 'async');

    if (!source) {
      this.renderer.setAttribute(img, 'src', this.fallback);
      this.renderer.removeClass(img, 'media-img-loading');
      return;
    }

    // Blurred until something decodes. Removed on load, on error, and on the
    // synchronous cache-hit path below - so it can never be left blurred.
    this.renderer.addClass(img, 'media-img');
    this.renderer.addClass(img, 'media-img-loading');

    const wanted = variantUrl(source, this.variant);
    const first = this.blurUp ? variantUrl(source, 'thumb') : wanted;

    this.onLoad = this.renderer.listen(img, 'load', () => {
      this.renderer.removeClass(img, 'media-img-loading');

      // The thumbnail is on screen; fetch the larger one and swap it in only
      // once it has decoded, so the picture never blanks mid-upgrade.
      if (this.blurUp && wanted !== first && img.getAttribute('src') === first) {
        this.upgrade = new Image();
        this.upgrade.decoding = 'async';

        // Deliberately not high priority, even on the hero. Something readable
        // is already on screen, so the sharp copy can queue behind whatever
        // else the page still needs.
        this.upgrade.onload = () => this.renderer.setAttribute(img, 'src', wanted);
        this.upgrade.src = wanted;
      }
    });

    this.onError = this.renderer.listen(img, 'error', () => {
      this.renderer.removeClass(img, 'media-img-loading');

      if (img.getAttribute('src') !== this.fallback) {
        this.renderer.setAttribute(img, 'src', this.fallback);
      }
    });

    this.renderer.setAttribute(img, 'src', first);

    // Already in the browser cache: `load` fired before the listener existed,
    // and without this the element would stay blurred forever.
    if (img.complete && img.naturalWidth > 0) {
      this.renderer.removeClass(img, 'media-img-loading');
    }
  }

  private teardown(): void {
    this.onLoad?.();
    this.onError?.();
    this.onLoad = undefined;
    this.onError = undefined;

    if (this.upgrade) {
      this.upgrade.onload = null;
      this.upgrade = undefined;
    }
  }
}

/**
 * Rewrites a media URL to ask for a particular rendition.
 *
 * Only touches URLs served by the media route - `/i/{token}` or
 * `/media-api/Images/{token}`. Anything else is returned unchanged, so an
 * asset path or a data URI passes through.
 *
 * A URL that already names a rendition is left alone rather than accumulating
 * prefixes.
 */
export function variantUrl(url: string, variant: MediaVariant): string {
  const value = String(url ?? '').trim();

  if (!value) {
    return '';
  }

  const match = /^(https?:\/\/[^/]+(?:\/i\/|\/media-api\/Images\/))(.*)$/i.exec(value);

  if (!match) {
    return value;
  }

  const [, prefix, token] = match;
  const bare = token.replace(/^(thumb|cover)\//i, '');

  return variant === 'original' ? `${prefix}${bare}` : `${prefix}${variant}/${bare}`;
}
