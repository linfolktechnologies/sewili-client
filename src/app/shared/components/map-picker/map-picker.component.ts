import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild
} from '@angular/core';

/** A point, as the form stores it — strings, because the address row does. */
export interface MapPoint {
  lat: string;
  long: string;
}

/**
 * Where the property actually is, dropped as a pin.
 *
 * The advert form has never asked. It sent 51.3896 / 0.4527 on every submission
 * — its own hardcoded default, and a field in Kent — so every address in the
 * database pointed at England until those values were cleared. This is what
 * replaces them with something true.
 *
 * OpenStreetMap tiles through Leaflet, not Google. Google Maps needs a billed
 * API key that this project does not have; the site's existing maps are Google
 * *embeds*, which draw a map perfectly well and cannot report where somebody
 * clicked, which is the entire job here.
 *
 * Leaflet is loaded on demand rather than imported at the top of the file. It
 * touches `window` as it initialises, so importing it eagerly would break any
 * server-side render of a page that merely *contains* an advert form, and the
 * map is opened by perhaps one visitor in fifty.
 */
@Component({
  selector: 'app-map-picker',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './map-picker.component.html',
  styleUrl: './map-picker.component.scss'
})
export class MapPickerComponent implements AfterViewInit, OnDestroy {
  /**
   * Where to open. A pin already placed, failing that the city, failing that
   * the middle of Sri Lanka — never 0,0, which is in the Atlantic and reads as
   * the map being broken.
   */
  @Input() point: MapPoint | null = null;

  /** Shown above the map so somebody can see what they are placing. */
  @Input() addressLabel = '';

  @Output() confirmed = new EventEmitter<MapPoint>();
  @Output() dismissed = new EventEmitter<void>();

  @ViewChild('canvas') canvas!: ElementRef<HTMLDivElement>;

  /** The centre of the country, for a form with nothing else to go on. */
  private static readonly Fallback: MapPoint = { lat: '7.8731', long: '80.7718' };

  private static readonly FallbackZoom = 7;
  private static readonly PlacedZoom = 16;

  lat: string | null = null;
  long: string | null = null;

  isLoading = true;
  loadFailed = false;

  private map: any = null;
  private marker: any = null;
  private leaflet: any = null;

  async ngAfterViewInit(): Promise<void> {
    try {
      // Loaded here, not imported at the top: Leaflet reaches for `window` as
      // it initialises.
      this.leaflet = await import('leaflet');
      this.draw();
    } catch {
      this.isLoading = false;
      this.loadFailed = true;
    }
  }

  private draw(): void {
    const L = this.leaflet;
    const start = this.startingPoint();

    const map = L.map(this.canvas.nativeElement, {
      center: [Number(start.lat), Number(start.long)],
      zoom: this.point ? MapPickerComponent.PlacedZoom : MapPickerComponent.FallbackZoom,

      // The zoom control sits under the modal's close button at this size.
      zoomControl: false
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,

      // Required by the OSM tile usage policy, and fair besides.
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    // The default marker icon resolves its images relative to the document,
    // which in a bundled app is a 404 and an invisible pin. Drawn as a divIcon
    // instead, so it needs no image files at all.
    this.map = map;

    if (this.point) {
      this.place(Number(start.lat), Number(start.long));
    }

    map.on('click', (event: any) => {
      this.place(event.latlng.lat, event.latlng.lng);
    });

    // Leaflet measures its container on creation, and inside a modal that is
    // still animating open the container is the wrong size - which draws the
    // map into a corner with grey where the tiles should be.
    setTimeout(() => map.invalidateSize(), 120);

    this.isLoading = false;
  }

  private startingPoint(): MapPoint {
    if (this.point && this.isReal(this.point.lat) && this.isReal(this.point.long)) {
      return this.point;
    }

    return MapPickerComponent.Fallback;
  }

  private isReal(value: string | null | undefined): boolean {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed !== 0;
  }

  /** Drops or moves the pin, and records where it landed. */
  private place(latitude: number, longitude: number): void {
    const L = this.leaflet;

    // Six decimals is about a tenth of a metre. Past that the digits describe
    // the click, not the building.
    this.lat = latitude.toFixed(6);
    this.long = longitude.toFixed(6);

    if (this.marker) {
      this.marker.setLatLng([latitude, longitude]);

      return;
    }

    this.marker = L.marker([latitude, longitude], {
      draggable: true,
      icon: L.divIcon({
        className: 'mp-pin',
        html: '<span class="mp-pin-dot"></span>',
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      })
    }).addTo(this.map);

    // Dragging is how somebody corrects a click that was close but not right,
    // which is most of them.
    this.marker.on('dragend', () => {
      const position = this.marker.getLatLng();
      this.lat = position.lat.toFixed(6);
      this.long = position.lng.toFixed(6);
    });
  }

  get hasPoint(): boolean {
    return !!(this.lat && this.long);
  }

  clear(): void {
    if (this.marker) {
      this.map.removeLayer(this.marker);
      this.marker = null;
    }

    this.lat = null;
    this.long = null;
  }

  save(): void {
    if (!this.hasPoint) {
      return;
    }

    this.confirmed.emit({ lat: this.lat!, long: this.long! });
  }

  close(): void {
    this.dismissed.emit();
  }

  ngOnDestroy(): void {
    // Leaflet attaches listeners to window; without this, opening the map
    // repeatedly leaves one live map per open.
    this.map?.remove();
    this.map = null;
  }
}
