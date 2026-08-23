import { CommonModule } from '@angular/common';
import { Component, ViewChild, ElementRef, HostListener, Pipe, PipeTransform } from '@angular/core';
import { RouterLink, Router, ActivatedRoute } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { SidebarComponent } from '../../../shared/widgets/sidebar/sidebar.component';
import { TopbarComponent } from '../../../shared/widgets/topbar/topbar.component';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PropertyService } from '../property.service';
import { ToastrService } from 'ngx-toastr';
import { AdvertFeatureOption, AdvertFeatureService } from '../../advert/advert-feature.service';
import { Subject, of } from 'rxjs';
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
  imports: [CommonModule, NavbarFullComponent, NgSelectModule, FooterComponent, CommonModule, ReactiveFormsModule, FileSizePipe, FullCalendarModule, TranslatePipe],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent {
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
  imagesBase64: Array<{ file: string, id: number, description?: string, title?: string, preview?: string, originalFile?: File }> = [];

  /**
   * Photos already on the advert being edited.
   *
   * Separate from imagesBase64, which holds files picked in this session and
   * encoded for upload. These are already in storage and have no base64 to
   * carry around; mixing the two would mean re-uploading every existing photo
   * on every edit.
   */
  existingImages: Array<{ url: string; title?: string }> = [];
  addAddressManually: boolean = false;
  selectedAddress: any = null;
  selectedCityId: number | null = null;
  isSubmitting = false;
  isDragOver = false;
  featuredVideoPreview: SafeResourceUrl | null = null;
  featuredVideoPreviewType: 'youtube' | 'vimeo' | 'direct' | null = null;
  featuredVideoPreviewError: string | null = null;
  private imageIdCounter: number = 1; // Start with positive numbers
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
      lat: ['51.3896'],
      long: ['0.4527'],
      maximumValue: ['', [Validators.min(0)]],
      minimumValue: ['', [Validators.required, Validators.min(0)]],
      propertyType: [0, Validators.required],
      district: [''],
      addAddressManually: [false],
      searchAddress: [''],
      phone: ['', Validators.required],
      
      // Amenities
      bathRooms: [''],
      bedRooms: [''],
      minRentalDuration: [null],
      minRentalDurationOption: [''],
      minRentalDurationCustom: [null],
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
      price: [''],
      corporateFees: [''],
      // Core Stats
      squareFeet: [''],
      squareMeter: [''],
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
    });
    this.propertyFormControls = this.propertyForm.controls;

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

    // Watch for addAddressManually changes
    this.propertyForm.get('addAddressManually')?.valueChanges.subscribe(value => {
      this.addAddressManually = value;
      if (value) {
        // Clear search address when switching to manual
        this.propertyForm.get('searchAddress')?.setValue('');
        this.selectedAddress = null;
        // Add validators for manual address fields
        this.propertyForm.get('unitNo')?.setValidators([Validators.required]);
        this.propertyForm.get('street')?.setValidators([Validators.required]);
        this.propertyForm.get('city')?.setValidators([Validators.required]);
        this.propertyForm.get('stateOrProvince')?.setValidators([Validators.required]);
        this.propertyForm.get('postalCode')?.setValidators([Validators.required]);
        this.onProvinceFocus();
      } else {
        // Clear manual address fields when switching to search
        this.propertyForm.get('unitNo')?.setValue('');
        this.propertyForm.get('street')?.setValue('');
        this.propertyForm.get('city')?.setValue('');
        this.propertyForm.get('stateOrProvince')?.setValue('');
        this.propertyForm.get('postalCode')?.setValue('');
        this.propertyForm.get('lat')?.setValue('51.3896');
        this.propertyForm.get('long')?.setValue('0.4527');
        this.districtList = [];
        this.cityList = [];
        // Remove validators for manual address fields
        this.propertyForm.get('unitNo')?.clearValidators();
        this.propertyForm.get('street')?.clearValidators();
        this.propertyForm.get('city')?.clearValidators();
        this.propertyForm.get('stateOrProvince')?.clearValidators();
        this.propertyForm.get('postalCode')?.clearValidators();
      }
      // Update validity
      this.propertyForm.get('unitNo')?.updateValueAndValidity();
      this.propertyForm.get('street')?.updateValueAndValidity();
      this.propertyForm.get('city')?.updateValueAndValidity();
      this.propertyForm.get('stateOrProvince')?.updateValueAndValidity();
      this.propertyForm.get('postalCode')?.updateValueAndValidity();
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
          return of([]);
        })
      )
      .subscribe(results => {
        this.addressResults = results.map((addr: any) => ({
          ...addr,
          fullAddress: `${addr.unit} ${addr.street}, ${addr.city}, ${addr.stateOrProvince} ${addr.postalCode}`
        }));
      });

    this.route.queryParamMap.subscribe(params => {
      const mode = (params.get('mode') || '').toLowerCase();
      const id = Number(params.get('id') || 0);
      this.isEditMode = mode === 'edit' && id > 0;
      this.editingAdvertId = this.isEditMode ? id : null;

      // Arriving from the rejection screen means this edit is an answer to a
      // moderator, so the action is a resubmission rather than a plain update.
      this.isResubmission = (params.get('from') || '').toLowerCase() === 'rejection' && this.isEditMode;

      if (this.isEditMode && this.editingAdvertId) {
        this.loadAdvertForEdit(this.editingAdvertId);
      }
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

        this.propertyForm.patchValue({
          advertType,
          propertyType,
          title: advert?.title ?? property?.title ?? '',
          description: advert?.description ?? property?.description ?? '',
          featuredVideoUrl: advert?.featuredVideoUrl ?? advert?.FeaturedVideoUrl ?? property?.featuredVideoUrl ?? property?.FeaturedVideoUrl ?? '',
          lat: address?.lat ?? advert?.lat ?? '51.3896',
          long: address?.long ?? advert?.long ?? '0.4527',
          unitNo: advert?.unitNo ?? address?.unit ?? address?.unitNo ?? '',
          street: advert?.street ?? address?.street ?? '',
          city: advert?.city ?? address?.city ?? address?.cityName ?? '',
          stateOrProvince: advert?.stateOrProvince ?? address?.stateOrProvince ?? '',
          postalCode: advert?.postalCode ?? address?.postalCode ?? '',
          phone: address?.phone ?? advert?.phone ?? '',
          minimumValue: advert?.minimumPrice ?? advert?.minimumValue ?? '',
          maximumValue: advert?.maximumPrice ?? advert?.maximumValue ?? '',
          price: property?.value ?? advert?.price ?? '',
          corporateFees: advert?.corporateFees ?? property?.corporateFees ?? '',
          minRentalDuration: minRentalDurationValue,
          minRentalDurationOption,
          minRentalDurationCustom,
          bathRooms: advert?.bathRooms ?? property?.bathRooms ?? '',
          bedRooms: advert?.bedRooms ?? property?.bedRooms ?? '',
          squareFeet: advert?.squareFeet ?? property?.squareFeet ?? '',
          squareMeter: advert?.squareMeter ?? property?.squareMeter ?? '',
          yearBuilt: advert?.yearBuilt ?? property?.yearBuilt ?? '',
          noOfStories: advert?.noOfStories ?? property?.noOfStories ?? '',
          floorLevel: advert?.floorLevel ?? property?.floorLevel ?? '',
          landSize: advert?.landSize ?? property?.landSize ?? '',
          landShape: advert?.landShape ?? property?.landShape ?? '',
          isLandApproved: Boolean(advert?.isLandApproved ?? property?.isLandApproved),
          zoningType: advert?.zoningType ?? property?.zoningType ?? '',
          ceilingHeight: advert?.ceilingHeight ?? property?.ceilingHeight ?? '',
          balconySize: advert?.balconySize ?? property?.balconySize ?? '',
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
          addAddressManually: true,
        }, { emitEvent: true });

        this.existingImages = this.readExistingImages(advert);

        this.currentStep = 3;
        this.isPhotoStep = false;
        this.submitted = false;
        this.toastr.info('Edit mode enabled. Update values and submit to reshare the listing.');
      },
      error: () => {
        this.isEditLoading = false;
        this.toastr.error('Failed to load advert for editing.');
      }
    });
  }

  /**
   * The photos already on an advert, from whichever shape the API used.
   *
   * Files come back with an absolute path; the cover is a published URL. Both
   * are taken, deduplicated, so an advert with one photo does not show it
   * twice.
   */
  private readExistingImages(advert: any): Array<{ url: string; title?: string }> {
    const files = Array.isArray(advert?.files) ? advert.files : [];

    const fromFiles = files
      .map((file: any) => ({
        url: String(file?.absolutePath ?? file?.url ?? '').trim(),
        title: file?.title ?? undefined
      }))
      .filter((image: { url: string }) => image.url.length > 0);

    const cover = String(advert?.coverImage ?? '').trim();

    if (cover.length > 0 && !fromFiles.some((image: { url: string }) => image.url === cover)) {
      fromFiles.unshift({ url: cover, title: undefined });
    }

    return fromFiles;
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

  private processFiles(files: File[]): void {
    if (this.isFormLocked) {
      return;
    }

    // Check if we're already at the limit
    if (this.imagesBase64.length + files.length > 5) {
      this.toastr.error('You can only upload up to 5 images.');
      return;
    }

    // Process each file
    for (let i = 0; i < files.length; i++) {
      const file = files[i];

      // Check file size (200MB = 200 * 1024 * 1024 bytes)
      if (file.size > 200 * 1024 * 1024) {
        this.toastr.error(`File ${file.name} is too large. Maximum size is 200MB.`);
        continue;
      }

      // Check if it's an image
      if (!file.type.startsWith('image/')) {
        this.toastr.error(`File ${file.name} is not an image.`);
        continue;
      }

      void this.convertFileToBase64(file);
    }
  }

  private async convertFileToBase64(file: File): Promise<void> {
    try {
      // The agency's own mark when it has one; the Sewili wordmark otherwise.
      const watermarkedDataUrl = await this.imageWatermarkService.toWatermarkedDataUrl(
        file,
        this.agencyBranding.watermark()
      );
      const base64String = String(watermarkedDataUrl.split(',')[1] || '').trim();

      if (base64String === '') {
        this.toastr.error(`Error processing file ${file.name}.`);
        return;
      }

      this.imagesBase64.push({
        id: this.imageIdCounter++, // Use positive numbers for IDs
        file: base64String,
        description: '',
        title: '',
        preview: watermarkedDataUrl,
        originalFile: file
      });

      this.resourceIdCounter++; // Increment ResourceId counter

      console.log('File converted to base64 and added:', file.name);
      console.log('Current imagesBase64 array length:', this.imagesBase64.length);
    } catch (error) {
      console.error('Error converting file to base64:', error);
      this.toastr.error(`Error processing file ${file.name}.`);
    }
  }

  removeImage(index: number): void {
    if (this.isFormLocked) {
      return;
    }

    // Revoke the object URL to free memory
    if (this.imagesBase64[index].preview) {
      URL.revokeObjectURL(this.imagesBase64[index].preview!);
    }
    this.imagesBase64.splice(index, 1);
    console.log('Image removed. Current count:', this.imagesBase64.length);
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

  onSubmit(): void {
    this.submitted = true;
    this.propertyForm.markAllAsTouched();

    if (!this.isAdvertTypeSelected()) {
      this.toastr.error('Please select an advert type first.');
      return;
    }

    // Check if form is valid
    if (this.propertyForm.invalid) {
      this.toastr.error('Please fill all required fields correctly.');
      return;
    }

    // Check if address is provided (either manual or search)
    if (!this.addAddressManually && !this.selectedAddress) {
      this.toastr.error('Please select an address from the search results.');
      return;
    }

    // Check if images are uploaded
    if (this.imagesBase64.length === 0) {
      this.toastr.error('Please upload at least one image.');
      return;
    }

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
      maximumValue: this.toNullableNumber(formData.maximumValue),
      minimumValue: this.toNullableNumber(formData.minimumValue),
      propertyType: this.toNullableInteger(formData.propertyType),
      // Amenities data with proper data types
      bathRooms: this.toNullableInteger(formData.bathRooms),
      bedRooms: this.toNullableInteger(formData.bedRooms),
      minRentalDuration: this.toNullableFloat(formData.minRentalDuration),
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
      price: this.toNullableNumber(formData.price),
      corporateFees: this.toNullableNumber(formData.corporateFees),
      squareFeet: this.toNullableFloat(formData.squareFeet),
      squareMeter: this.toNullableFloat(formData.squareMeter),
      yearBuilt: this.toNullableInteger(formData.yearBuilt),
      noOfStories: this.toNullableInteger(formData.noOfStories),
      floorLevel: this.toNullableInteger(formData.floorLevel),
      landSize: this.toNullableFloat(formData.landSize),
      landShape: this.toNullableInteger(formData.landShape),
      isLandApproved: this.toNullableBool(formData.isLandApproved),
      zoningType: this.toNullableInteger(formData.zoningType),
      ceilingHeight: this.toNullableFloat(formData.ceilingHeight),
      balconySize: this.toNullableFloat(formData.balconySize),
      solarType: this.toNullableInteger(formData.solarType),
      hasWater: this.toNullableBool(formData.hasWater),
      hasOnGridElectricity: this.toNullableBool(formData.hasOnGridElectricity),
      hasCoC: this.toNullableBool(formData.hasCoC),
      hasGarage: this.toNullableBool(formData.hasGarage),
      hasStorageCage: this.toNullableBool(formData.hasStorageCage),
      hasElevator: this.toNullableBool(formData.hasElevator),
      images: this.imagesBase64.map((img, index) => ({
        id: img.id,
        description: img.description || `Image ${index + 1}`,
        title: img.title || `Image ${index + 1}`,
        file: img.file,
        publicId: '',
        relativeUrl: '',
        FileResourceType: 'ADVERT',
        ResourceId: this.resourceIdCounter.toString() // Use the counter for ResourceId
      }))
    };

    if (!this.isRentalType()) {
      requestData.minRentalDuration = null;
    }

    if (this.isRentalOnly()) {
      requestData.maximumValue = null;
    }

    // If using search address, override with selected address data
    if (!this.addAddressManually && this.selectedAddress) {
      requestData.lat = this.selectedAddress.lat;
      requestData.long = this.selectedAddress.long;
      requestData.unitNo = this.selectedAddress.unit;
      requestData.street = this.selectedAddress.street;
      requestData.city = this.selectedAddress.city;
      if (this.selectedAddress.cityId) {
        requestData.cityId = this.selectedAddress.cityId;
      }
      requestData.stateOrProvince = this.selectedAddress.stateOrProvince;
      requestData.postalCode = this.selectedAddress.postalCode;
      requestData.phone = this.selectedAddress.phone;
    }

    console.log('Request Data:', requestData);

    this.isSubmitting = true;

    this.propertyService.addAdvert(requestData).subscribe({
      next: (response: any) => {
        this.isSubmitting = false;
        console.log('Property added successfully', response);
        this.toastr.success(this.isEditMode ? 'Property updated successfully!' : 'Property added successfully!');
        // Clean up preview URLs before resetting
        this.imagesBase64.forEach(img => {
          if (img.preview) {
            URL.revokeObjectURL(img.preview);
          }
        });
        // Reset form after successful submission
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
          lat: '51.3896',
          long: '0.4527',
          maximumValue: '',
          minimumValue: '',
          propertyType: 1,
          district: '',
          addAddressManually: false,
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
          price: '',
          corporateFees: '',
          squareFeet: '',
          squareMeter: '',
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
        });
        this.imagesBase64 = [];
        this.existingImages = [];
        this.selectedAddress = null;
        this.selectedCityId = null;
        this.submitted = false;
        this.imageIdCounter = 1; // Reset the image ID counter
        this.resourceIdCounter = 1; // Reset the ResourceId counter
        this.configureFormByAdvertType(0);
        
        // Extract created advert id and redirect to details page.
        const newId = this.extractCreatedAdvertId(response);
        if (newId !== null) {
          const numericId = Number(newId);
          if (this.isEditMode || !Number.isFinite(numericId) || numericId <= 0) {
            this.router.navigate(['/advert/details', newId]);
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
      },
      error: (error: any) => {
        this.isSubmitting = false;
        console.error('Error adding property', error);
        this.toastr.error('Failed to add property.');
      },
    });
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
      const selectedDistrict = this.propertyForm.get('district')?.value;
      const districtExists = districts.some((d: any) => d?.name === selectedDistrict);
      if (!districtExists) {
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
      const cityExists = cities.some((c: any) => c?.name === selectedCity);
      if (!cityExists) {
        this.propertyForm.get('city')?.setValue('');
      }
    });
  }

  onSearchAddress(event: { term: string; items: any[] }) {
    this.searchAddressInput$.next(event.term);
  }

  fetchAddressResults(address: string) {
    if (!address) return of([]);
    const body = { Address: address };
    return this.http.post<any>('http://localhost:7002/api/AddressSearch/SearchAddress', body).pipe(
      switchMap(res => {
        const content = res?.responseBody?.content || [];
        return of(content.filter((item: null) => item != null));
      })
    );
  }

  onSelectAddress(selectedAddress: any) {
    this.selectedAddress = selectedAddress;
    console.log('Selected address:', selectedAddress);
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

  selectAdvertType(value: number): void {
    this.propertyForm.get('advertType')?.setValue(value);
    this.propertyForm.get('advertType')?.markAsTouched();
  }

  selectPropertyType(value: number): void {
    this.propertyForm.get('propertyType')?.setValue(value);
    this.propertyForm.get('propertyType')?.markAsTouched();
  }

  goToStep2(): void {
    this.submitted = true;
    if (!this.isAdvertTypeSelected()) {
      return;
    }
    this.currentStep = 2;
    this.submitted = false;
  }

  goBackToStep1(): void {
    this.currentStep = 1;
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
  }

  goBackToStep2(): void {
    this.currentStep = 2;
    this.isPhotoStep = false;
  }

  goToPhotoStep(): void {
    this.submitted = true;
    this.propertyForm.markAllAsTouched();
    if (!this.isDetailsStepValid()) {
      return;
    }
    this.isPhotoStep = true;
    this.submitted = false;
  }

  goBackToDetailsStep(): void {
    this.isPhotoStep = false;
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
      this.router.navigate(['/advert/details', this.createdAdvertId]);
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
    } else {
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

  private isDetailsStepValid(): boolean {
    this.propertyForm.markAllAsTouched();

    if (this.propertyForm.invalid) {
      this.toastr.error('Please fill all required fields correctly.');
      return false;
    }

    if (!this.addAddressManually && !this.selectedAddress) {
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

  private extractCreatedAdvertId(response: any): number | string | null {
    const directCandidates = [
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

  showBalconySize(): boolean {
    return [1, 2, 3, 8, 11].includes(this.getSelectedPropertyType());
  }

  showCorporateFees(): boolean {
    return [2, 3, 4, 11].includes(this.getSelectedPropertyType());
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

  showHasCoC(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showFlooringType(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showFeaturesSection(): boolean {
    return this.showHasGarage() || this.showHasStorageCage() || this.showHasElevator() || this.showLandOnlyFields();
  }

  showEnergySection(): boolean {
    return this.showAmenities() || this.showUtilityFields() || this.showHasCoC();
  }
}
