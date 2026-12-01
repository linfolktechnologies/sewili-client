import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import { AdvertService } from '../../advert/advert.service';
import { AdvertMediaRequestType, AdvertMediaService, MEDIA_PRICE_CURRENCY } from '../advert-media.service';

interface MediaChoice {
  requestType: AdvertMediaRequestType;
  route: string;
  icon: string;
  name: string;
  pitch: string;
  points: string[];
  cta: string;
}

@Component({
  selector: 'app-media-select',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent],
  templateUrl: './media-select.component.html',
  styleUrl: './media-select.component.scss'
})
export class MediaSelectComponent implements OnInit {
  advertId = 0;
  advertTitle = '';
  readonly currencySymbol = MEDIA_PRICE_CURRENCY;
  isLoading = true;

  /** What this advert already has on order; that card is switched off. */
  taken = { has360: false, hasVideo: false };

  readonly choices: MediaChoice[] = [
    {
      requestType: '360Video',
      route: '360',
      icon: 'mdi-rotate-3d-variant',
      name: '360 virtual tour',
      pitch: 'A dimensionally accurate 3D model buyers can walk through room by room, at any hour, from anywhere.',
      points: [
        'Explore every room in their own order',
        'Measured floor plan and dollhouse view',
        'Works on phone, desktop and headset',
        'Best for serious buyers doing their homework'
      ],
      cta: 'Request a 360 tour'
    },
    {
      requestType: 'MarketingVideo',
      route: 'video',
      icon: 'mdi-movie-open-play-outline',
      name: 'Marketing video',
      pitch: 'A filmed piece that sells the feeling of the property and travels well on social feeds and portals.',
      points: [
        'Cinematic, casual, demonstration and more',
        'Landscape and vertical cuts included',
        'Music, captions and colour grading',
        'Best for reach, shares and paid campaigns'
      ],
      cta: 'Request a marketing video'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private advertService: AdvertService,
    private mediaService: AdvertMediaService
  ) { }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('advertId') || 0);
    this.advertId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : 0;

    if (this.advertId <= 0) {
      this.router.navigate(['/404']);
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.loadAdvert();
  }

  getStartingPrice(requestType: AdvertMediaRequestType): number {
    return this.mediaService.getStartingPrice(requestType);
  }

  isTaken(choice: MediaChoice): boolean {
    return this.mediaService.isTaken(this.taken, choice.requestType);
  }

  get allTaken(): boolean {
    return this.taken.has360 && this.taken.hasVideo;
  }

  choose(choice: MediaChoice): void {
    if (this.isTaken(choice)) {
      return;
    }

    this.router.navigate(['/advert-media', choice.route, this.advertId]);
  }

  private loadAdvert(): void {
    this.advertService.getAdvertById(String(this.advertId)).subscribe({
      next: (response) => {
        this.isLoading = false;
        const advert = response?.responseBody?.content ?? {};

        if (!this.mediaService.isAdvertOwner(advert)) {
          this.router.navigate(['/unauthorized']);
          return;
        }

        this.advertTitle = this.mediaService.getAdvertTitle(advert);
        this.mediaService.getTaken(this.advertId).subscribe((taken) => this.taken = taken);
      },
      error: () => {
        this.isLoading = false;
        this.router.navigate(['/404']);
      }
    });
  }
}
