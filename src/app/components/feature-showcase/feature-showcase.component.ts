import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

type ShowcaseKey = 'applications' | 'tenancy' | 'profile' | 'promote' | 'marketing' | 'inspections';

interface ShowcaseItem {
  key: ShowcaseKey;
  /** Shown in the browser frame's address bar, so each screen reads as a page of the site. */
  path: string;
  comingSoon?: boolean;
}

/**
 * A tour of what the platform does after a listing goes up.
 *
 * The "screenshots" are drawn in HTML and CSS rather than captured. A real
 * capture needs a signed-in account, would show real people's names and
 * addresses from whichever database it was taken against, and goes out of
 * date the first time a screen changes. These show the shape of each screen
 * with made-up sample data, and the wording on them matches what the real
 * screens do - the promotion descriptions follow AdFeatureType, the statuses
 * the real application and inspection states.
 *
 * Moves on by itself so a visitor who only scrolls still sees every screen,
 * but only while it is on screen: somebody scrolling down arrives at the first
 * screen rather than wherever the tour had got to while they were reading the
 * hero. It holds while hovered or focused, stops for good once somebody picks
 * a tab, and never starts for anybody who has asked for reduced motion.
 *
 * The timer here does the advancing and the progress bar only shows it. The
 * bar's own animationend was tried first and is not dependable: a browser
 * that is not painting frames - a background tab, a busy machine - lets the
 * animation clock stall, and measured in headless Edge the tour stopped dead
 * on a screen for half a minute. Both are measured in the same unpaused wall
 * time, so they stay together through a hover.
 */
@Component({
  selector: 'app-feature-showcase',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './feature-showcase.component.html',
  styleUrl: './feature-showcase.component.scss',
  host: {
    '[class.is-paused]': 'paused()'
  }
})
export class FeatureShowcaseComponent implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject(ElementRef<HTMLElement>);

  /** Kept equal to the progress bar's animation length in the stylesheet. */
  private static readonly StepMs = 7000;

  readonly items: ShowcaseItem[] = [
    { key: 'applications', path: 'applications' },
    { key: 'tenancy', path: 'tenancy' },
    { key: 'profile', path: 'renter-profile' },
    { key: 'promote', path: 'promote' },
    { key: 'marketing', path: 'marketing', comingSoon: true },
    { key: 'inspections', path: 'inspections' }
  ];

  readonly active = signal(0);

  /** Whether the tour moves on by itself at all. */
  readonly autoplay = signal(false);

  private readonly hovering = signal(false);
  private readonly onScreen = signal(false);

  /** Held: the bar freezes and the timer keeps what it had counted. */
  readonly paused = computed(() => this.hovering() || !this.onScreen());

  @ViewChild('tablist') private tablist?: ElementRef<HTMLElement>;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private startedAt = 0;
  private elapsed = 0;
  private observer?: IntersectionObserver;

  constructor() {
    // On narrow screens the tabs are a strip that scrolls sideways, and the
    // tour moving on to a chip off the edge left a feature showing whose tab
    // could not be seen. Follows it - sideways only. scrollIntoView would also
    // scroll the page to reach it, yanking somebody reading elsewhere.
    effect(() => {
      const index = this.active();
      queueMicrotask(() => this.revealTab(index));
    });

    // Starts, holds and resumes as the conditions change.
    effect(() => {
      if (this.autoplay() && !this.paused()) {
        this.run();
      } else {
        this.hold();
      }
    });
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.autoplay.set(!reducedMotion);

    if (typeof IntersectionObserver === 'undefined') {
      this.onScreen.set(true);
      return;
    }

    // A quarter in view counts: enough that the screen is actually being seen.
    this.observer = new IntersectionObserver(
      (entries) => this.onScreen.set(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.25 }
    );
    this.observer.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.clearTimer();
    this.observer?.disconnect();
  }

  select(index: number): void {
    this.active.set(index);

    // Somebody who picked a screen is reading it; moving it on under them
    // would be the page arguing with them.
    this.autoplay.set(false);
    this.elapsed = 0;
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1
      : 0;

    if (!step) {
      return;
    }

    event.preventDefault();
    const next = (index + step + this.items.length) % this.items.length;
    this.select(next);

    const tabs = (event.currentTarget as HTMLElement)?.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.[next]?.focus();
  }

  pause(): void {
    this.hovering.set(true);
  }

  resume(): void {
    this.hovering.set(false);
  }

  /** Counts down whatever is left of the current screen's seven seconds. */
  private run(): void {
    if (this.timer) {
      return;
    }

    this.startedAt = performance.now();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.elapsed = 0;
      this.active.update((current) => (current + 1) % this.items.length);

      // The next screen's bar is a new element, so its animation starts from
      // empty just as the count does.
      if (this.autoplay() && !this.paused()) {
        this.run();
      }
    }, Math.max(0, FeatureShowcaseComponent.StepMs - this.elapsed));
  }

  /** Stops the count, keeping what had been counted so a resume carries on. */
  private hold(): void {
    if (!this.timer) {
      return;
    }

    this.elapsed += performance.now() - this.startedAt;
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private revealTab(index: number): void {
    const list = this.tablist?.nativeElement;

    // Only when the strip actually overflows: on a wide screen it is a
    // column and there is nothing to scroll.
    if (!list || list.scrollWidth <= list.clientWidth) {
      return;
    }

    const tab = list.children[index] as HTMLElement | undefined;
    if (!tab) {
      return;
    }

    const offset = tab.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
    list.scrollTo({ left: Math.max(0, offset - 16), behavior: this.autoplay() ? 'smooth' : 'auto' });
  }
}
