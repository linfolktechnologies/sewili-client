import { CommonModule } from '@angular/common';
import { Component, ViewChild, ElementRef, HostListener, OnDestroy, Pipe, PipeTransform, inject } from '@angular/core';
import { RouterLink, Router, ActivatedRoute, ParamMap } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { SidebarComponent } from '../../../shared/widgets/sidebar/sidebar.component';
import { TopbarComponent } from '../../../shared/widgets/topbar/topbar.component';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpEventType } from '@angular/common/http';
import { PropertyService } from '../property.service';
import { ToastrService } from 'ngx-toastr';
import { AdvertFeatureOption, AdvertFeatureService } from '../../advert/advert-feature.service';
import { Subject, firstValueFrom, of } from 'rxjs';
import { debounceTime, switchMap, tap, catchError } from 'rxjs/operators';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { AdvertService, ScheduleAdvertInspectionsDto } from '../../advert/advert.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { FullCalendarModule } from '@fullcalendar/angular';
import { ImageWatermarkService } from '../../../shared/common/services/image-watermark.service';
import { AgencyBrandingService } from '../../../shared/services/agency-branding.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { AreaUnitsService } from '../../../shared/services/area-units.service';
import {
  AddressSearchService,
  AddressSuggestion,
  AddressSuggestionResult,
  ExistingProperty
} from '../../../shared/services/address-search.service';
import {
  MapPickerComponent,
  MapPoint
} from '../../../shared/components/map-picker/map-picker.component';
import { NearbyPlacesDialogComponent } from '../../../shared/components/nearby-places-dialog/nearby-places-dialog.component';
import { ExistingPropertyDialogComponent } from '../../../shared/components/existing-property-dialog/existing-property-dialog.component';
import { ImageCompressionService } from '../../../shared/common/services/image-compression.service';
import { AdvertDraft, AdvertDraftMode, AdvertDraftService } from '../../../shared/services/advert-draft.service';
import { PhotoSlotEntitlement, PhotoSlotTarget, PhotoSlotsService } from '../../../shared/services/photo-slots.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { advertPath } from '../../../shared/routing/advert-link';

/**
 * Monthly, the period a rent is quoted in unless the advertiser says otherwise.
 *
 * Mirrors RentalFrequency.Monthly on the server. It is the fallback in three
 * places - a new advert, a sale switched to a rental, and an advert posted
 * before the form asked - so it is named rather than written as 2 in each.
 */
const RENT_MONTHLY = 2;

/**
 * One photo in the wizard.
 *
 * `new` photos were picked here and are held as the compressed JPEG;
 * `existing` ones are already on the ad being edited and are referred to by
 * their file id.
 */
export interface WizardPhoto {
  key: string;
  kind: 'new' | 'existing';

  /** What the thumbnail shows: an object URL for a new photo, the stored URL for an existing one. */
  url: string;
  isCover: boolean;
  blob?: Blob;
  fileId?: number;
}

@Pipe({
  name: 'fileSize',
  standalone: true
})
export class FileSizePipe implements PipeTransform {
  transform(bytes: number): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarFullComponent, NgSelectModule, FooterComponent, CommonModule, ReactiveFormsModule, FullCalendarModule, TranslatePipe, MapPickerComponent, ExistingPropertyDialogComponent, NearbyPlacesDialogComponent],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent implements OnDestroy {

  /**
   * The units this account reads areas in. Public because the template shows
   * the unit beside each field - a number with no unit on it is a number
   * somebody will type the wrong thing into.
   */
  readonly units = inject(AreaUnitsService);

  get buildingAreaPlaceholder(): string {
    return this.units.buildingUnit() === 'SquareMetre' ? 'e.g. 111' : 'e.g. 1200';
  }

  get landSizePlaceholder(): string {
    const unit = this.units.landUnit();

    // A believable block in each unit, so the example never reads as absurd:
    // 20 perches, half an acre and a fifth of a hectare are all the same
    // order of land, and 505 m² is that block in metres.
    if (unit === 'Perch') {
      return 'e.g. 20';
    }

    if (unit === 'Acre') {
      return 'e.g. 0.5';
    }

    if (unit === 'Hectare') {
      return 'e.g. 0.2';
    }

    return 'e.g. 505';
  }

  /**
   * An existing property's area, in the unit this form is showing.
   *
   * Prefers the stored square metres and falls back to the square feet column,
   * because the two were captured independently for years and disagree on
   * older rows - and of the two, the one the seller last typed is unknowable.
   * Metres is the canonical column going forward, so it wins.
   */
  private storedAreaToInput(squareMetres: unknown, squareFeet: unknown): number | string {
    const metres = Number(squareMetres);

    const canonical = Number.isFinite(metres) && metres > 0
      ? metres
      : this.units.toSquareMetres(this.toNullableFloat(squareFeet), 'SquareFeet');

    return this.units.round(this.units.fromSquareMetres(canonical, this.units.buildingUnit())) ?? '';
  }

  /** What the one area box holds, as square metres. */
  private enteredBuildingArea(formData: any): number | null {
    return this.units.toSquareMetres(
      this.toNullableFloat(formData.buildingArea), this.units.buildingUnit());
  }
  currentStep = 1;
  isPhotoStep = false;
  isEditMode = false;

  /** True when the owner is answering a rejection, not just editing. */
  isResubmission = false;
  editingAdvertId: number | null = null;
  isEditLoading = false;

  /**
   * The wizard cards come from reference data rather than a list here.
   *
   * These are AdvertType and PropertyType enum members, already mirrored into
   * the lookup table and translated into every language. A second copy in this
   * file would have to be kept in step by hand - and was not: the labels here
   * stayed English while the same options read Sinhala everywhere else on the
   * site.
   *
   * The hard-coded fallbacks below are only for the first paint on a cold load,
   * before the bundle has arrived. They are never shown once it has.
   */
  private readonly advertTypeFallback = [
    { label: 'Rental', value: 1 },
    { label: 'Sell Auction', value: 2 },
    { label: 'Sell Private', value: 3 }
  ];

  private readonly propertyTypeFallback = [
    { label: 'None', value: 0 },
    { label: 'House', value: 1 },
    { label: 'Apartment', value: 2 },
    { label: 'Apartment Unit', value: 3 },
    { label: 'Commercial', value: 4 },
    { label: 'Office Complex', value: 5 },
    { label: 'Land', value: 6 },
    { label: 'Commercial Land', value: 7 },
    { label: 'Villa', value: 8 },
    { label: 'Bunglow', value: 9 },
    { label: 'Room', value: 10 },
    { label: 'Studio Apartment', value: 11 }
  ];

  get advertTypes(): { label: string; value: number }[] {
    return this.fromReference('AdvertType', this.advertTypeFallback);
  }

  get propertyTypes(): { label: string; value: number }[] {
    return this.fromReference('PropertyType', this.propertyTypeFallback);
  }

  /**
   * One lookup group as {label, value}. Rows with no numeric value cannot be
   * posted back, so they are dropped rather than rendered as a dead card.
   */
  private fromReference(group: string, fallback: { label: string; value: number }[]) {
    const items = this.i18n.list(group);

    if (!items.length) {
      return fallback;
    }

    return items
      .filter((item) => item.value !== null && item.value !== undefined)
      .map((item) => ({ label: item.label, value: item.value as number }));
  }

  rentalDurationOptions = [
    { label: '6 months', value: '0.5' },
    { label: '1 year', value: '1' },
    { label: '1.5 years', value: '1.5' },
    { label: '2 years', value: '2' },
    { label: '2+ years', value: 'custom' }
  ];

  landShapeOptions = [
    { label: 'Regular', value: 1 },
    { label: 'Irregular', value: 2 },
    { label: 'Corner', value: 3 },
    { label: 'Cul-de-sac', value: 4 },
  ];

  zoningTypeOptions = [
    { label: 'Residential', value: 1 },
    { label: 'Commercial', value: 2 },
    { label: 'Industrial', value: 3 },
    { label: 'Mixed Use', value: 4 },
    { label: 'Agricultural', value: 5 },
  ];

  acTypeOptions = [
    { label: 'Ducted', value: 1 },
    { label: 'Split System', value: 2 },
    { label: 'Window Unit', value: 3 },
    { label: 'Multi-Split', value: 4 },
    { label: 'Portable', value: 5 },
  ];

  acInstallationTypeOptions = [
    { label: 'Ceiling', value: 1 },
    { label: 'Wall', value: 2 },
    { label: 'Floor', value: 3 },
    { label: 'Cassette', value: 4 },
  ];

  flooringTypeOptions = [
    { label: 'Tiles', value: 1 },
    { label: 'Hardwood', value: 2 },
    { label: 'Carpet', value: 3 },
    { label: 'Laminate', value: 4 },
    { label: 'Vinyl', value: 5 },
    { label: 'Concrete', value: 6 },
    { label: 'Marble', value: 7 },
    { label: 'Mixed', value: 8 },
  ];

  solarTypeOptions = [
    { label: 'Standard', value: 1 },
    { label: 'Battery Storage', value: 2 },
    { label: 'Off-grid', value: 3 },
    { label: 'Hybrid', value: 4 },
  ];

  /** Values match FurnishingStatus on the server; labels are translation keys. */
  furnishingStatusOptions = [
    { labelKey: 'form.furnishing.unfurnished', value: 1 },
    { labelKey: 'form.furnishing.semiFurnished', value: 2 },
    { labelKey: 'form.furnishing.fullyFurnished', value: 3 },
  ];

  propertyForm!: FormGroup;
  propertyFormControls: any;
  submitted!: boolean;
  @ViewChild('fileInput', { static: false }) fileInput!: ElementRef<HTMLInputElement>;

  provinceList: any[] = [];
  provinceLoading = false;
  provinceInput$ = new Subject<string>();
  districtList: any[] = [];
  districtLoading = false;
  districtInput$ = new Subject<string>();
  cityList: any[] = [];
  cityLoading = false;
  cityInput$ = new Subject<string>();
  addressResults: any[] = [];
  addressLoading = false;
  searchAddressInput$ = new Subject<string>();
  /**
   * Every photo on the ad, in the order shown.
   *
   * One list for both kinds. Photos already on an ad being edited are kept by
   * file id and never uploaded again; photos picked here are held as the
   * compressed JPEG and turned into base64 only at the moment of sending. One
   * list is what lets any of them be the cover, and lets an edit remove an
   * existing photo as easily as a new one.
   */
  photos: WizardPhoto[] = [];

  /** Photos still being watermarked and compressed. They count against the slots already. */
  private pendingPhotoCount = 0;
  isProcessingPhotos = false;

  private readonly drafts = inject(AdvertDraftService);
  private readonly photoSlots = inject(PhotoSlotsService);
  private readonly compression = inject(ImageCompressionService);
  private readonly dialog = inject(DialogService);

  // ---------- photo slots ----------

  /**
   * What the server says this ad may hold. Null until it has answered, and
   * after it fails: the free five apply then and buying more stays on offer,
   * because the server checks the real number when the ad is sent anyway.
   */
  entitlement: PhotoSlotEntitlement | null = null;
  isBuyingSlots = false;
  slotPurchaseError = '';

  // ---------- the draft ----------

  /**
   * This ad's draft, saved to the device as the wizard is used.
   *
   * For a new ad the id is also the submissionKey sent with the create. That
   * is what makes sending it twice return the first ad instead of making a
   * second, and what paid photo slots belong to before the ad exists.
   */
  draftId: string | null = null;
  private draftMode: AdvertDraftMode = 'create';
  private draftCreatedAt: string | null = null;

  /** Written at least once, so later saves go through even if the content is cleared. */
  private draftPersisted = false;

  /** The edit as loaded, to tell a real change from simply opening the ad. */
  private draftBaseline: string | null = null;

  private draftSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private restoringDraft = false;

  /** Sent and confirmed, or found to be posted already: nothing more is written. */
  private draftClosed = false;
  private warnedDraftStorage = false;
  private lastParamsKey: string | null = null;

  /** The last submit of this draft was sent and never answered. */
  draftInterrupted = false;

  /** The ad was live when editing began, so saving takes it down for review. */
  private editAdvertWasLive = false;

  private static readonly DRAFT_SAVE_DELAY_MS = 800;

  // ---------- the saving screen ----------

  submitPhase: 'preparing' | 'uploading' | 'finishing' = 'preparing';
  uploadProgress = 0;
  submitError = '';
  addAddressManually: boolean = false;
  selectedAddress: AddressSuggestion | null = null;

  /**
   * Whether the address search could be reached.
   *
   * "Nothing matched what you typed" and "the address search is down" need
   * different words on screen. Showing the first when the second is true sends
   * somebody round in circles retyping a street that exists.
   */
  addressSearchAvailable = true;

  // ---------- the address picker ----------

  private readonly addresses = inject(AddressSearchService);

  /** The map modal, and the point it is editing. */
  isMapOpen = false;
  mapPoint: MapPoint | null = null;

  /**
   * The property already at the chosen address, when there is one.
   *
   * The advert endpoint has always reused the property at an address, quietly.
   * This is what stops that being a surprise.
   */
  existingProperty: ExistingProperty | null = null;
  isCheckingAddress = false;

  /**
   * The address row picked from the autocomplete.
   *
   * Sent with the advert so the address is reused by id rather than matched on
   * its parts. Matching on parts is fragile in a way that matters: one "Rd"
   * against a "Road" turns one doorway into two addresses, each with its own
   * property hanging off it.
   */
  selectedAddressId: number | null = null;
  selectedCityId: number | null = null;
  isSubmitting = false;
  isDragOver = false;
  featuredVideoPreview: SafeResourceUrl | null = null;
  featuredVideoPreviewType: 'youtube' | 'vimeo' | 'direct' | null = null;
  featuredVideoPreviewError: string | null = null;
  private resourceIdCounter: number = 1; // Counter for ResourceId strings

  // Inspection scheduling step (shown after the advert is created)
  createdAdvertId: number | null = null;
  inspectionForm!: FormGroup;
  showInspectionModal = false;
  isSchedulingInspection = false;
  inspectionStatusMessage = '';
  inspectionStatusError = '';
  scheduledInspectionEvents: EventInput[] = [];

  inspectionCalendarOptions: CalendarOptions = {
    plugins: [timeGridPlugin, interactionPlugin],
    initialView: 'timeGridWeek',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'timeGridWeek,timeGridDay'
    },
    buttonText: {
      today: 'Today',
      week: 'Week',
      day: 'Day'
    },
    allDaySlot: false,
    selectable: true,
    nowIndicator: true,
    validRange: {
      start: new Date()
    },
    slotMinTime: '06:00:00',
    slotMaxTime: '23:00:00',
    slotDuration: '00:30:00',
    height: 'auto',
    dateClick: (arg) => this.openInspectionModal(arg),
    events: this.scheduledInspectionEvents
  };

  constructor(
    private fb: FormBuilder,
    private propertyService: PropertyService,
    private advertService: AdvertService,
    private toastr: ToastrService,
    private advertFeatures: AdvertFeatureService,
    private http: HttpClient,
    private masterLocationService: MasterLocationService,
    private i18n: I18nService,
    private router: Router,
    private route: ActivatedRoute,
    private sanitizer: DomSanitizer,
    private imageWatermarkService: ImageWatermarkService,
    private agencyBranding: AgencyBrandingService
  ) { }

  ngOnInit(): void {
    // Fetched up front rather than when the first photograph is picked: the
    // agency's mark has to be ready before anything is stamped, and waiting on
    // a request mid-upload would either stall it or let one photo through bare.
    this.agencyBranding.load().subscribe();

    // Which units this account reads. Loaded before the form is drawn so the
    // labels and any existing values are already in the right unit - switching
    // them afterwards would silently reinterpret whatever is in the boxes.
    this.units.load().subscribe();

    this.propertyForm = this.fb.group({
      advertType: [0, [Validators.required, Validators.min(1)]],
      title: ['', Validators.required],
      description: ['', Validators.required],
      featuredVideoUrl: [''],
      unitNo: [''],
      street: [''],
      city: [''],
      stateOrProvince: [''],
      postalCode: [''],
      // Null until somebody places a pin. This used to default to
      // 51.3896 / 0.4527 - a field in Kent - and sent it on every advert, which
      // is why every address in the database pointed at England.
      lat: [null],
      long: [null],
      maximumValue: ['', [Validators.min(0)]],
      minimumValue: ['', [Validators.required, Validators.min(0)]],
      propertyType: [0, Validators.required],
      district: [''],
      addAddressManually: [false],

      // "I prefer not to add the address."
      //
      // The city, district and province are still recorded - a listing with no
      // location at all is unsearchable and helps nobody - but the street and
      // unit are replaced server-side with a generated code, so two people
      // withholding an address in the same city do not collide onto one
      // property.
      preferNoAddress: [false],

      searchAddress: [''],
      phone: ['', Validators.required],
      
      // Amenities
      bathRooms: [''],
      bedRooms: [''],
      minRentalDuration: [null],
      minRentalDurationOption: [''],
      minRentalDurationCustom: [null],

      // Off unless the landlord asks for it, and rentals only -
      // configureFormByAdvertType clears it if the advert turns out to be a sale.
      isInspectionRequired: [false],
      ac: [false],
      heater: [false],
      solar: [false],
      heatedWater: [false],
      dishwasher: [false],
      acType: [''],
      acInstallationType: [''],
      petsAllowed: [false],
      flooringType: [''],
      // Pricing extras
      //
      // No listing price. It was a second box asking the same question as the
      // rent, and the two disagreed as often as not - the card would show one
      // figure and the detail page the other. The rent is the price, and the
      // listing price is derived from it on save.
      corporateFees: [''],

      // The period the rent covers. Monthly to begin with, because that is
      // what a bare rent price has always meant here.
      rentalFrequency: [RENT_MONTHLY],
      // Core Stats
      // One area, in whichever unit this account reads. Both stored
      // columns are worked out from it on save.
      buildingArea: [''],
      yearBuilt: [''],
      noOfStories: [''],
      floorLevel: [''],
      // Land & Business Specifics
      landSize: [''],
      landShape: [''],
      isLandApproved: [false],
      zoningType: [''],
      ceilingHeight: [''],
      balconySize: [''],
      // Utilities & Energy
      solarType: [''],
      hasWater: [false],
      hasOnGridElectricity: [false],
      hasCoC: [false],
      // Features
      hasGarage: [false],
      hasStorageCage: [false],
      hasElevator: [false],
      // Land and grounds
      isLandscaped: [false],
      isArchitectureDesigned: [false],
      accessRoadWidth: ['', [Validators.min(1), Validators.max(500)]],
      hasSwimmingPool: [false],
      hasServantQuarters: [false],
      // Business premises
      hasParkingSpace: [false],
      parkingCapacity: ['', [Validators.min(1), Validators.max(10000)]],
      // Every type with a building
      furnishingStatus: [''],
    });
    this.propertyFormControls = this.propertyForm.controls;

    // Every change is written to the draft a moment later. Debounced, so
    // typing a description is one write rather than one per keystroke.
    this.propertyForm.valueChanges.subscribe(() => this.scheduleDraftSave());

    this.propertyForm.get('advertType')?.valueChanges.subscribe(value => {
      this.configureFormByAdvertType(Number(value || 0));
    });

    this.propertyForm.get('minRentalDurationOption')?.valueChanges.subscribe(value => {
      this.onMinRentalDurationOptionChange(value);
    });

    this.propertyForm.get('featuredVideoUrl')?.valueChanges.subscribe(value => {
      this.updateFeaturedVideoPreview(value);
    });

    this.inspectionForm = this.fb.group({
      startDateTime: ['', Validators.required],
      endDateTime: ['', Validators.required]
    });

    this.configureFormByAdvertType(Number(this.propertyForm.get('advertType')?.value || 0));

    // "I prefer not to add the address" outranks both other modes.
    //
    // It hides the search and the street fields and drops their validators,
    // because a field that is required and invisible is a form that refuses to
    // submit and will not say why.
    this.propertyForm.get('preferNoAddress')?.valueChanges.subscribe(() => {
      this.applyAddressValidators();

      if (this.propertyForm.get('preferNoAddress')?.value) {
        this.propertyForm.get('searchAddress')?.setValue('');
        this.selectedAddress = null;
        this.selectedAddressId = null;
        this.existingProperty = null;

        // The province and district pickers stay on screen in this mode, so
        // the list behind them has to be loaded.
        this.onProvinceFocus();
      }
    });

    // Watch for addAddressManually changes
    this.propertyForm.get('addAddressManually')?.valueChanges.subscribe(value => {
      this.addAddressManually = value;
      if (value) {
        // Clear search address when switching to manual
        this.propertyForm.get('searchAddress')?.setValue('');
        this.selectedAddress = null;
        this.selectedAddressId = null;
        this.existingProperty = null;
        this.onProvinceFocus();
      } else {
        // Clear manual address fields when switching to search
        this.propertyForm.get('unitNo')?.setValue('');
        this.propertyForm.get('street')?.setValue('');
        this.propertyForm.get('city')?.setValue('');
        this.propertyForm.get('stateOrProvince')?.setValue('');
        this.propertyForm.get('postalCode')?.setValue('');

        // Null, not 51.3896 / 0.4527. That pair is a field in Kent, and it was
        // sent on every advert this form has ever submitted - so every address
        // in the database pointed at England. Nothing is the honest value for
        // "no pin placed", and the server falls back to the city.
        this.propertyForm.get('lat')?.setValue(null);
        this.propertyForm.get('long')?.setValue(null);

        this.districtList = [];
        this.cityList = [];
      }

      this.applyAddressValidators();
    });

    this.provinceInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.provinceLoading = true)),
        switchMap((term: string) => this.fetchProvinces(term)),
        tap(() => (this.provinceLoading = false)),
        catchError(() => {
          this.provinceLoading = false;
          return of([]);
        })
      )
      .subscribe((provinces: any[]) => (this.provinceList = provinces));

    // Watch for province changes to load districts
    this.propertyForm.get('stateOrProvince')?.valueChanges.subscribe(provinceName => {
      if (provinceName) {
        this.loadDistricts(provinceName);
      } else {
        this.districtList = [];
        this.cityList = [];
        this.propertyForm.get('district')?.setValue('');
        this.propertyForm.get('city')?.setValue('');
      }
    });

    this.propertyForm.get('district')?.valueChanges.subscribe(districtName => {
      const provinceName = this.propertyForm.get('stateOrProvince')?.value;
      if (provinceName && districtName) {
        this.loadCities(provinceName, districtName);
      } else {
        this.cityList = [];
        this.propertyForm.get('city')?.setValue('');
      }
    });

    // District search (optional, for typeahead)
    this.districtInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.districtLoading = true)),
        switchMap((term: string) => this.fetchDistricts(this.propertyForm.get('stateOrProvince')?.value, term)),
        tap(() => (this.districtLoading = false)),
        catchError(() => {
          this.districtLoading = false;
          return of([]);
        })
      )
      .subscribe((districts: any[]) => (this.districtList = districts));

    // City search (optional, for typeahead)
    this.cityInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.cityLoading = true)),
        switchMap((term: string) =>
          this.fetchCities(
            this.propertyForm.get('stateOrProvince')?.value,
            this.propertyForm.get('district')?.value,
            term
          )
        ),
        tap(() => (this.cityLoading = false)),
        catchError(() => {
          this.cityLoading = false;
          return of([]);
        })
      )
      .subscribe((cities: any[]) => (this.cityList = cities));

    this.searchAddressInput$
      .pipe(
        debounceTime(300),
        tap(() => this.addressLoading = true),
        switchMap(term => this.fetchAddressResults(term)),
        tap(() => this.addressLoading = false),
        catchError(() => {
          this.addressLoading = false;

          return of({ suggestions: [], isAvailable: false } as AddressSuggestionResult);
        })
      )
      .subscribe(result => {
        this.addressSearchAvailable = result.isAvailable;

        // displayName arrives already composed - unit, street, address line,
        // city, district, province - built the same way by the indexer and by
        // the Logstash pipeline, so the line is identical whichever wrote the
        // document. Composing it again here would be a third opinion about the
        // same address.
        this.addressResults = result.suggestions;
      });

    // Which ad this is - a draft being resumed, an advert being edited, or a
    // new one - comes from the URL. openFromParams may wait on the draft store
    // and the server before it knows.
    this.route.queryParamMap.subscribe(params => {
      void this.openFromParams(params);
    });
  }

  private loadAdvertForEdit(advertId: number): void {
    this.isEditLoading = true;
    this.advertService.getAdvertById(String(advertId)).subscribe({
      next: (res: any) => {
        this.isEditLoading = false;
        const advert = res?.responseBody?.content;

        // The API answers 200 with a null body for an advert that does not
        // exist, so "not found" used to fall through to patching every field
        // with an empty default - an empty form, and no hint why.
        if (!advert || !advert.id) {
          this.isEditMode = false;
          this.editingAdvertId = null;

          // Carries on as a new ad, with a new ad's draft, rather than as an
          // edit of nothing.
          this.beginDraft('create', this.drafts.newId());
          this.toastr.error(
            `Advert ${advertId} could not be found. It may have been removed.`);
          return;
        }

        const property = advert?.property || advert;
        const address = property?.address || {};

        const advertType = this.parseAdvertTypeValue(advert?.advertType ?? property?.advertType);
        const propertyType = this.parsePropertyTypeValue(property?.propertyType ?? advert?.propertyType);
        // The advert calls this MinimumRentalPeriod on the way out and
        // minRentalDuration on the way in, so both are read.
        const minRentalDurationValue = this.toNullableFloat(
          advert?.minimumRentalPeriod ?? advert?.minRentalDuration ?? property?.minRentalDuration);

        let minRentalDurationOption = '';
        let minRentalDurationCustom: number | null = null;
        if (minRentalDurationValue !== null) {
          const asText = String(minRentalDurationValue);
          if (['0.5', '1', '1.5', '2'].includes(asText)) {
            minRentalDurationOption = asText;
          } else {
            minRentalDurationOption = 'custom';
            minRentalDurationCustom = minRentalDurationValue;
          }
        }

        // Loading the ad is not a change to it, so none of this is saved as a
        // draft. The baseline taken below is what later changes are measured
        // against.
        this.restoringDraft = true;

        this.propertyForm.patchValue({
          advertType,
          propertyType,
          title: advert?.title ?? property?.title ?? '',
          description: advert?.description ?? property?.description ?? '',
          featuredVideoUrl: advert?.featuredVideoUrl ?? advert?.FeaturedVideoUrl ?? property?.featuredVideoUrl ?? property?.FeaturedVideoUrl ?? '',
          // Null when the ad has no pin. This used to fall back to 51.3896 /
          // 0.4527 - a field in Kent - so saving an edit of an unpinned ad
          // moved it to England. The server falls back to the city, as it
          // does on create.
          lat: address?.lat ?? advert?.lat ?? null,
          long: address?.long ?? advert?.long ?? null,
          unitNo: advert?.unitNo ?? address?.unit ?? address?.unitNo ?? '',
          street: advert?.street ?? address?.street ?? '',
          postalCode: advert?.postalCode ?? address?.postalCode ?? '',
          phone: address?.phone ?? advert?.phone ?? '',
          minimumValue: advert?.minimumPrice ?? advert?.minimumValue ?? '',
          maximumValue: advert?.maximumPrice ?? advert?.maximumValue ?? '',

          // An advert posted before the period was asked for has none, and its
          // rent was written to be read as monthly. Opening it on anything else
          // would silently restate the rent.
          rentalFrequency: Number(advert?.rentalFrequency ?? RENT_MONTHLY),
          corporateFees: advert?.corporateFees ?? property?.corporateFees ?? '',
          minRentalDuration: minRentalDurationValue,
          minRentalDurationOption,
          minRentalDurationCustom,
          isInspectionRequired: Boolean(advert?.isInspectionRequired ?? advert?.IsInspectionRequired ?? false),
          bathRooms: advert?.bathRooms ?? property?.bathRooms ?? '',
          bedRooms: advert?.bedRooms ?? property?.bedRooms ?? '',
          buildingArea: this.storedAreaToInput(
            advert?.squareMeter ?? property?.squareMeter,
            advert?.squareFeet ?? property?.squareFeet),
          yearBuilt: advert?.yearBuilt ?? property?.yearBuilt ?? '',
          noOfStories: advert?.noOfStories ?? property?.noOfStories ?? '',
          floorLevel: advert?.floorLevel ?? property?.floorLevel ?? '',
          landSize: this.units.round(
            this.units.fromSquareMetres(advert?.landSize ?? property?.landSize, this.units.landUnit())) ?? '',
          landShape: advert?.landShape ?? property?.landShape ?? '',
          isLandApproved: Boolean(advert?.isLandApproved ?? property?.isLandApproved),
          zoningType: advert?.zoningType ?? property?.zoningType ?? '',
          ceilingHeight: advert?.ceilingHeight ?? property?.ceilingHeight ?? '',
          balconySize: this.units.round(
            this.units.fromSquareMetres(advert?.balconySize ?? property?.balconySize, this.units.buildingUnit())) ?? '',
          ac: Boolean(advert?.ac ?? property?.ac),
          acType: advert?.acType ?? property?.acType ?? '',
          acInstallationType: advert?.acInstallationType ?? property?.acInstallationType ?? '',
          heater: Boolean(advert?.heater ?? property?.heater),
          heatedWater: Boolean(advert?.heatedWater ?? property?.heatedWater),
          dishwasher: Boolean(advert?.dishwasher ?? property?.dishwasher),
          petsAllowed: Boolean(advert?.petsAllowed ?? property?.petsAllowed),
          flooringType: advert?.flooringType ?? property?.flooringType ?? '',
          solar: Boolean(advert?.solar ?? property?.solar),
          solarType: advert?.solarType ?? property?.solarType ?? '',
          hasWater: Boolean(advert?.hasWater ?? property?.hasWater),
          hasOnGridElectricity: Boolean(advert?.hasOnGridElectricity ?? property?.hasOnGridElectricity),
          hasCoC: Boolean(advert?.hasCoC ?? property?.hasCoC),
          hasGarage: Boolean(advert?.hasGarage ?? property?.hasGarage),
          hasStorageCage: Boolean(advert?.hasStorageCage ?? property?.hasStorageCage),
          hasElevator: Boolean(advert?.hasElevator ?? property?.hasElevator),
          isLandscaped: Boolean(advert?.isLandscaped ?? property?.isLandscaped),
          isArchitectureDesigned: Boolean(advert?.isArchitectureDesigned ?? property?.isArchitectureDesigned),
          accessRoadWidth: advert?.accessRoadWidth ?? property?.accessRoadWidth ?? '',
          hasSwimmingPool: Boolean(advert?.hasSwimmingPool ?? property?.hasSwimmingPool),
          hasServantQuarters: Boolean(advert?.hasServantQuarters ?? property?.hasServantQuarters),
          hasParkingSpace: Boolean(advert?.hasParkingSpace ?? property?.hasParkingSpace),
          parkingCapacity: advert?.parkingCapacity ?? property?.parkingCapacity ?? '',
          furnishingStatus: advert?.furnishingStatus ?? property?.furnishingStatus ?? '',
        }, { emitEvent: true });

        this.applyEditAddress(address, advert);

        this.revokePhotoUrls(this.photos);
        this.photos = this.readExistingImages(advert);

        // Saving an edit takes a live ad down until it is approved again, and
        // the owner is told so before saving. A pending or rejected ad is not
        // visible anyway, so there is nothing to warn about.
        this.editAdvertWasLive = advert?.isActive === true;

        this.currentStep = 3;
        this.isPhotoStep = false;
        this.submitted = false;
        this.restoringDraft = false;
        this.draftBaseline = this.draftSignature();
        this.loadEntitlement();
        this.toastr.info('Edit mode enabled. Update values and submit to reshare the listing.');
      },
      error: () => {
        this.isEditLoading = false;
        this.toastr.error('Failed to load advert for editing.');
      }
    });
  }

  /**
   * The photos already on an advert, as the wizard holds them.
   *
   * Only files with an id. An edit keeps a photo by listing its id, so a
   * photo the client cannot name - the separate cover URL some adverts used
   * to carry outside files[] - could only be shown and then silently dropped.
   * The server now lists the cover in files[], first, with isCover set.
   */
  private readExistingImages(advert: any): WizardPhoto[] {
    const files = Array.isArray(advert?.files) ? advert.files : [];

    const photos: WizardPhoto[] = files
      .map((file: any): WizardPhoto => {
        const fileId = Number(file?.id ?? file?.Id ?? 0);

        return {
          key: 'file-' + fileId,
          kind: 'existing',
          fileId,
          url: String(file?.absolutePath ?? file?.url ?? '').trim(),
          isCover: (file?.isCover ?? file?.IsCover) === true
        };
      })
      .filter((photo: WizardPhoto) => (photo.fileId ?? 0) > 0 && photo.url.length > 0);

    this.ensureCover(photos);
    return photos;
  }

  private parseAdvertTypeValue(value: any): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      rental: 1,
      sellauction: 2,
      sellprivate: 3,
      rentalauction: 4,
    };
    return map[key] || 1;
  }

  private parsePropertyTypeValue(value: any): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      house: 1,
      apartment: 2,
      apartmentunit: 3,
      commercial: 4,
      officecomplex: 5,
      land: 6,
      commercialland: 7,
      villa: 8,
      bunglow: 9,
      bungalow: 9,
      room: 10,
      studioapartment: 11,
      property: 1,
    };
    return map[key] || 1;
  }

  // Drag and Drop Event Handlers
  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent) {
    if (this.isFormLocked) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent) {
    if (this.isFormLocked) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    const files = event.dataTransfer?.files;
    if (files) {
      this.processFiles(Array.from(files));
    }
  }

  onFileInputChange(event: any): void {
    if (this.isFormLocked) {
      this.toastr.error('Please select an advert type first.');
      return;
    }

    const files = event.target.files;
    if (!files || files.length === 0) return;

    this.processFiles(Array.from(files));

    // Clear the input
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }

  /**
   * Adds picked files, as many as there are slots for.
   *
   * One at a time, in the order picked. Each is decoded at full resolution to
   * be watermarked, and doing several at once on a phone is how a tab runs out
   * of memory.
   */
  private async processFiles(files: File[]): Promise<void> {
    if (this.isFormLocked) {
      return;
    }

    const images = files.filter(file => {
      // Check file size (200MB = 200 * 1024 * 1024 bytes)
      if (file.size > 200 * 1024 * 1024) {
        this.toastr.error(`File ${file.name} is too large. Maximum size is 200MB.`);
        return false;
      }

      // Check if it's an image
      if (!file.type.startsWith('image/')) {
        this.toastr.error(`File ${file.name} is not an image.`);
        return false;
      }

      return true;
    });

    if (images.length === 0) {
      return;
    }

    // Photos still being prepared count too, or two quick drops could each
    // see room for the same last slot.
    const room = this.totalSlots - this.photos.length - this.pendingPhotoCount;

    if (room <= 0) {
      this.toastr.error(this.slotsFullMessage);
      return;
    }

    const accepted = images.slice(0, room);

    if (images.length > room) {
      this.toastr.warning(
        `Only ${room} more ${room === 1 ? 'photo fits' : 'photos fit'} in this ad's ${this.totalSlots} photo slots, so the rest were not added.`);
    }

    this.pendingPhotoCount += accepted.length;
    this.isProcessingPhotos = true;

    for (const file of accepted) {
      await this.addPhoto(file);
      this.pendingPhotoCount = Math.max(0, this.pendingPhotoCount - 1);
    }

    this.isProcessingPhotos = this.pendingPhotoCount > 0;
    this.scheduleDraftSave();
  }

  /**
   * Watermarks a photo, then compresses it.
   *
   * In that order, so the mark is part of the picture that is kept. The result
   * is a JPEG of about 600 KB at most - small enough to keep in the draft and
   * to send over a phone connection - and it becomes base64 only when the ad
   * is actually sent.
   */
  private async addPhoto(file: File): Promise<void> {
    try {
      // The agency's own mark when it has one; the Sewili wordmark otherwise.
      const watermarkedDataUrl = await this.imageWatermarkService.toWatermarkedDataUrl(
        file,
        this.agencyBranding.watermark()
      );
      const blob = await this.compression.toCompressedJpeg(watermarkedDataUrl);

      this.photos.push({
        key: this.drafts.newId(),
        kind: 'new',
        url: URL.createObjectURL(blob),
        isCover: false,
        blob
      });

      this.ensureCover();
      this.resourceIdCounter++; // Increment ResourceId counter
    } catch (error) {
      console.error('Error processing photo:', error);
      this.toastr.error(`Error processing file ${file.name}.`);
    }
  }

  /** Removes a photo. If it was the cover, the first one left takes over. */
  removePhoto(photo: WizardPhoto): void {
    if (this.isFormLocked) {
      return;
    }

    const index = this.photos.indexOf(photo);

    if (index < 0) {
      return;
    }

    // Revoke the object URL to free memory
    if (photo.kind === 'new') {
      URL.revokeObjectURL(photo.url);
    }

    this.photos.splice(index, 1);
    this.ensureCover();
    this.scheduleDraftSave();
  }

  /** Makes this photo the cover: the one on listing cards and at the top of the ad. */
  setCover(photo: WizardPhoto): void {
    this.photos.forEach(item => (item.isCover = item === photo));
    this.scheduleDraftSave();
  }

  trackPhoto(_index: number, photo: WizardPhoto): string {
    return photo.key;
  }

  /** Exactly one cover, and the first photo when nobody has chosen. */
  private ensureCover(list: WizardPhoto[] = this.photos): void {
    const chosen = list.find(photo => photo.isCover) ?? list[0];
    list.forEach(photo => (photo.isCover = photo === chosen));
  }

  private revokePhotoUrls(list: WizardPhoto[]): void {
    list
      .filter(photo => photo.kind === 'new')
      .forEach(photo => URL.revokeObjectURL(photo.url));
  }

  onImageError(event: Event): void {
    const target = event.target as HTMLImageElement;
    if (target) {
      target.style.display = 'none';
    }
  }

  /**
   * A resubmission goes back into the moderation queue, so the button says so
   * rather than implying the change is published straight away.
   */
  get submitButtonLabel(): string {
    if (this.isSubmitting) {
      return this.isResubmission ? 'Resubmitting...' : 'Saving...';
    }

    if (this.isResubmission) {
      return 'Resubmit for Approval';
    }

    return this.isEditMode ? 'Update Advert' : 'Submit Advert';
  }

  async onSubmit(): Promise<void> {
    // Enter in a text box submits the form too. One request at a time.
    if (this.isSubmitting) {
      return;
    }

    this.submitted = true;
    this.submitError = '';
    this.propertyForm.markAllAsTouched();

    if (!this.isAdvertTypeSelected()) {
      this.toastr.error('Please select an advert type first.');
      return;
    }

    // Check if form is valid
    if (this.propertyForm.invalid) {
      this.toastr.error(this.requiredFieldsMessage());
      return;
    }

    // An address is needed unless it was deliberately withheld. In that mode
    // the city and province carry the location and are required by the form
    // itself, so there is nothing extra to check here.
    if (this.isSearchingAddress && !this.selectedAddress) {
      this.toastr.error('Please select an address from the search results.');
      return;
    }

    if (this.isProcessingPhotos) {
      this.toastr.info('Your photos are still being prepared. Submit again in a moment.');
      return;
    }

    // At least one photo, kept or new. An edit no longer has to add one.
    if (this.photos.length === 0) {
      this.toastr.error('Please add at least one photo.');
      return;
    }

    // Only against a count the server gave. Without one, the free five are a
    // guess, and refusing on a guess could block somebody who has paid.
    if (this.entitlement && this.photos.length > this.entitlement.totalSlots) {
      this.toastr.error(
        `You've added ${this.photos.length} photos but this ad has ${this.entitlement.totalSlots} photo slots. Buy more slots or remove some photos.`);
      return;
    }

    if (this.isEditMode && this.editAdvertWasLive) {
      const confirmed = await this.dialog.confirm(
        'Your changes will be reviewed before the ad goes live again. It will be hidden until then.', {
        title: 'Send your changes for review?',
        confirmText: 'Save changes',
        cancelText: 'Keep editing'
      });

      if (!confirmed) {
        return;
      }
    }

    const requestData = this.buildAdvertPayload();

    this.isSubmitting = true;
    this.submitPhase = 'preparing';
    this.uploadProgress = 0;

    const newPhotos = this.photos.filter(photo => photo.kind === 'new');
    const cover = this.photos.find(photo => photo.isCover) ?? this.photos[0];

    try {
      requestData.images = await Promise.all(newPhotos.map((photo, index) => this.toUploadImage(photo, index)));
    } catch (error) {
      console.error('Error encoding photos', error);
      this.isSubmitting = false;
      this.submitError = 'Your photos could not be prepared for upload. Remove the last one you added and try again.';
      return;
    }

    if (this.isEditMode && this.editingAdvertId) {
      requestData.advertId = this.editingAdvertId;

      // In display order. The server puts the cover first, then these, then
      // the new photos - and removes anything on the ad not listed here.
      requestData.keepFileIds = this.photos
        .filter(photo => photo.kind === 'existing')
        .map(photo => photo.fileId);

      // One or the other, never both: the cover is either a photo the ad
      // already has or one of the new ones.
      if (cover.kind === 'existing') {
        requestData.coverFileId = cover.fileId;
      } else {
        requestData.coverImageIndex = newPhotos.indexOf(cover);
      }
    } else {
      requestData.submissionKey = this.draftId;
      requestData.coverImageIndex = Math.max(0, newPhotos.indexOf(cover));
    }

    // Marked before sending. If the window closes before the answer comes,
    // this is how the draft knows to check with the server rather than assume.
    this.draftInterrupted = true;
    await this.saveDraftNow(true);

    this.submitPhase = 'uploading';

    const request$ = this.isEditMode
      ? this.propertyService.updateAdvert(requestData)
      : this.propertyService.submitAdvert(requestData);

    request$.subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const total = event.total ?? 0;

          if (total > 0) {
            this.uploadProgress = Math.min(100, Math.round((event.loaded / total) * 100));
          }

          // Everything is sent. What is left is the server saving it.
          if (total > 0 && event.loaded >= total) {
            this.submitPhase = 'finishing';
          }

          return;
        }

        if (event.type === HttpEventType.Response) {
          this.onSubmitSucceeded(event.body);
        }
      },
      error: (error: any) => {
        void this.onSubmitFailed(error);
      }
    });
  }

  /** Every editable field, as adverts/Add and adverts/update both take it. */
  private buildAdvertPayload(): any {
    const formData = this.propertyForm.getRawValue();
    let requestData: any = {
      title: formData.title,
      description: formData.description,
      FeaturedVideoUrl: this.toNullableString(formData.featuredVideoUrl),
      lat: formData.lat,
      long: formData.long,
      advertType: Number(formData.advertType),
      unitNo: formData.unitNo,
      street: formData.street,
      city: formData.city,
      cityId: this.selectedCityId,
      phone: formData.phone,
      stateOrProvince: formData.stateOrProvince,
      postalCode: formData.postalCode,
      district: this.toNullableString(formData.district),

      // The row picked out of the autocomplete, so the server reuses that
      // exact address instead of matching on its parts. Matching on parts is
      // what still happens for a hand-typed address, and it is fragile: one
      // "Rd" against a "Road" and the same doorway becomes a second address
      // with a second property hanging off it.
      addressBookId: this.selectedAddressId,

      // False when they ticked "I prefer not to add the address". The server
      // keeps the city, district and province and generates the street and
      // unit, so two withheld addresses in one city stay separate properties.
      hasExactAddress: !this.preferNoAddress,
      maximumValue: this.toNullableNumber(formData.maximumValue),
      minimumValue: this.toNullableNumber(formData.minimumValue),
      propertyType: this.toNullableInteger(formData.propertyType),
      // Amenities data with proper data types
      bathRooms: this.toNullableInteger(formData.bathRooms),
      bedRooms: this.toNullableInteger(formData.bedRooms),
      minRentalDuration: this.toNullableFloat(formData.minRentalDuration),

      // getRawValue() reaches disabled controls too, so a sale advert would
      // still send whatever was ticked before the type was changed. Asked of
      // the advert type rather than of the box.
      isInspectionRequired: this.isRentalType() && Boolean(formData.isInspectionRequired),
      ac: Boolean(formData.ac),
      heater: Boolean(formData.heater),
      solar: Boolean(formData.solar),
      heatedWater: Boolean(formData.heatedWater),
      dishwasher: Boolean(formData.dishwasher),
      acType: this.toNullableInteger(formData.acType),
      acInstallationType: this.toNullableInteger(formData.acInstallationType),
      petsAllowed: Boolean(formData.petsAllowed),
      flooringType: this.toNullableInteger(formData.flooringType),
      // Additional DTO fields
      // Derived, not asked for. The rent is the one price the advertiser
      // types, so the listing price follows it instead of being a second box
      // that could disagree with it.
      price: this.toNullableNumber(formData.minimumValue),

      // Sent only for a rental. A sale has one price and no period, and a
      // period on a sale price reads as a rent wherever it is shown - the
      // server drops it too, for the same reason.
      rentalFrequency: this.isRentalType()
        ? Number(formData.rentalFrequency || RENT_MONTHLY)
        : null,
      corporateFees: this.toNullableNumber(formData.corporateFees),
      // Entered once, stored twice. Both columns are still written because
      // search filters, cards and the detail page all read them directly -
      // deriving them here keeps every one of those working and, unlike the two
      // boxes this replaced, keeps them agreeing with each other.
      squareFeet: this.units.round(
        this.units.fromSquareMetres(this.enteredBuildingArea(formData), 'SquareFeet')),
      squareMeter: this.units.round(
        this.units.fromSquareMetres(this.enteredBuildingArea(formData), 'SquareMetre')),
      yearBuilt: this.toNullableInteger(formData.yearBuilt),
      noOfStories: this.toNullableInteger(formData.noOfStories),
      floorLevel: this.toNullableInteger(formData.floorLevel),
      // Stored in square metres whatever the seller typed.
      landSize: this.units.round(
        this.units.toSquareMetres(this.toNullableFloat(formData.landSize), this.units.landUnit())),
      landShape: this.toNullableInteger(formData.landShape),
      isLandApproved: this.toNullableBool(formData.isLandApproved),
      zoningType: this.toNullableInteger(formData.zoningType),
      ceilingHeight: this.toNullableFloat(formData.ceilingHeight),
      balconySize: this.units.round(
        this.units.toSquareMetres(this.toNullableFloat(formData.balconySize), this.units.buildingUnit())),
      solarType: this.toNullableInteger(formData.solarType),
      hasWater: this.toNullableBool(formData.hasWater),
      hasOnGridElectricity: this.toNullableBool(formData.hasOnGridElectricity),
      hasCoC: this.toNullableBool(formData.hasCoC),
      hasGarage: this.toNullableBool(formData.hasGarage),
      hasStorageCage: this.toNullableBool(formData.hasStorageCage),
      hasElevator: this.toNullableBool(formData.hasElevator),

      // Sent only where the question applies to the chosen type, and as null
      // otherwise. The server stores whatever arrives, so a listing changed
      // from a house to an office would otherwise keep "swimming pool" and
      // "landscaped" from a form that no longer asked about them.
      isLandscaped: this.showLandscaped() ? this.toNullableBool(formData.isLandscaped) : null,
      isArchitectureDesigned: this.showArchitectureDesigned() ? this.toNullableBool(formData.isArchitectureDesigned) : null,
      accessRoadWidth: this.showAccessRoadWidth() ? this.toNullableFloat(formData.accessRoadWidth) : null,
      hasSwimmingPool: this.showHomeGrounds() ? this.toNullableBool(formData.hasSwimmingPool) : null,
      hasServantQuarters: this.showHomeGrounds() ? this.toNullableBool(formData.hasServantQuarters) : null,
      hasParkingSpace: this.showParking() ? this.toNullableBool(formData.hasParkingSpace) : null,
      parkingCapacity: this.showParkingCapacity() ? this.toNullableInteger(formData.parkingCapacity) : null,
      furnishingStatus: this.showFurnishingStatus() ? this.toNullableInteger(formData.furnishingStatus) : null,
      images: []
    };

    if (!this.isRentalType()) {
      requestData.minRentalDuration = null;
    }

    // Same reason as the inspection flag above: getRawValue() reads the
    // control whether or not the box is on screen, so an advert switched from
    // Sale to Rental halfway through would quietly keep sending the levy it
    // was given while it was still a sale. Asked of the advert type, not of
    // the box.
    if (this.isRentalType()) {
      requestData.corporateFees = null;

      // The certificate goes with it, and for the same reason: a rental that
      // was a sale a moment ago would otherwise publish a compliance claim on
      // a listing that no longer has anywhere to show it.
      requestData.hasCoC = null;
    }

    if (this.isRentalOnly()) {
      requestData.maximumValue = null;
    }

    // A chosen address wins over whatever is in the boxes.
    //
    // The form is patched on selection, so these normally agree - this is the
    // guard for the case where they do not, such as a stale value left in a
    // control the patch does not touch.
    //
    // The phone number is deliberately not taken from the address any more. It
    // belongs to whoever last listed a property there, and copying it onto a
    // new advert publishes a stranger's number - which is also why the address
    // search never returns one.
    if (this.isSearchingAddress && this.selectedAddress) {
      const chosen = this.selectedAddress;

      requestData.unitNo = chosen.unit ?? '';
      requestData.street = chosen.street ?? '';
      requestData.city = chosen.cityName ?? '';
      requestData.stateOrProvince = chosen.stateOrProvince ?? '';
      requestData.postalCode = chosen.postalCode ?? '';
      requestData.district = chosen.district ?? requestData.district;

      if (chosen.cityId) {
        requestData.cityId = chosen.cityId;
      }

      // The form's pin wins over the address's own, because the form's is
      // either the address's to begin with or a correction somebody just made
      // on the map.
      requestData.lat = formData.lat ?? chosen.lat ?? null;
      requestData.long = formData.long ?? chosen.long ?? null;
    }

    // A withheld address sends no street and no unit at all. The server
    // generates both - it is the only place that can guarantee they are
    // unique - and sending blanks makes it plain that nothing was typed.
    if (this.preferNoAddress) {
      requestData.unitNo = '';
      requestData.street = '';
      requestData.addressBookId = null;

      // No pin either. The point of withholding an address is not to say where
      // the property is, and a precise coordinate would say it exactly.
      requestData.lat = null;
      requestData.long = null;

      // And no nearby places. They are derived from the pin, so publishing
      // them would describe the surroundings of a location the advertiser
      // deliberately withheld - "300 m from Royal College" locates a house
      // about as precisely as its street would.
      this.nearbyPlaceIds = [];
    }

    // The places confirmed against the pin. An empty array is a legitimate
    // answer - the advertiser looked and confirmed nothing - and is sent as
    // such rather than omitted.
    requestData.nearbyPlaceIds = this.nearbyPlaceIds;

    return requestData;
  }

  /** One new photo in the shape adverts/Add has always taken: base64 without the data: prefix. */
  private async toUploadImage(photo: WizardPhoto, index: number): Promise<any> {
    const file = await this.blobToBase64(photo.blob as Blob);

    return {
      id: index + 1,
      description: `Image ${index + 1}`,
      title: `Image ${index + 1}`,
      file,
      publicId: '',
      relativeUrl: '',
      FileResourceType: 'ADVERT',
      ResourceId: this.resourceIdCounter.toString() // Use the counter for ResourceId
    };
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        const base64 = String(reader.result ?? '').split(',')[1] ?? '';
        base64 ? resolve(base64) : reject(new Error('The photo is empty.'));
      };
      reader.onerror = () => reject(reader.error ?? new Error('The photo could not be read.'));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * The server has the ad. The draft is deleted only now - never before this
   * answer - so a failure at any earlier point still leaves it to come back to.
   */
  private onSubmitSucceeded(body: any): void {
    const wasEdit = this.isEditMode;
    const advertId = this.extractCreatedAdvertId(body) ?? (wasEdit ? this.editingAdvertId : null);

    // Captured here because this is the only response that carries it: the
    // inspection step that follows navigates by code, and by then the create
    // response is gone.
    this.createdAdvertCode = this.extractCreatedAdvertCode(body);

    void this.finishDraft();
    this.isSubmitting = false;
    this.submitError = '';

    if (wasEdit) {
      this.resetWizard();
      this.toastr.success('Your changes are saved. The ad is waiting for approval and will be visible again once it is approved.');
      this.router.navigateByUrl(advertPath(advertId));
      return;
    }

    this.toastr.success('Property added successfully!');
    this.resetWizard();

    if (advertId !== null) {
      const numericId = Number(advertId);
      if (!Number.isFinite(numericId) || numericId <= 0) {
        this.router.navigateByUrl(advertPath(advertId));
        return;
      }

      // Move to the inspection scheduling step instead of leaving the wizard.
      this.createdAdvertId = numericId;
      this.scheduledInspectionEvents = [];
      this.inspectionCalendarOptions = {
        ...this.inspectionCalendarOptions,
        events: []
      };
      this.inspectionStatusMessage = '';
      this.inspectionStatusError = '';

      // Promotion first, scheduling after. Somebody deciding whether to pay
      // to promote a listing wants to do it while the listing is fresh in
      // mind, not after they have been through a calendar - and it is
      // optional either way.
      this.loadFeatureOptions();
      this.currentStep = 4;
      this.isPhotoStep = false;
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    this.toastr.error('Advert was created but redirect failed because no advert id was returned.');
  }

  /**
   * The request failed, or its answer never arrived.
   *
   * For a new ad the server is asked before anything is reported. It commits
   * as its very last step, so a timeout or a dropped connection can come after
   * the ad was saved, and saying "failed" then invites posting it twice. The
   * error interceptor passes on only a message, not the status code, so this
   * asks after any failure rather than only a 5xx or a network error; for a
   * plain refusal the answer is simply no.
   */
  private async onSubmitFailed(error: any): Promise<void> {
    console.error('Error saving advert', error);

    if (!this.isEditMode && this.draftId) {
      this.submitPhase = 'finishing';

      const status = await firstValueFrom(
        this.propertyService.getSubmissionStatus(this.draftId).pipe(catchError(() => of(null))));

      if (status?.exists) {
        this.onSubmitSucceeded({
          responseBody: { content: { id: status.advertCode ?? status.advertId } }
        });
        return;
      }
    }

    this.isSubmitting = false;

    // Answered, just not with a yes. The draft stays, no longer interrupted.
    this.draftInterrupted = false;
    void this.saveDraftNow(true);

    this.submitError = this.describeSubmitError(error);
  }

  private describeSubmitError(error: any): string {
    const message = String(error?.message ?? '').trim();

    // HttpClient's own wording for a request that got no answer, which means
    // nothing to the person reading it.
    if (!message || /^Http failure/i.test(message) || /unknown error/i.test(message)) {
      return "Your ad couldn't be sent. Check your connection and try again - everything you entered is still here.";
    }

    return message;
  }

  get submitScreenTitle(): string {
    return this.isEditMode ? 'Saving your changes…' : 'Posting your ad…';
  }

  get submitPhaseLabel(): string {
    if (this.submitPhase === 'preparing') {
      return 'Preparing your photos…';
    }

    return this.submitPhase === 'uploading'
      ? `Uploading… ${this.uploadProgress}%`
      : 'Finishing up…';
  }

  /**
   * Back to an empty wizard: after a save, and when the URL moves to another
   * ad while this one is open.
   */
  private resetWizard(): void {
    this.restoringDraft = true;

    // Clean up preview URLs before resetting
    this.revokePhotoUrls(this.photos);

    this.propertyForm.reset({
      advertType: 0,
      title: '',
      description: '',
      featuredVideoUrl: '',
      unitNo: '',
      street: '',
      city: '',
      stateOrProvince: '',
      postalCode: '',
      // Null, not the old Kent coordinates: nothing is the honest value for
      // "no pin placed".
      lat: null,
      long: null,
      maximumValue: '',
      minimumValue: '',
      propertyType: 1,
      district: '',
      addAddressManually: false,
      preferNoAddress: false,
      searchAddress: '',
      phone: '',
      bathRooms: '',
      bedRooms: '',
      minRentalDuration: null,
      minRentalDurationOption: '',
      minRentalDurationCustom: null,
      ac: false,
      heater: false,
      solar: false,
      heatedWater: false,
      dishwasher: false,
      acType: '',
      acInstallationType: '',
      petsAllowed: false,
      flooringType: '',
      corporateFees: '',
      rentalFrequency: RENT_MONTHLY,
      buildingArea: '',
      yearBuilt: '',
      noOfStories: '',
      floorLevel: '',
      landSize: '',
      landShape: '',
      isLandApproved: false,
      zoningType: '',
      ceilingHeight: '',
      balconySize: '',
      solarType: '',
      hasWater: false,
      hasOnGridElectricity: false,
      hasCoC: false,
      hasGarage: false,
      hasStorageCage: false,
      hasElevator: false,
      isLandscaped: false,
      isArchitectureDesigned: false,
      accessRoadWidth: '',
      hasSwimmingPool: false,
      hasServantQuarters: false,
      hasParkingSpace: false,
      parkingCapacity: '',
      furnishingStatus: '',
    });
    this.photos = [];
    this.selectedAddress = null;
    this.selectedAddressId = null;
    this.selectedCityId = null;
    this.nearbyPlaceIds = [];
    this.existingProperty = null;
    this.entitlement = null;
    this.slotPurchaseError = '';
    this.submitted = false;
    this.resourceIdCounter = 1; // Reset the ResourceId counter
    this.configureFormByAdvertType(0);
    this.restoringDraft = false;
  }

  /**
   * While the ad is being sent, closing the window loses it: the server only
   * commits once the whole request has arrived. The browser's own "leave
   * site?" prompt is the one warning that can be given at that moment.
   */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    // A change still waiting on the debounce is written now, while there is
    // still a page to write it from.
    if (this.draftSaveTimer) {
      void this.saveDraftNow();
    }

    if (this.isSubmitting) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  ngOnDestroy(): void {
    // Off to another page of the site: the last change is kept.
    if (this.draftSaveTimer) {
      void this.saveDraftNow();
    }

    this.revokePhotoUrls(this.photos);
  }

  // ==================== the draft ====================

  /**
   * Opens whichever ad the URL names.
   *
   * ?draft= resumes a saved draft, new or edit. ?mode=edit&id= edits an
   * existing ad. Neither starts a new one. Asked again if the URL changes
   * while the wizard is open, which resets it first.
   */
  private async openFromParams(params: ParamMap): Promise<void> {
    const mode = (params.get('mode') || '').toLowerCase();
    const id = Number(params.get('id') || 0);
    const draftId = String(params.get('draft') || '').trim();
    const from = (params.get('from') || '').toLowerCase();
    const key = [draftId, mode, id, from].join('|');

    if (key === this.lastParamsKey) {
      return;
    }

    if (this.lastParamsKey !== null) {
      // Another ad while this one is open. What was typed is kept, then the
      // wizard starts clean.
      if (this.draftSaveTimer) {
        void this.saveDraftNow();
      }

      this.resetWizard();
      this.currentStep = 1;
      this.isPhotoStep = false;
      this.createdAdvertId = null;
      this.submitError = '';
      this.draftId = null;
    }

    this.lastParamsKey = key;
    this.isEditMode = mode === 'edit' && id > 0;
    this.editingAdvertId = this.isEditMode ? id : null;

    // Arriving from the rejection screen means this edit is an answer to a
    // moderator, so the action is a resubmission rather than a plain update.
    this.isResubmission = from === 'rejection' && this.isEditMode;

    if (draftId) {
      await this.resumeDraft(draftId);
      return;
    }

    if (this.isEditMode && this.editingAdvertId) {
      await this.startEdit(this.editingAdvertId);
      return;
    }

    await this.startCreate();
  }

  /**
   * A new ad - unless there is an unfinished one, which is offered first.
   * Starting a new one leaves the old draft where it is.
   */
  private async startCreate(): Promise<void> {
    this.beginDraft('create', this.drafts.newId());

    await this.drafts.refresh();
    const unfinished = this.drafts.unfinished();
    const latest = unfinished[0];

    if (!latest) {
      return;
    }

    const title = latest.title ? `"${latest.title}"` : 'an untitled ad';
    const resume = await this.dialog.confirm(
      unfinished.length > 1
        ? `You have ${unfinished.length} unfinished ads saved on this device. The most recent is ${title}.`
        : `You started ${title} and didn't finish it. It's saved on this device.`, {
      title: 'Continue your unfinished ad?',
      confirmText: 'Continue your unfinished ad',
      cancelText: 'Start a new one'
    });

    if (resume) {
      this.router.navigate(['/property/add'], {
        queryParams: AdvertDraftService.wizardQueryParams(latest),
        replaceUrl: true
      });
    }
  }

  /**
   * Editing an existing ad. Unsaved changes to it from before are offered
   * first; declining them starts again from the ad as it is now.
   */
  private async startEdit(advertId: number): Promise<void> {
    const earlier = await this.drafts.findEditDraft(advertId);

    if (earlier && AdvertDraftService.hasContent(earlier)) {
      const resume = await this.dialog.confirm(
        "You have changes to this ad that you haven't saved yet. They are kept on this device. Continue with them, or start again from the ad as it is now?", {
        title: 'Continue your changes?',
        confirmText: 'Continue my changes',
        cancelText: 'Start again'
      });

      if (resume) {
        this.restoreDraft(earlier);
        return;
      }

      // One edit draft per ad. Keeping the old one beside a fresh one would
      // leave two unfinished versions of the same change.
      await this.drafts.remove(earlier.id);
    }

    this.beginDraft('edit', this.drafts.newId());
    this.loadAdvertForEdit(advertId);
  }

  /**
   * Picks a saved draft up again.
   *
   * A new-ad draft is checked with the server first: if its submit went
   * through after all, the ad exists, and restoring the draft would only
   * invite posting it a second time.
   */
  private async resumeDraft(id: string): Promise<void> {
    const draft = await this.drafts.get(id);

    if (!draft) {
      await this.openMissingDraft(id);
      return;
    }

    if (draft.mode === 'create' && await this.wasAlreadyPosted(draft.id)) {
      return;
    }

    this.restoreDraft(draft);
  }

  /**
   * The URL names a draft this browser does not have: another device, cleared
   * site data, or private browsing that could not keep it.
   */
  private async openMissingDraft(id: string): Promise<void> {
    if (this.isEditMode && this.editingAdvertId) {
      this.toastr.info("Those changes aren't saved in this browser, so the ad is opened as it is now.");
      this.beginDraft('edit', this.drafts.newId());
      this.loadAdvertForEdit(this.editingAdvertId);
      return;
    }

    // The key is kept even though the draft is gone: photo slots bought
    // against it belong to it, and a new key would leave them behind.
    const key = AdvertDraftService.isDraftId(id) ? id : this.drafts.newId();
    this.beginDraft('create', key);

    if (key === id && await this.wasAlreadyPosted(key)) {
      return;
    }

    this.toastr.info("That unfinished ad isn't saved in this browser. You can fill it in again here.");
  }

  /** Whether this draft's create already went through - and if so, off to the ad. */
  private async wasAlreadyPosted(submissionKey: string): Promise<boolean> {
    // A failed check is treated as "no". Posting again is safe either way:
    // the same key returns the existing ad instead of creating another.
    const status = await firstValueFrom(
      this.propertyService.getSubmissionStatus(submissionKey).pipe(catchError(() => of(null))));

    if (!status?.exists) {
      return false;
    }

    this.draftClosed = true;
    await this.drafts.remove(submissionKey);
    this.toastr.success('Your ad was posted.');

    // The code first. Both are in the status payload, and reading the id
    // first put a row id in the address for every advert just posted.
    const target = status.advertCode ?? status.advertId;
    this.router.navigateByUrl(
      target ? advertPath(target) : '/user-profile/listings', { replaceUrl: true });
    return true;
  }

  /**
   * Puts a saved draft back on screen, at the step it was left on.
   *
   * Patched with events off and the side effects run by hand afterwards. The
   * form's own listeners clear fields as modes change - switching to a typed
   * address empties the search, and back again empties the typed one - and
   * replaying them in whatever order the keys come in would undo the restore.
   */
  private restoreDraft(draft: AdvertDraft): void {
    this.restoringDraft = true;

    try {
      this.beginDraft(draft.mode, draft.id, draft.createdAt);
      this.draftPersisted = true;
      this.draftInterrupted = draft.interrupted === true;
      this.isEditMode = draft.mode === 'edit' && !!draft.advertId;
      this.editingAdvertId = this.isEditMode ? Number(draft.advertId) : null;
      this.isResubmission = this.isEditMode && (this.isResubmission || draft.isResubmission === true);
      this.editAdvertWasLive = draft.wasLive === true;

      const form = draft.form ?? {};
      const advertType = Number(form['advertType'] || 0);

      this.propertyForm.patchValue({ advertType }, { emitEvent: false });
      this.configureFormByAdvertType(advertType);
      this.propertyForm.patchValue(form, { emitEvent: false });

      // Once more with the values in, so the rental duration controls follow
      // the restored option rather than the empty one they had a moment ago.
      this.configureFormByAdvertType(advertType);

      this.addAddressManually = form['addAddressManually'] === true;
      this.applyAddressValidators();
      this.updateFeaturedVideoPreview(form['featuredVideoUrl']);

      this.selectedAddress = draft.selectedAddress ?? null;
      this.selectedAddressId = draft.selectedAddressId ?? null;
      this.selectedCityId = draft.selectedCityId ?? null;
      this.nearbyPlaceIds = Array.isArray(draft.nearbyPlaceIds) ? [...draft.nearbyPlaceIds] : [];

      // The region pickers only show a value their list contains.
      const province = form['stateOrProvince'];
      const district = form['district'];

      if (!this.isSearchingAddress) {
        this.onProvinceFocus();
      }

      if (province) {
        this.loadDistricts(province);
      }

      if (province && district) {
        this.loadCities(province, district);
      }

      this.revokePhotoUrls(this.photos);
      this.photos = (draft.photos ?? []).map((photo): WizardPhoto => photo.kind === 'new'
        ? { key: photo.key, kind: 'new', blob: photo.blob, url: URL.createObjectURL(photo.blob), isCover: photo.isCover }
        : { key: photo.key, kind: 'existing', fileId: photo.fileId, url: photo.url, isCover: photo.isCover });
      this.ensureCover();

      // Where it was left. A submit that was cut off goes straight to the last
      // step, where the only thing left to do is press it again.
      let step = Math.min(Math.max(Number(draft.step?.currentStep) || 1, 1), 3);
      let photoStep = draft.step?.isPhotoStep === true;

      if (this.draftInterrupted) {
        step = 3;
        photoStep = true;
      }

      if (advertType < 1) {
        step = 1;
      }

      this.currentStep = step;
      this.isPhotoStep = step === 3 && photoStep;
      this.submitted = false;
    } finally {
      this.restoringDraft = false;
    }

    this.loadEntitlement();
  }

  private beginDraft(mode: AdvertDraftMode, id: string, createdAt?: string): void {
    this.draftId = id;
    this.draftMode = mode;
    this.draftCreatedAt = createdAt ?? new Date().toISOString();
    this.draftPersisted = false;
    this.draftBaseline = null;
    this.draftClosed = false;
    this.draftInterrupted = false;
    this.entitlement = null;
  }

  private canSaveDraft(): boolean {
    return !!this.draftId
      && !this.draftClosed
      && !this.restoringDraft
      && !this.isEditLoading
      && !this.isSubmitting
      && this.currentStep <= 3;
  }

  private scheduleDraftSave(): void {
    if (!this.canSaveDraft()) {
      return;
    }

    if (this.draftSaveTimer) {
      clearTimeout(this.draftSaveTimer);
    }

    this.draftSaveTimer = setTimeout(() => {
      this.draftSaveTimer = null;
      void this.saveDraftNow();
    }, AddPropertyComponent.DRAFT_SAVE_DELAY_MS);
  }

  /**
   * Writes the draft now.
   *
   * `force` writes it whatever it holds and whatever the wizard is doing -
   * for the moment before sending, and before leaving for the payment page.
   * Otherwise a new ad is only kept once it has something in it, and an edit
   * only once it differs from the ad as loaded: opening the wizard is not an
   * unfinished ad.
   *
   * The draft is built before anything is awaited, so a caller can reset the
   * form straight after calling this without the reset ending up saved.
   */
  private async saveDraftNow(force = false): Promise<boolean> {
    if (this.draftSaveTimer) {
      clearTimeout(this.draftSaveTimer);
      this.draftSaveTimer = null;
    }

    if (!this.draftId || this.draftClosed || (!force && !this.canSaveDraft())) {
      return false;
    }

    const draft = this.buildDraft();

    if (!force && !this.draftPersisted) {
      const worthKeeping = this.draftMode === 'edit'
        ? this.draftBaseline !== null && this.draftSignature() !== this.draftBaseline
        : AdvertDraftService.hasContent(draft);

      if (!worthKeeping) {
        return false;
      }
    }

    const saved = await this.drafts.save(draft);

    if (saved) {
      this.draftPersisted = true;
    } else if (!this.warnedDraftStorage && this.drafts.currentUserName()) {
      // Said once. The wizard still works; it just cannot keep anything.
      this.warnedDraftStorage = true;
      this.toastr.warning("This browser isn't letting Sewili save your ad as you go, so finish it before leaving this page.");
    }

    return saved;
  }

  private buildDraft(): AdvertDraft {
    const now = new Date().toISOString();

    return {
      id: this.draftId as string,
      mode: this.draftMode,
      advertId: this.editingAdvertId,
      userName: '',
      step: { currentStep: Math.min(this.currentStep, 3), isPhotoStep: this.isPhotoStep },
      form: this.propertyForm.getRawValue(),
      selectedAddress: this.selectedAddress,
      selectedAddressId: this.selectedAddressId,
      selectedCityId: this.selectedCityId,
      nearbyPlaceIds: [...this.nearbyPlaceIds],
      photos: this.photos.map(photo => photo.kind === 'new'
        ? { key: photo.key, kind: 'new' as const, blob: photo.blob as Blob, isCover: photo.isCover }
        : { key: photo.key, kind: 'existing' as const, fileId: photo.fileId as number, url: photo.url, isCover: photo.isCover }),
      interrupted: this.draftInterrupted,
      wasLive: this.editAdvertWasLive,
      isResubmission: this.isResubmission,
      paidPacks: this.entitlement?.packsBought ?? null,
      createdAt: this.draftCreatedAt ?? now,
      updatedAt: now
    };
  }

  /** Everything a draft records, as one string, to compare an edit with the ad as loaded. */
  private draftSignature(): string {
    return JSON.stringify({
      form: this.propertyForm.getRawValue(),
      photos: this.photos.map(photo => [photo.key, photo.isCover]),
      address: this.selectedAddressId,
      city: this.selectedCityId,
      nearby: this.nearbyPlaceIds
    });
  }

  /** Confirmed by the server: the draft has done its job. */
  private async finishDraft(): Promise<void> {
    this.draftClosed = true;

    if (this.draftSaveTimer) {
      clearTimeout(this.draftSaveTimer);
      this.draftSaveTimer = null;
    }

    if (this.draftId) {
      await this.drafts.remove(this.draftId);
    }
  }

  // ==================== photo slots ====================

  get totalSlots(): number {
    return this.entitlement?.totalSlots ?? PhotoSlotsService.FREE_SLOTS;
  }

  /** Not known counts as not maxed out: the server refuses a pack too many itself. */
  get canBuyMoreSlots(): boolean {
    return !this.entitlement || this.entitlement.packsBought < this.entitlement.maxPacks;
  }

  get showBuySlots(): boolean {
    return this.photos.length >= this.totalSlots && this.canBuyMoreSlots;
  }

  get buySlotsLabel(): string {
    const size = this.entitlement?.slotsPerPack ?? PhotoSlotsService.SLOTS_PER_PACK;
    const price = this.entitlement?.pricePerPack ?? PhotoSlotsService.PRICE_PER_PACK;
    const currency = this.entitlement?.currency ?? PhotoSlotsService.CURRENCY;

    return `Add ${size} more photo slots — ${currency} ${price.toLocaleString('en-US')}`;
  }

  get slotsFullMessage(): string {
    return this.canBuyMoreSlots
      ? `All ${this.totalSlots} photo slots on this ad are used. Add more slots or remove a photo first.`
      : `This ad already has the most photos an ad can have (${this.totalSlots}).`;
  }

  /** The ad once it exists; before that, the draft's key. */
  private slotTarget(): PhotoSlotTarget | null {
    if (this.isEditMode && this.editingAdvertId) {
      return { advertId: this.editingAdvertId };
    }

    return this.draftId ? { submissionKey: this.draftId } : null;
  }

  private loadEntitlement(): void {
    const target = this.slotTarget();

    if (!target) {
      return;
    }

    this.photoSlots.getEntitlement(target).subscribe({
      next: (entitlement) => {
        this.entitlement = entitlement;
      },
      // The free slots stand in and buying stays possible; see totalSlots.
      error: () => {
        this.entitlement = null;
      }
    });
  }

  /**
   * Off to Stripe for five more slots.
   *
   * The draft is saved first. The payment page is another site, and whatever
   * was on this one is gone by the time Stripe sends them back - to this
   * wizard, with this draft named in the URL.
   */
  async buyPhotoSlots(): Promise<void> {
    const target = this.slotTarget();

    if (this.isBuyingSlots || !target || !this.draftId) {
      return;
    }

    this.isBuyingSlots = true;
    this.slotPurchaseError = '';
    let leaving = false;

    try {
      const saved = await this.saveDraftNow(true);

      if (!saved) {
        const goAnyway = await this.dialog.confirm(
          "This browser isn't letting Sewili save your ad, so what you've entered here will be gone when you come back from the payment page. The photo slots you buy will still belong to this ad.", {
          title: "Your ad can't be saved here",
          confirmText: 'Go to payment anyway',
          cancelText: 'Stay here'
        });

        if (!goAnyway) {
          return;
        }
      }

      const checkout = await firstValueFrom(this.photoSlots.checkout(target, 1, this.draftReturnPath()));

      if (!checkout?.checkoutUrl) {
        this.slotPurchaseError = 'The payment page could not be opened. Please try again.';
        return;
      }

      leaving = true;
      window.location.href = checkout.checkoutUrl;
    } catch (error: any) {
      console.error('Error starting photo slot checkout', error);
      this.slotPurchaseError = String(error?.message || '').trim() || 'The payment page could not be opened. Please try again.';
    } finally {
      if (!leaving) {
        this.isBuyingSlots = false;
      }
    }
  }

  /** Back to this wizard with this draft, for the payment page's return. */
  private draftReturnPath(): string {
    const params = new URLSearchParams({ draft: String(this.draftId) });

    if (this.isEditMode && this.editingAdvertId) {
      params.set('mode', 'edit');
      params.set('id', String(this.editingAdvertId));
    }

    if (this.isResubmission) {
      params.set('from', 'rejection');
    }

    return '/property/add?' + params.toString();
  }

  handleChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
  }

  onProvinceFocus() {
    this.provinceInput$.next('');
  }

  onDistrictFocus() {
    const province = this.propertyForm.get('stateOrProvince')?.value;
    if (!province) {
      return;
    }
    this.loadDistricts(province);
  }

  onProvinceSearch(event: any) {
    const term = event.term || '';
    this.provinceInput$.next(term);
  }

  onCitySelectionChange(event: any): void {
    this.selectedCityId = event ? event.cityId : null;
  }

  fetchProvinces(term: string) {
    return this.masterLocationService.getProvinces(term);
  }

  loadDistricts(provinceName: string) {
    this.districtLoading = true;
    this.fetchDistricts(provinceName, '').subscribe(districts => {
      this.districtList = districts;
      this.districtLoading = false;
      // The picker stores nameEn (bindValue), so that is what the value is
      // compared with. Comparing with the display name wiped every district
      // whenever the two differ - in Sinhala, always. And an empty value is
      // left alone: setting '' over '' still fires the district's handler,
      // which then emptied the city.
      const selectedDistrict = this.propertyForm.get('district')?.value;
      const districtExists = districts.some((d: any) => (d?.nameEn ?? d?.name) === selectedDistrict || d?.name === selectedDistrict);
      if (selectedDistrict && !districtExists) {
        this.propertyForm.get('district')?.setValue('');
      }
    });
  }

  loadCities(provinceName: string, districtName: string) {
    this.cityLoading = true;
    this.fetchCities(provinceName, districtName, '').subscribe(cities => {
      this.cityList = cities;
      this.cityLoading = false;
      const selectedCity = this.propertyForm.get('city')?.value;
      const cityExists = cities.some((c: any) => (c?.nameEn ?? c?.name) === selectedCity || c?.name === selectedCity);
      if (selectedCity && !cityExists) {
        this.propertyForm.get('city')?.setValue('');
      }
    });
  }

  // ==================== the address picker ====================

  /**
   * Which of the three address modes is on.
   *
   * They are ordered, not independent: withholding the address wins over
   * entering it by hand, which wins over searching for one. Treating them as
   * three unrelated booleans is how a form ends up in two modes at once.
   */
  get preferNoAddress(): boolean {
    return this.propertyForm.get('preferNoAddress')?.value === true;
  }

  get isSearchingAddress(): boolean {
    return !this.preferNoAddress && !this.addAddressManually;
  }

  get isTypingAddress(): boolean {
    return !this.preferNoAddress && this.addAddressManually;
  }

  /**
   * Puts required-ness where the visible fields are.
   *
   * Run on every mode change rather than inline in each branch, because with
   * three modes the rule is a function of the mode rather than a thing to
   * toggle - and a control that is required while hidden is a form that
   * refuses to submit without saying why.
   */
  private applyAddressValidators(): void {
    // Street and unit: only when somebody is actually typing one. Withheld
    // addresses have them generated server-side.
    const street = this.isTypingAddress ? [Validators.required] : [];

    // City and province: required in both of those modes. A listing with no
    // location at all cannot be searched for and helps nobody - which is the
    // whole reason the withheld option keeps them.
    const region = this.isSearchingAddress ? [] : [Validators.required];

    this.setValidators('unitNo', street);
    this.setValidators('street', street);
    this.setValidators('postalCode', street);
    this.setValidators('city', region);
    this.setValidators('stateOrProvince', region);
  }

  private setValidators(name: string, validators: any[]): void {
    const control = this.propertyForm.get(name);

    if (!control) {
      return;
    }

    control.setValidators(validators.length ? validators : null);
    control.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Fills the form in from a chosen address, hidden fields included.
   *
   * All of it, not just what is on screen: the city id and the coordinates are
   * what the advert is actually saved with, and a form showing the right
   * address while carrying the wrong id is worse than one showing nothing.
   */
  onSelectAddress(selected: AddressSuggestion | null, askAboutProperty = true): void {
    this.selectedAddress = selected ?? null;
    this.selectedAddressId = selected?.id ?? null;
    this.existingProperty = null;
    this.scheduleDraftSave();

    if (!selected) {
      return;
    }

    this.propertyForm.patchValue({
      unitNo: selected.unit ?? '',
      street: selected.street ?? '',
      city: selected.cityName ?? '',
      district: selected.district ?? '',
      stateOrProvince: selected.stateOrProvince ?? '',
      postalCode: selected.postalCode ?? '',
      lat: selected.lat ?? null,
      long: selected.long ?? null
    }, { emitEvent: false });

    this.selectedCityId = selected.cityId ?? null;

    // Ask before they describe a house that is already described. Not when an
    // edit puts the advert's own address back: the property there is its own.
    if (askAboutProperty) {
      this.checkForExistingProperty(selected.id);
    }
  }

  /**
   * "There is already a property here - is this an advert for that one?"
   *
   * Asked on selection rather than on submit, because on submit it is too
   * late: the person has already filled in forty fields describing a property
   * the answer would have filled in for them.
   *
   * A failure is silent. The advert endpoint reuses the property at an address
   * either way - it always has - so not being able to ask costs the offer to
   * prefill, and nothing else.
   */
  private checkForExistingProperty(addressId: number): void {
    this.isCheckingAddress = true;

    this.addresses.propertyAt(addressId).subscribe(result => {
      this.isCheckingAddress = false;

      if (result?.exists && result.property) {
        this.existingProperty = result.property;
      }
    });
  }

  /**
   * Fills the property fields in from the one already at this address.
   *
   * Only the fields that describe the building, and only where they hold
   * something. The price, the title and the description are this advert's
   * own - two people letting the same flat are not making the same offer -
   * and copying them would put a stranger's words in somebody's listing.
   */
  attachToExistingProperty(property: ExistingProperty): void {
    const patch: any = {};

    if (property.bedRooms != null) { patch.bedRooms = property.bedRooms; }
    if (property.bathRooms != null) { patch.bathRooms = property.bathRooms; }
    if (property.yearBuilt != null) { patch.yearBuilt = property.yearBuilt; }
    if (property.noOfStories != null) { patch.noOfStories = property.noOfStories; }

    // Stored in square metres, shown in whichever unit this account reads.
    if (property.squareMeter != null || property.squareFeet != null) {
      patch.buildingArea = this.storedAreaToInput(property.squareMeter, property.squareFeet);
    }

    if (property.landSize != null) {
      patch.landSize = this.units.round(
        this.units.fromSquareMetres(property.landSize, this.units.landUnit()));
    }

    const propertyType = this.parsePropertyTypeValue(property.propertyType);

    if (propertyType) {
      patch.propertyType = propertyType;
    }

    this.propertyForm.patchValue(patch);
    this.existingProperty = null;
    this.toastr.success('Property details filled in from the existing record.');
  }

  /** Closes the dialog and leaves what they typed alone. */
  dismissExistingProperty(): void {
    this.existingProperty = null;
  }

  // ---------- the map ----------

  /**
   * Whether to offer the map at all.
   *
   * Only once there is an address to place. Offering it over an empty form
   * invites dropping a pin in a field and calling that the address.
   */
  get canPlaceOnMap(): boolean {
    if (this.preferNoAddress) {
      return false;
    }

    if (this.isSearchingAddress) {
      return !!this.selectedAddress;
    }

    return !!(this.propertyForm.get('street')?.value && this.propertyForm.get('city')?.value);
  }

  get hasMapPoint(): boolean {
    const lat = this.propertyForm.get('lat')?.value;
    const long = this.propertyForm.get('long')?.value;

    return !!(lat && long);
  }

  /** The address, as one line, for the map's header. */
  get addressLabel(): string {
    if (this.selectedAddress?.displayName) {
      return this.selectedAddress.displayName;
    }

    const form = this.propertyForm.value;

    return [form.unitNo, form.street, form.city, form.district, form.stateOrProvince]
      .map((part: any) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  openMap(): void {
    const lat = this.propertyForm.get('lat')?.value;
    const long = this.propertyForm.get('long')?.value;

    this.mapPoint = lat && long ? { lat: String(lat), long: String(long) } : null;
    this.isMapOpen = true;
  }

  onMapConfirmed(point: MapPoint): void {
    this.propertyForm.patchValue({ lat: point.lat, long: point.long });
    this.isMapOpen = false;
    this.toastr.success('Location saved.');

    // Straight on to what is around it.
    //
    // Here rather than at submit: this question depends on nothing but the
    // pin, and asking now - while the person is still thinking about where the
    // property is - gets a better answer than asking at the end of a long form
    // when they only want to be finished.
    this.nearbyLat = Number(point.lat);
    this.nearbyLong = Number(point.long);

    if (Number.isFinite(this.nearbyLat) && Number.isFinite(this.nearbyLong)) {
      this.isNearbyOpen = true;
    }
  }

  /**
   * The places the advertiser confirmed are near this listing.
   *
   * Held on the form rather than saved as they are picked: the advert does not
   * exist yet, so there is nothing to attach them to. They travel with the
   * create request and the server writes the join rows once it has an id.
   */
  nearbyPlaceIds: number[] = [];
  isNearbyOpen = false;
  nearbyLat = 0;
  nearbyLong = 0;

  onNearbySaved(placeIds: number[]): void {
    this.nearbyPlaceIds = placeIds;
    this.scheduleDraftSave();
    this.isNearbyOpen = false;

    this.toastr.success(
      placeIds.length
        ? placeIds.length + ' nearby ' + (placeIds.length === 1 ? 'place' : 'places') + ' added.'
        : 'No nearby places added.');
  }

  onNearbyDismissed(): void {
    this.isNearbyOpen = false;
  }

  /** Re-opens the panel without making somebody move the pin again. */
  openNearby(): void {
    const lat = Number(this.propertyForm.get('lat')?.value);
    const long = Number(this.propertyForm.get('long')?.value);

    if (!Number.isFinite(lat) || !Number.isFinite(long) || (!lat && !long)) {
      this.toastr.info('Place the pin on the map first.');
      return;
    }

    this.nearbyLat = lat;
    this.nearbyLong = long;
    this.isNearbyOpen = true;
  }

  onMapDismissed(): void {
    this.isMapOpen = false;
  }

  clearMapPoint(): void {
    this.propertyForm.patchValue({ lat: null, long: null });
  }

  onSearchAddress(event: { term: string; items: any[] }) {
    this.searchAddressInput$.next(event.term);
  }

  /**
   * Suggestions for what has been typed so far.
   *
   * Through the service, which reads the gateway address out of the
   * environment. This used to POST to a hardcoded http://localhost:7002, which
   * bypassed the gateway entirely and could only have worked on the machine it
   * was written on.
   */
  fetchAddressResults(address: string) {
    return this.addresses.suggest(address, 10);
  }

  fetchDistricts(provinceName: string, term: string) {
    return this.masterLocationService.searchDistricts(provinceName, term);
  }

  fetchCities(provinceName: string, districtName: string, term: string) {
    return this.masterLocationService.searchCities(provinceName, districtName, term);
  }

  onDistrictSearch(event: any) {
    const term = event.term || '';
    this.districtInput$.next(term);
  }

  onCitySearch(event: any) {
    const term = event.term || '';
    this.cityInput$.next(term);
  }

  onCityFocus() {
    const province = this.propertyForm.get('stateOrProvince')?.value;
    const district = this.propertyForm.get('district')?.value;
    if (province && district) {
      this.loadCities(province, district);
    }
  }

  private updateFeaturedVideoPreview(rawValue: unknown): void {
    this.featuredVideoPreview = null;
    this.featuredVideoPreviewType = null;
    this.featuredVideoPreviewError = null;

    const firstUrl = this.extractFirstUrl(rawValue);
    if (!firstUrl) {
      return;
    }

    const parsed = this.tryParseUrl(firstUrl);
    if (!parsed) {
      this.featuredVideoPreviewError = 'Enter a valid URL to preview.';
      return;
    }

    const youtubeId = this.extractYoutubeId(parsed);
    if (youtubeId) {
      this.featuredVideoPreviewType = 'youtube';
      this.featuredVideoPreview = this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${youtubeId}`);
      return;
    }

    const vimeoId = this.extractVimeoId(parsed);
    if (vimeoId) {
      this.featuredVideoPreviewType = 'vimeo';
      this.featuredVideoPreview = this.sanitizer.bypassSecurityTrustResourceUrl(`https://player.vimeo.com/video/${vimeoId}`);
      return;
    }

    if (this.isDirectVideoFile(parsed)) {
      this.featuredVideoPreviewType = 'direct';
      this.featuredVideoPreview = this.sanitizer.bypassSecurityTrustResourceUrl(firstUrl);
      return;
    }

    this.featuredVideoPreviewError = 'Preview is available for YouTube, Vimeo, or direct video files (mp4/webm/ogg/m3u8).';
  }

  private extractFirstUrl(rawValue: unknown): string | null {
    const text = String(rawValue ?? '').trim();
    if (!text) {
      return null;
    }
    const token = text.split(/[\n,;]+/g).map(item => item.trim()).find(item => item !== '');
    if (!token) {
      return null;
    }
    if (/^https?:\/\//i.test(token)) {
      return token;
    }
    if (/^www\./i.test(token)) {
      return `https://${token}`;
    }
    return token;
  }

  private tryParseUrl(value: string): URL | null {
    try {
      return new URL(value);
    } catch {
      return null;
    }
  }

  private extractYoutubeId(url: URL): string | null {
    const host = url.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      return url.pathname.split('/').filter(Boolean)[0] || null;
    }

    if (!host.includes('youtube.com')) {
      return null;
    }

    const v = url.searchParams.get('v');
    if (v) {
      return v;
    }

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'embed' || parts[0] === 'shorts') {
      return parts[1] || null;
    }

    return null;
  }

  private extractVimeoId(url: URL): string | null {
    if (!url.hostname.toLowerCase().includes('vimeo.com')) {
      return null;
    }

    const parts = url.pathname.split('/').filter(Boolean);
    const id = parts.reverse().find(part => /^\d+$/.test(part));
    return id || null;
  }

  private isDirectVideoFile(url: URL): boolean {
    return /\.(mp4|webm|ogg|m3u8)(\?.*)?$/i.test(url.pathname + url.search);
  }

  get isFormLocked(): boolean {
    return !this.isAdvertTypeSelected();
  }

  isAdvertTypeSelected(): boolean {
    return Number(this.propertyForm?.get('advertType')?.value || 0) > 0;
  }

  isRentalOnly(): boolean {
    return Number(this.propertyForm?.get('advertType')?.value || 0) === 1;
  }

  isRentalType(): boolean {
    const advertType = Number(this.propertyForm?.get('advertType')?.value || 0);
    return advertType === 1 || advertType === 4;
  }

  shouldShowMaxPrice(): boolean {
    return !this.isRentalOnly();
  }

  /**
   * The four periods a rent can be quoted in.
   *
   * `months` is what each one is worth as a fraction of a month, and it is the
   * whole of the conversion: a week is 12/52 of an average month rather than a
   * quarter of one, because twelve months of four weeks is forty-eight weeks
   * and a year is fifty-two. Quoting a weekly rent as a quarter of the monthly
   * one understates the year by a month.
   */
  readonly rentalFrequencyOptions: {
    value: number;
    label: string;
    suffix: string;
    months: number;
  }[] = [
    { value: 1, label: 'form.freqWeekly', suffix: 'form.perWeek', months: 12 / 52 },
    { value: 2, label: 'form.freqMonthly', suffix: 'form.perMonth', months: 1 },
    { value: 3, label: 'form.freqQuarterly', suffix: 'form.perQuarter', months: 3 },
    { value: 4, label: 'form.freqYearly', suffix: 'form.perYear', months: 12 }
  ];

  selectedRentalFrequency(): number {
    return Number(this.propertyForm?.get('rentalFrequency')?.value || RENT_MONTHLY);
  }

  isRentalFrequency(value: number): boolean {
    return this.selectedRentalFrequency() === value;
  }

  /** The "per month" that sits beside the rent box and its preview. */
  rentPeriodSuffix(): string {
    const chosen = this.rentalFrequencyOptions
      .find(option => option.value === this.selectedRentalFrequency());

    return chosen?.suffix ?? 'form.perMonth';
  }

  /**
   * Chooses a period and restates the rent in it.
   *
   * The amount moves with the choice rather than staying put: somebody who has
   * typed a monthly rent and then picks Weekly meant to quote the same tenancy
   * by the week, not to charge the monthly figure every week. Leaving the
   * number alone is how a property ends up advertised at four times its rent.
   *
   * It is a conversion, not a rule - the box stays editable, so a rounded
   * figure can be replaced with the real one.
   */
  selectRentalFrequency(value: number): void {
    if (this.isFormLocked) {
      return;
    }

    const control = this.propertyForm.get('rentalFrequency');
    const previous = this.selectedRentalFrequency();

    if (!control || control.disabled || previous === value) {
      return;
    }

    control.setValue(value);
    control.markAsTouched();
    this.restateRent(previous, value);
  }

  /**
   * The rent, in the period just chosen.
   *
   * Rounded to whole currency units because a rent is quoted that way, and
   * because the alternative is a weekly figure with four decimal places on it.
   *
   * The rounding is not quite reversible on the weekly step: 45,000 a month is
   * 10,385 a week, and that reads back as 45,002. Two rupees on a month's rent,
   * from a figure the advertiser can overwrite, is the right side of that
   * trade - the wrong side is publishing 10,384.6153.
   */
  private restateRent(fromFrequency: number, toFrequency: number): void {
    const control = this.propertyForm.get('minimumValue');
    const amount = Number(control?.value);

    if (!control || !Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const from = this.monthsFor(fromFrequency);
    const to = this.monthsFor(toFrequency);

    if (from <= 0 || to <= 0) {
      return;
    }

    control.setValue(Math.round(amount * (to / from)));
  }

  private monthsFor(frequency: number): number {
    return this.rentalFrequencyOptions
      .find(option => option.value === frequency)?.months ?? 1;
  }

  get filteredPropertyTypes() {
    if (this.isRentalOnly()) {
      return this.propertyTypes.filter(type => type.value !== 6 && type.value !== 7);
    }
    return this.propertyTypes;
  }

  get selectablePropertyTypes() {
    return this.filteredPropertyTypes.filter(type => type.value !== 0);
  }

  getAdvertTypeIcon(value: number): string {
    switch (value) {
      case 1:
        return 'mdi-key-variant';
      case 2:
        return 'mdi-gavel';
      case 3:
        return 'mdi-home-city';
      case 4:
        return 'mdi-gavel';
      default:
        return 'mdi-tag-outline';
    }
  }

  getPropertyTypeIcon(value: number): string {
    switch (value) {
      case 1:
        return 'mdi-home';
      case 2:
        return 'mdi-office-building';
      case 3:
        return 'mdi-door';
      case 4:
        return 'mdi-store';
      case 5:
        return 'mdi-domain';
      case 6:
        return 'mdi-forest';
      case 7:
        return 'mdi-map';
      case 8:
        return 'mdi-home-modern';
      case 9:
        return 'mdi-home-floor-1';
      case 10:
        return 'mdi-bed';
      case 11:
        return 'mdi-sofa';
      default:
        return 'mdi-home-outline';
    }
  }

  /**
   * Sale by auction is not open yet: its card is shown, marked "coming soon", and cannot be chosen. An advert that
   * already is an auction (opened to edit) keeps its type - it must stay saveable as what it is.
   */
  isAdvertTypeComingSoon(value: number): boolean {
    return value === 2 && Number(this.propertyForm.get('advertType')?.value) !== 2;
  }

  selectAdvertType(value: number): void {
    if (this.isAdvertTypeComingSoon(value)) return;
    this.propertyForm.get('advertType')?.setValue(value);
    this.propertyForm.get('advertType')?.markAsTouched();
  }

  selectPropertyType(value: number): void {
    this.propertyForm.get('propertyType')?.setValue(value);
    this.propertyForm.get('propertyType')?.markAsTouched();
  }

  // Each step change is saved with the draft, so a resumed ad opens where it
  // was left rather than at the start.

  goToStep2(): void {
    this.submitted = true;
    if (!this.isAdvertTypeSelected()) {
      return;
    }
    this.currentStep = 2;
    this.submitted = false;
    this.scheduleDraftSave();
  }

  goBackToStep1(): void {
    this.currentStep = 1;
    this.scheduleDraftSave();
  }

  goToStep3(): void {
    this.submitted = true;
    if (!this.isAdvertTypeSelected()) {
      this.currentStep = 1;
      return;
    }

    const propertyType = Number(this.propertyForm.get('propertyType')?.value || 0);
    if (propertyType <= 0) {
      return;
    }

    this.currentStep = 3;
    this.isPhotoStep = false;
    this.submitted = false;
    this.scheduleDraftSave();
  }

  goBackToStep2(): void {
    this.currentStep = 2;
    this.isPhotoStep = false;
    this.scheduleDraftSave();
  }

  goToPhotoStep(): void {
    this.submitted = true;
    this.propertyForm.markAllAsTouched();
    if (!this.isDetailsStepValid()) {
      return;
    }
    this.isPhotoStep = true;
    this.submitted = false;

    // Asked on every visit, so slots bought since - in another tab, say -
    // are counted.
    this.loadEntitlement();
    this.scheduleDraftSave();
  }

  goBackToDetailsStep(): void {
    this.isPhotoStep = false;
    this.scheduleDraftSave();
  }

  private openInspectionModal(arg: DateClickArg): void {
    if (!this.createdAdvertId) {
      return;
    }

    const start = new Date(arg.date);
    const now = new Date();

    if (start.getTime() < now.getTime()) {
      this.inspectionStatusError = 'You cannot schedule inspections in the past.';
      this.inspectionStatusMessage = '';
      return;
    }

    const end = new Date(start);
    end.setHours(end.getHours() + 1);

    this.inspectionStatusError = '';
    this.inspectionForm.patchValue({
      startDateTime: this.toDateTimeLocal(start),
      endDateTime: this.toDateTimeLocal(end)
    });

    this.showInspectionModal = true;
  }

  closeInspectionModal(): void {
    this.showInspectionModal = false;
    this.inspectionForm.reset();
  }

  scheduleInspection(): void {
    this.inspectionForm.markAllAsTouched();
    if (this.inspectionForm.invalid || !this.createdAdvertId) {
      return;
    }

    const startDate = new Date(String(this.inspectionForm.value.startDateTime || ''));
    const endDate = new Date(String(this.inspectionForm.value.endDateTime || ''));

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      this.inspectionStatusError = 'Please provide valid start and end date/time.';
      this.inspectionStatusMessage = '';
      return;
    }

    const now = new Date();
    if (startDate.getTime() < now.getTime()) {
      this.inspectionStatusError = 'Start date/time cannot be in the past.';
      this.inspectionStatusMessage = '';
      return;
    }

    if (endDate <= startDate) {
      this.inspectionStatusError = 'End date/time must be after start date/time.';
      this.inspectionStatusMessage = '';
      return;
    }

    this.isSchedulingInspection = true;
    this.inspectionStatusError = '';
    this.inspectionStatusMessage = '';

    const payload: ScheduleAdvertInspectionsDto = {
      AdvertId: this.createdAdvertId,
      InspectionDates: [
        {
          StartDate: startDate.toISOString(),
          EndDate: endDate.toISOString()
        }
      ]
    };

    this.advertService.scheduleInspections(payload).subscribe({
      next: (response: any) => {
        const items = this.extractScheduledInspections(response?.responseBody?.content);
        this.scheduledInspectionEvents = items.map((item) => ({
          id: String(item.id),
          title: 'Inspection Slot',
          start: item.startDate,
          end: item.endDate,
          classNames: ['inspection-event']
        }));

        if (this.scheduledInspectionEvents.length === 0) {
          this.scheduledInspectionEvents = [
            {
              title: 'Inspection Slot',
              start: startDate.toISOString(),
              end: endDate.toISOString(),
              classNames: ['inspection-event']
            }
          ];
        }

        this.inspectionCalendarOptions = {
          ...this.inspectionCalendarOptions,
          events: [...this.scheduledInspectionEvents]
        };

        this.isSchedulingInspection = false;
        this.inspectionStatusMessage = 'Inspection slot scheduled successfully.';
        this.inspectionStatusError = '';
        this.closeInspectionModal();
      },
      error: (error: any) => {
        this.isSchedulingInspection = false;
        this.inspectionStatusError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Failed to schedule inspection.'
        ).trim();
      }
    });
  }

  skipInspectionStep(): void {
    if (this.createdAdvertId) {
      // createdAdvertId stays numeric because the inspection and promotion
      // endpoints take the row id. Only the address uses the code.
      this.router.navigateByUrl(
        advertPath(this.createdAdvertCode || this.createdAdvertId));
      return;
    }
    this.router.navigate(['/advert/explore']);
  }

  finishInspectionStep(): void {
    this.skipInspectionStep();
  }

  get inspectionMinDateTime(): string {
    return this.toDateTimeLocal(new Date());
  }

  private extractScheduledInspections(content: any): Array<{ id: number; startDate: string; endDate: string }> {
    const list = Array.isArray(content)
      ? content
      : Array.isArray(content?.inspectionSlots)
        ? content.inspectionSlots
        : Array.isArray(content?.InspectionSlots)
          ? content.InspectionSlots
          : Array.isArray(content?.inspections)
            ? content.inspections
            : Array.isArray(content?.Inspections)
              ? content.Inspections
              : [];

    return list.map((item: any) => ({
      id: Number(item?.inspectionId ?? item?.InspectionId ?? item?.id ?? item?.Id ?? 0),
      startDate: String(item?.startDate ?? item?.StartDate ?? ''),
      endDate: String(item?.endDate ?? item?.EndDate ?? '')
    }));
  }

  private toDateTimeLocal(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }

  private onMinRentalDurationOptionChange(value: string): void {
    const minRentalDurationControl = this.propertyForm.get('minRentalDuration');
    const customControl = this.propertyForm.get('minRentalDurationCustom');

    if (!minRentalDurationControl || !customControl) {
      return;
    }

    if (value === 'custom') {
      minRentalDurationControl.setValue(customControl.value);
      customControl.setValidators([Validators.required, Validators.min(2)]);
      customControl.enable({ emitEvent: false });
    } else {
      customControl.setValue(null, { emitEvent: false });
      customControl.clearValidators();
      customControl.disable({ emitEvent: false });
      minRentalDurationControl.setValue(value ? Number(value) : null, { emitEvent: false });
    }

    customControl.updateValueAndValidity({ emitEvent: false });
    minRentalDurationControl.updateValueAndValidity({ emitEvent: false });
  }

  onCustomRentalDurationInput(): void {
    const customValue = this.propertyForm.get('minRentalDurationCustom')?.value;
    this.propertyForm.get('minRentalDuration')?.setValue(
      customValue === '' || customValue === null || customValue === undefined ? null : Number(customValue),
      { emitEvent: false }
    );
    this.propertyForm.get('minRentalDuration')?.updateValueAndValidity({ emitEvent: false });
  }

  private configureFormByAdvertType(advertType: number): void {
    if (!this.propertyForm) {
      return;
    }

    const controlNames = Object.keys(this.propertyForm.controls).filter(name => name !== 'advertType');

    if (advertType < 1) {
      controlNames.forEach(name => {
        this.propertyForm.get(name)?.disable({ emitEvent: false });
      });
      return;
    }

    controlNames.forEach(name => {
      this.propertyForm.get(name)?.enable({ emitEvent: false });
    });

    const propertyTypeControl = this.propertyForm.get('propertyType');
    const selectedPropertyType = Number(propertyTypeControl?.value ?? 0);
    if (advertType === 1 && this.isLandPropertyType(selectedPropertyType)) {
      propertyTypeControl?.setValue(0, { emitEvent: false });
    }

    const minimumValueControl = this.propertyForm.get('minimumValue');
    const maximumValueControl = this.propertyForm.get('maximumValue');
    const minRentalDurationControl = this.propertyForm.get('minRentalDuration');
    const minRentalDurationOptionControl = this.propertyForm.get('minRentalDurationOption');
    const minRentalDurationCustomControl = this.propertyForm.get('minRentalDurationCustom');
    const inspectionRequiredControl = this.propertyForm.get('isInspectionRequired');

    minimumValueControl?.setValidators([Validators.required, Validators.min(0)]);

    if (advertType === 1) {
      maximumValueControl?.setValue('', { emitEvent: false });
      maximumValueControl?.clearValidators();
      maximumValueControl?.disable({ emitEvent: false });
    } else {
      maximumValueControl?.enable({ emitEvent: false });
      maximumValueControl?.clearValidators();
    }

    if (advertType === 1 || advertType === 4) {
      minRentalDurationOptionControl?.setValidators([Validators.required]);
      minRentalDurationControl?.setValidators([Validators.required, Validators.min(0.5)]);
      minRentalDurationOptionControl?.enable({ emitEvent: false });
      minRentalDurationControl?.enable({ emitEvent: false });
      this.onMinRentalDurationOptionChange(String(minRentalDurationOptionControl?.value || ''));
      inspectionRequiredControl?.enable({ emitEvent: false });
    } else {
      // A sale has no application to hold back, so the box goes away and takes
      // its value with it. Otherwise switching Rental to Sale halfway through
      // leaves a tick nobody can see, on a flag the server would refuse anyway.
      inspectionRequiredControl?.setValue(false, { emitEvent: false });
      inspectionRequiredControl?.disable({ emitEvent: false });

      minRentalDurationOptionControl?.setValue('', { emitEvent: false });
      minRentalDurationOptionControl?.clearValidators();
      minRentalDurationOptionControl?.disable({ emitEvent: false });
      minRentalDurationControl?.setValue(null, { emitEvent: false });
      minRentalDurationControl?.clearValidators();
      minRentalDurationControl?.disable({ emitEvent: false });
      minRentalDurationCustomControl?.setValue(null, { emitEvent: false });
      minRentalDurationCustomControl?.clearValidators();
      minRentalDurationCustomControl?.disable({ emitEvent: false });
    }

    minimumValueControl?.updateValueAndValidity({ emitEvent: false });
    maximumValueControl?.updateValueAndValidity({ emitEvent: false });
    minRentalDurationControl?.updateValueAndValidity({ emitEvent: false });
    minRentalDurationOptionControl?.updateValueAndValidity({ emitEvent: false });
    minRentalDurationCustomControl?.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * The advert's address, put back the way an edit needs it.
   *
   * An address the advert already has is shown as chosen - exactly as if it
   * had just been picked from the search - so nothing has to be typed again,
   * and the advert keeps its address row unless the person picks another.
   * Every edit used to open in the typed-address mode instead, which made a
   * unit number and a postal code required for adverts that never had either,
   * and Next refused them with no word about which field was wrong.
   *
   * A withheld address stays withheld, with its province, district and city in
   * the pickers. Those are set without the change handlers that clear a child
   * whenever its parent changes: the handlers are for a person choosing a new
   * province, and here they emptied the district and city the advert had.
   */
  private applyEditAddress(address: any, advert: any): void {
    const withheld = (address?.hasExactAddress ?? advert?.hasExactAddress) === false;
    const addressId = Number(address?.id ?? 0);
    const typed = !withheld && !(addressId > 0);

    const region = {
      stateOrProvince: String(address?.stateOrProvince ?? '').trim(),
      district: String(address?.district ?? '').trim(),
      city: String(address?.cityName ?? address?.city ?? '').trim()
    };

    this.propertyForm.patchValue({ preferNoAddress: withheld, addAddressManually: typed }, { emitEvent: false });
    this.addAddressManually = typed;
    this.applyAddressValidators();

    if (!withheld && !typed) {
      const unit = String(address?.unit ?? '').trim();
      const street = String(address?.street ?? '').trim();

      const chosen: AddressSuggestion = {
        id: addressId,
        displayName: [unit, street, region.city, region.district, region.stateOrProvince].filter(Boolean).join(', '),
        unit,
        street,
        name: address?.name ?? null,
        cityName: region.city || null,
        cityId: Number(address?.cityId) || null,
        district: region.district || null,
        stateOrProvince: region.stateOrProvince || null,
        postalCode: address?.postalCode ?? null,
        country: address?.country ?? null,
        lat: address?.lat ?? null,
        long: address?.long ?? null
      };

      // The search box shows what it holds, and it only holds what its list has.
      this.addressResults = [chosen];
      this.propertyForm.get('searchAddress')?.setValue(chosen, { emitEvent: false });
      this.onSelectAddress(chosen, false);
      return;
    }

    this.propertyForm.patchValue(region, { emitEvent: false });
    this.selectedCityId = Number(address?.cityId) || null;

    // The pickers only show a value their list contains.
    this.onProvinceFocus();

    if (region.stateOrProvince) {
      this.loadDistricts(region.stateOrProvince);
    }

    if (region.stateOrProvince && region.district) {
      this.loadCities(region.stateOrProvince, region.district);
    }
  }

  /**
   * "Please fill all required fields" said which ones. On a long form whose
   * missing field may be scrolled out of sight - or hidden in a mode the person
   * is not in - the general sentence left them hunting.
   */
  private requiredFieldsMessage(): string {
    const labels: Record<string, string> = {
      advertType: 'Advert type',
      propertyType: 'Property type',
      title: 'Title',
      description: 'Description',
      minimumValue: 'Min price',
      maximumValue: 'Maximum price',
      phone: 'Phone',
      unitNo: 'Unit / house no.',
      street: 'Street',
      postalCode: 'Postal code',
      city: 'City',
      stateOrProvince: 'Province',
      district: 'District',
      minRentalDuration: 'Minimum rental period',
      minRentalDurationOption: 'Minimum rental period',
      minRentalDurationCustom: 'Minimum rental period',
      featuredVideoUrl: 'Video link'
    };

    const missing = Object.keys(this.propertyForm.controls)
      .filter((name) => this.propertyForm.get(name)?.invalid)
      .map((name) => labels[name] ?? name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()));

    const unique = Array.from(new Set(missing));

    return unique.length > 0
      ? `Please check: ${unique.join(', ')}.`
      : 'Please fill all required fields correctly.';
  }

  private isDetailsStepValid(): boolean {
    this.propertyForm.markAllAsTouched();

    if (this.propertyForm.invalid) {
      this.toastr.error(this.requiredFieldsMessage());
      return false;
    }

    // Asked of the mode, the same way the final submit asks it. This used to
    // read "not typing, so it must be searching" - which forgot the third mode:
    // with "I prefer not to add the address" ticked, nobody is typing and
    // nobody is searching, so Next demanded a search result from a search box
    // that was not even on the screen. A withheld address needs only the city
    // and province, which the form already requires; the server makes up the
    // unit and street.
    if (this.isSearchingAddress && !this.selectedAddress) {
      this.toastr.error('Please select an address from the search results.');
      return false;
    }

    return true;
  }

  private toNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private toNullableString(value: unknown): string | null {
    const normalized = String(value ?? '').trim();
    return normalized === '' ? null : normalized;
  }

  private toNullableInteger(value: unknown): number | null {
    const parsed = this.toNullableNumber(value);
    return parsed === null ? null : Math.trunc(parsed);
  }

  private toNullableFloat(value: unknown): number | null {
    return this.toNullableNumber(value);
  }

  // ---------- promotion (step 4) ----------

  /**
   * What the seller can buy for this advert.
   *
   * Loaded once the advert exists, because until then there is nothing to
   * promote. Empty when the price list could not be read, and the step then
   * offers only to carry on - a pricing panel that failed to load must not
   * block somebody finishing their listing.
   */
  featureOptions: AdvertFeatureOption[] = [];
  isLoadingFeatures = false;
  selectedFeatureCode: string | null = null;

  private loadFeatureOptions(): void {
    this.isLoadingFeatures = true;

    this.advertFeatures.getOptions().subscribe((options) => {
      this.isLoadingFeatures = false;
      this.featureOptions = options;
    });
  }

  /** Tapping the chosen card again clears it, so the choice can be undone. */
  chooseFeature(option: AdvertFeatureOption): void {
    this.selectedFeatureCode =
      this.selectedFeatureCode === option.productCode ? null : option.productCode;
  }

  get selectedFeature(): AdvertFeatureOption | null {
    return this.featureOptions.find((o) => o.productCode === this.selectedFeatureCode) ?? null;
  }

  /**
   * On to scheduling, with or without a promotion.
   *
   * Nothing is granted here. A promotion starts when its payment lands, so
   * choosing one and moving on leaves the advert exactly as it was - which is
   * why the button says what it does rather than implying the listing is now
   * promoted.
   */
  isStartingFeaturePayment = false;
  featurePaymentError = '';

  continueFromFeatures(): void {
    const chosen = this.selectedFeature;

    // Nothing chosen: straight on to scheduling.
    if (!chosen || !this.createdAdvertId) {
      this.goToScheduling();
      return;
    }

    this.isStartingFeaturePayment = true;
    this.featurePaymentError = '';

    this.advertFeatures.startCheckout(this.createdAdvertId, chosen.productCode).subscribe({
      next: (url) => {
        this.isStartingFeaturePayment = false;

        if (url) {
          // Off to Stripe. The promotion is applied by the webhook when the
          // money lands, and Stripe returns them to the advert either way -
          // so there is no state to keep here.
          window.location.href = url;
          return;
        }

        this.featurePaymentError = 'The payment page could not be opened.';
      },
      error: (error) => {
        this.isStartingFeaturePayment = false;

        // The API's own words: it knows whether the advert is already
        // promoted, the promotion is unavailable, or Stripe refused.
        this.featurePaymentError = error?.message || 'That payment could not be started.';
      }
    });
  }

  private goToScheduling(): void {
    this.currentStep = 5;

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  skipFeatures(): void {
    this.selectedFeatureCode = null;
    this.goToScheduling();
  }

  /**
   * The new advert's code, kept beside its id.
   *
   * The id is what the inspection and promotion endpoints take, so it cannot
   * simply be replaced - but it is not what belongs in the address bar, and
   * leaving the wizard used to put the row id there for every advert somebody
   * had just posted.
   */
  private createdAdvertCode = '';

  private extractCreatedAdvertCode(response: any): string {
    const candidates = [
      response?.responseBody?.content?.data?.advertCode,
      response?.responseBody?.content?.Data?.AdvertCode,
      response?.ResponseBody?.Content?.Data?.AdvertCode,
      response?.responseBody?.content?.advertCode,
      response?.responseBody?.content?.AdvertCode,
      response?.advertCode,
      response?.AdvertCode
    ];

    for (const candidate of candidates) {
      const code = String(candidate ?? '').trim();

      if (code) {
        return code;
      }
    }

    return '';
  }

  private extractCreatedAdvertId(response: any): number | string | null {
    const directCandidates = [
      // adverts/Add answers with a ServiceResult, so the advert is under data.
      response?.responseBody?.content?.data?.id,
      response?.responseBody?.content?.Data?.Id,
      response?.ResponseBody?.Content?.Data?.Id,
      response?.responseBody?.content?.id,
      response?.responseBody?.content?.advertId,
      response?.responseBody?.content?.Id,
      response?.responseBody?.content?.AdvertId,
      response?.id,
      response?.advertId,
      response?.Id,
      response?.AdvertId
    ];

    for (const candidate of directCandidates) {
      const normalized = this.normalizeAdvertId(candidate);
      if (normalized !== null) {
        return normalized;
      }
    }

    const deepMatch = this.deepFindAdvertId(response);
    return this.normalizeAdvertId(deepMatch);
  }

  private deepFindAdvertId(value: any): any {
    if (!value || typeof value !== 'object') {
      return null;
    }

    const keys = ['id', 'advertId', 'Id', 'AdvertId'];
    for (const key of keys) {
      if (value[key] !== undefined && value[key] !== null) {
        return value[key];
      }
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        const found = this.deepFindAdvertId(item);
        if (found !== null && found !== undefined) {
          return found;
        }
      }
      return null;
    }

    for (const nested of Object.values(value)) {
      const found = this.deepFindAdvertId(nested);
      if (found !== null && found !== undefined) {
        return found;
      }
    }

    return null;
  }

  private normalizeAdvertId(value: any): number | string | null {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }

    return null;
  }

  private isLandPropertyType(value: number): boolean {
    return value === 6 || value === 7;
  }

  getControl(controlName: string): AbstractControl | null {
    return this.propertyForm?.get(controlName) || null;
  }

  shouldShowRequiredError(controlName: string): boolean {
    const control = this.getControl(controlName);
    return Boolean(control && control.hasError('required') && (control.touched || this.submitted));
  }

  private toNullableBool(value: unknown): boolean | null {
    if (value === null || value === undefined || value === '') return null;
    return Boolean(value);
  }

  toggleCheckbox(controlName: string): void {
    if (this.isFormLocked) return;
    const control = this.propertyForm.get(controlName);
    if (control && !control.disabled) {
      control.setValue(!control.value);
    }
  }

  getSelectedPropertyType(): number {
    return Number(this.propertyForm?.get('propertyType')?.value || 0);
  }

  showBedBathRooms(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showSizeFields(): boolean {
    return this.getSelectedPropertyType() > 0;
  }

  showYearBuilt(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showNoOfStories(): boolean {
    return [1, 2, 3, 4, 5, 8, 9].includes(this.getSelectedPropertyType());
  }

  showFloorLevel(): boolean {
    return [2, 3, 5, 11].includes(this.getSelectedPropertyType());
  }

  showHasElevator(): boolean {
    return this.showNoOfStories() && Number(this.propertyForm.get('noOfStories')?.value || 0) > 1;
  }

  showLandOnlyFields(): boolean {
    return [6, 7].includes(this.getSelectedPropertyType());
  }

  showLandSize(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  showCeilingHeight(): boolean {
    return [4, 5].includes(this.getSelectedPropertyType());
  }

  /**
   * Not asked for, on any property type.
   *
   * Withdrawn rather than deleted: the control and its box are still here, so
   * an advert that already carries a balcony size keeps it through an edit
   * instead of being blanked by the save. Returning true again is the whole of
   * putting the field back.
   */
  showBalconySize(): boolean {
    return false;
  }

  /**
   * A strata levy is something a buyer takes on, so it is asked only of a
   * sale - of an apartment, a unit, a studio or a commercial property, the
   * kinds of title that carry one.
   *
   * A tenant never pays it, which is why it is not asked of a rental: the
   * number sitting under a monthly rent reads as a charge on top of it.
   */
  showCorporateFees(): boolean {
    return !this.isRentalType()
      && [2, 3, 4, 11].includes(this.getSelectedPropertyType());
  }

  showHasGarage(): boolean {
    return [1, 4, 8, 9].includes(this.getSelectedPropertyType());
  }

  showHasStorageCage(): boolean {
    return [2, 3, 4, 5, 11].includes(this.getSelectedPropertyType());
  }

  showAmenities(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showResidentialAmenities(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showAcSubFields(): boolean {
    return this.showAmenities() && this.propertyForm.get('ac')?.value === true;
  }

  showSolarType(): boolean {
    return this.showAmenities() && this.propertyForm.get('solar')?.value === true;
  }

  showUtilityFields(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  /**
   * A certificate of compliance belongs to a sale.
   *
   * It is a document the buyer takes on with the title - proof the electrical
   * work was signed off - and it transfers with ownership. A tenant never
   * receives one and cannot act on it, so asking a landlord to state it on a
   * rental listing collects an answer nobody reads. Land is excluded for the
   * same reason it always was: there is nothing built to certify.
   */
  showHasCoC(): boolean {
    const pt = this.getSelectedPropertyType();

    return !this.isRentalType() && pt > 0 && ![6, 7].includes(pt);
  }

  showFlooringType(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showFeaturesSection(): boolean {
    return this.showHasGarage() || this.showHasStorageCage() || this.showHasElevator() || this.showLandOnlyFields()
      || this.showLandscaped() || this.showParking();
  }

  /**
   * Professionally landscaped grounds: anything that comes with its own land
   * - the same types the land size is asked of. A bare plot can be landscaped
   * too, so land is included.
   */
  showLandscaped(): boolean {
    return this.showLandSize();
  }

  /**
   * Designed by an architect: a building on its own land. Not bare land,
   * which has nothing built to design.
   */
  showArchitectureDesigned(): boolean {
    return [1, 8, 9].includes(this.getSelectedPropertyType());
  }

  /** Width of the road to the gate, in feet - asked of every type with its own land. */
  showAccessRoadWidth(): boolean {
    return this.showLandSize();
  }

  /** Pool and staff quarters: a house, villa or bungalow. */
  showHomeGrounds(): boolean {
    return [1, 8, 9].includes(this.getSelectedPropertyType());
  }

  /** Parking, for business premises: a commercial building or an office. */
  showParking(): boolean {
    return [4, 5].includes(this.getSelectedPropertyType());
  }

  /** How many vehicles - only once the premises are said to have parking at all. */
  showParkingCapacity(): boolean {
    return this.showParking() && this.propertyForm.get('hasParkingSpace')?.value === true;
  }

  /** Furnishing: every type with a building. Not bare land. */
  showFurnishingStatus(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showEnergySection(): boolean {
    return this.showAmenities() || this.showUtilityFields() || this.showHasCoC();
  }
}
