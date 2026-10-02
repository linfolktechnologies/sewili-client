import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import { catchError, debounceTime, map, Observable, of, Subject, switchMap, tap } from 'rxjs';
import {
  DocumentFileItemInput,
  RemoveRenterProfilePeopleInput,
  SaveRenterProfileAddressesInput,
  SaveRenterProfileEmploymentInput,
  SaveRenterProfileFinancesInput,
  SaveRenterProfileIdentityInput,
  SaveRenterProfilePeopleFlagInput,
  SaveRenterProfilePeopleInput,
  SaveRenterProfilePetsInput,
  SaveRenterProfilePersonalDetailsInput
} from '../../../shared/models/renter-profile.model';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { AddressSearchService } from '../../../shared/services/address-search.service';
import { getStoredRenterProfileCode, getStoredRenterProfileData, isSectionCompleted, markSectionDbSaved, RENTER_PROFILE_SECTIONS, RenterProfileSection, saveRenterProfileSectionData, syncRenterProfileSummaryToStorage } from '../user-renter-profile/renter-profile-sections';
import { UserService } from '../user.service';
import { ToastrService } from 'ngx-toastr';
import { ImageWatermarkService } from '../../../shared/common/services/image-watermark.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';

interface AddressHistoryEntry {
  id: string;
  address: string;
  unit: string;
  street: string;
  cityName: string;
  stateOrProvince: string;
  country: string;
  postalCode: string;
  lat: string;
  long: string;
  addressType: number;
  yearsAtAddress: string;
  startDate: string;
  endDate: string;
  isCurrentAddress: boolean;
  applicantName: string;
  proofType: 'water-bill' | 'electricity-bill' | 'telecom-bill';
  realEstateAgentIdIfRented: number | null;
  agentEmailIfRented: string;
  agentPhoneIfRented: string;
  ifRentedFromPrivateOwner: boolean;
  realEstateAgentName: string;
  title: string;
  url: string;
  addressProofFileName: string;
  addressProofFileDataUrl: string;
}

interface RealEstateAgentItem {
  id: number;
  name: string;
  email: string;
  phone: string;
}

interface SalarySlipItem {
  fileName: string;
  fileDataUrl: string;
}

interface HouseholdPersonEntry {
  id: string;
  fullName: string;
  relationshipType: number;
  isOver18: boolean;
  isRetired: boolean | null;
  isDependant: boolean;
  emailAddress: string;
  mobilePhone: string;
  isTenant: boolean;
  isVerified: boolean;
  income: number | null;
}

interface PeopleFormState {
  fullName: string;
  relationshipType: string;
  isOver18: '' | 'yes' | 'no';
  isRetired: '' | 'yes' | 'no';
  isTenant: boolean;
  emailAddress: string;
  mobilePhone: string;
  income: string;
}

interface HouseholdPetEntry {
  id: string;
  dogName: string;
  dogBreed: number;
  microChipNumber: string;
  dateOfBirth: string;
  identificationNumber: string;
}

interface PetFormState {
  dogName: string;
  dogBreed: string;
  microChipNumber: string;
  dateOfBirth: string;
  identificationNumber: string;
}

@Component({
  selector: 'app-user-renter-profile-section',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NgSelectModule, TranslatePipe, DatePickerComponent],
  templateUrl: './user-renter-profile-section.component.html',
  styleUrl: './user-renter-profile-section.component.scss'
})
export class UserRenterProfileSectionComponent {
  /**
   * Today as yyyy-MM-dd, for the date pickers' bounds.
   *
   * Computed once per instance rather than in the template: a getter called
   * from a binding runs on every change detection pass, and this is a constant
   * for the life of the screen.
   */
  readonly todayIso = new Date().toISOString().slice(0, 10);

  /**
   * The earliest date a given field may hold.
   *
   * Per field rather than one rule, because the fields point in opposite
   * directions: a birth date and an address history are behind us, a preferred
   * utility start is ahead. Bounding them also bounds the year dropdown, so
   * nobody scrolls past forty years that could never be the answer.
   */
  dateMinFor(name: string): string {
    switch (name) {
      case 'dateOfBirth':
        return '1900-01-01';

      case 'preferredUtilityDate':
        return this.todayIso;

      case 'startDate':
      case 'endDate':
        // Tenancy history, not ancient history.
        return '1960-01-01';

      default:
        return '';
    }
  }

  /** The latest date a given field may hold. */
  dateMaxFor(name: string): string {
    switch (name) {
      // A birth date in the future is not a typo worth accepting, and an
      // address history that has not happened yet is not history.
      case 'dateOfBirth':
      case 'startDate':
        return this.todayIso;

      default:
        return '';
    }
  }

  readonly relationshipTypeOptions = [
    { label: 'None', value: 0 },
    { label: 'Mother', value: 1 },
    { label: 'Father', value: 2 },
    { label: 'Friend', value: 3 },
    { label: 'Fience', value: 4 },
    { label: 'Spouse', value: 5 },
    { label: 'Relative', value: 6 },
    { label: 'Manager', value: 7 },
    { label: 'CoWorker', value: 8 },
    { label: 'Colleague', value: 9 }
  ];
  readonly addressProofTypeOptions = [
    { label: 'Water Bill', value: 'water-bill' },
    { label: 'Electricity Bill', value: 'electricity-bill' },
    { label: 'Telecom Bill', value: 'telecom-bill' }
  ];
  readonly addressTypeOptions = [
    { label: 'None', value: 0 },
    { label: 'Renting', value: 1 },
    { label: 'Ownership', value: 2 },
    { label: 'Leased', value: 3 },
    { label: 'Family/Relative/Friend', value: 4 }
  ];
  readonly dogBreedHints = [
    { label: 'Breed code 1', value: 1 },
    { label: 'Breed code 2', value: 2 },
    { label: 'Breed code 3', value: 3 },
    { label: 'Breed code 4', value: 4 },
    { label: 'Breed code 5', value: 5 }
  ];
  agentSearchModalOpen = false;
  agentSearchQuery = '';
  agentNotFound = false;
  selectedRealEstateAgent: RealEstateAgentItem | null = null;
  readonly realEstateAgents: RealEstateAgentItem[] = [
    { id: 101, name: 'GreenLine Properties', email: 'contact@greenline.lk', phone: '0771112233' },
    { id: 102, name: 'UrbanNest Realty', email: 'hello@urbannest.lk', phone: '0712233445' },
    { id: 103, name: 'Prime Keys Agency', email: 'support@primekeys.lk', phone: '0759988776' }
  ];
  section: RenterProfileSection | undefined;
  formData: Record<string, unknown> = {};
  submitted = false;
  submittedAddressEntry = false;
  isSaving = false;
  addressHistoryList: AddressHistoryEntry[] = [];
  editingAddressId: string | null = null;
  provinceList: any[] = [];
  districtList: any[] = [];
  cityList: any[] = [];
  provinceLoading = false;
  districtLoading = false;
  cityLoading = false;
  provinceInput$ = new Subject<string>();
  districtInput$ = new Subject<string>();
  cityInput$ = new Subject<string>();
  addressResults: any[] = [];
  addressLoading = false;
  /** True when the address index could not be reached, as opposed to finding nothing. */
  addressSearchUnavailable = false;
  searchAddressInput$ = new Subject<string>();
  selectedAddress: any = null;
  peopleList: HouseholdPersonEntry[] = [];
  editingPeopleId: string | null = null;
  submittedPeopleEntry = false;
  isLivingAlone = false;
  peopleForm: PeopleFormState = this.createEmptyPeopleForm();
  petsList: HouseholdPetEntry[] = [];
  editingPetId: string | null = null;
  submittedPetEntry = false;
  hasNoPets = false;
  petForm: PetFormState = this.createEmptyPetForm();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private masterLocationService: MasterLocationService,
    private addressSearchService: AddressSearchService,
    private userService: UserService,
    private toastr: ToastrService,
    private imageWatermarkService: ImageWatermarkService
  ) {}

  ngOnInit(): void {
    const sectionKey = this.route.snapshot.paramMap.get('sectionKey') || '';
    this.section = RENTER_PROFILE_SECTIONS.find(item => item.key === sectionKey);

    if (!this.section) {
      this.router.navigate(['/user-profile', 'renter-profile']);
      return;
    }

    const stored = getStoredRenterProfileData();

    if (this.isSectionAccessLocked(this.section, stored)) {
      this.router.navigate(['/user-profile', 'renter-profile']);
      return;
    }

    const sectionData = stored[this.section.key] as Record<string, unknown> | undefined;

    if (this.isPeopleSection) {
      this.peopleList = this.normalizePeopleList(sectionData);
      this.isLivingAlone = Boolean(sectionData?.['isLivingAlone']) || Boolean(sectionData?.['isPeopleAdded']);
      if (this.peopleList.length > 0) {
        this.isLivingAlone = false;
      }
      this.resetPeopleForm();
      return;
    }

    if (this.isPetsSection) {
      this.petsList = this.normalizePetsList(sectionData);
      this.hasNoPets = this.resolveHasNoPets(sectionData);
      if (this.petsList.length > 0) {
        this.hasNoPets = false;
      }
      this.resetPetForm();
      return;
    }

    if (this.isAddressHistorySection) {
      this.addressHistoryList = this.normalizeAddressHistory(sectionData);
      this.resetAddressForm();
      this.initAddressLookupStreams();
      return;
    }

    this.formData = {
      ...sectionData
    };
  }

  private isSectionAccessLocked(
    section: RenterProfileSection,
    stored: Record<string, Record<string, unknown>>
  ): boolean {
    if (section.key === 'personal-details') {
      return false;
    }

    const personalDetailsSection = RENTER_PROFILE_SECTIONS.find(item => item.key === 'personal-details');
    if (!personalDetailsSection) {
      return false;
    }

    return !isSectionCompleted(personalDetailsSection, stored[personalDetailsSection.key]);
  }

  saveSection(): void {
    this.submitted = true;
    if (!this.section) {
      return;
    }

    if (this.isPetsSection) {
      if (!this.canSubmitPets) {
        return;
      }

      const savedPets = this.petsList.map(pet => ({
        ...pet,
        dogBreed: Number(pet.dogBreed) || 0
      }));

      this.isSaving = true;
      saveRenterProfileSectionData(this.section.key, {
        pets: savedPets,
        hasPets: !this.hasNoPets,
        hasNoPets: this.hasNoPets,
        petCount: savedPets.length
      });

      this.resolveRenterProfileCode().pipe(
        switchMap((renterProfileCode) => {
          if (!renterProfileCode) {
            this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
            return of(null);
          }

          const petsInput: SaveRenterProfilePetsInput = {
            renterProfileCode,
            hasNoPets: this.hasNoPets,
            pets: savedPets.map(pet => ({
              dogName: pet.dogName,
              dogBreed: Number(pet.dogBreed) || 0,
              microChipNumber: pet.microChipNumber || null,
              dateOfBirth: pet.dateOfBirth,
              identificationNumber: pet.identificationNumber || null
            }))
          };

          return this.userService.savePets(petsInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        })
      ).subscribe({
        next: (result) => {
          if (result === null) {
            this.isSaving = false;
            return;
          }

          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    if (this.isAddressHistorySection) {
      if (this.addressHistoryList.length === 0 || this.hasIncompleteAddressEntries() || !this.hasMinimumFiveProvedYears()) {
        return;
      }

      this.isSaving = true;
      saveRenterProfileSectionData(this.section.key, { addresses: this.addressHistoryList });
      this.resolveRenterProfileCode().pipe(
        switchMap((renterProfileCode) => {
          if (!renterProfileCode) {
            this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
            return of(null);
          }

          const addressInput: SaveRenterProfileAddressesInput = {
            renterProfileCode,
            addresses: this.addressHistoryList.map(item => ({
              unit: item.unit,
              street: item.street,
              cityName: item.cityName,
              stateOrProvince: item.stateOrProvince,
              country: item.country,
              postalCode: item.postalCode,
              lat: item.lat,
              long: item.long,
              addressType: item.addressType,
              yearsAtAddress: item.yearsAtAddress,
              startDate: item.startDate,
              endDate: item.endDate,
              isCurrentAddress: item.isCurrentAddress,
              ifRentedFromPrivateOwner: item.ifRentedFromPrivateOwner,
              realEstateAgentName: item.realEstateAgentName,
              agentEmailIfRented: item.agentEmailIfRented,
              agentPhoneIfRented: item.agentPhoneIfRented
            })),
            addressProofDocument: this.resolveAddressProofDocument()
          };

          return this.userService.saveAddresses(addressInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        })
      ).subscribe({
        next: (result) => {
          if (result === null) {
            this.isSaving = false;
            return;
          }
          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    if (this.isPeopleSection) {
      this.submitPeopleSection();
      return;
    }

    if (!isSectionCompleted(this.section, this.formData)) {
      return;
    }

    if (this.section.key === 'personal-details') {
      const personalDetailsInput: SaveRenterProfilePersonalDetailsInput = {
        renterProfileCode: getStoredRenterProfileCode(),
        fullName: String(this.formData['fullName'] || '').trim(),
        dateOfBirth: String(this.formData['dateOfBirth'] || '').trim(),
        phone: String(this.formData['phone'] || '').trim(),
        email: String(this.formData['email'] || '').trim(),
        bio: String(this.formData['bio'] || '').trim(),
        occupationSummary: String(this.formData['occupationSummary'] || '').trim()
      };

      this.isSaving = true;
      this.userService.savePersonalDetails(personalDetailsInput).pipe(
        switchMap(() => this.userService.getRenterProfile().pipe(
          tap(dto => {
            syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
          }),
          catchError(() => of(null))
        ))
      ).subscribe({
        next: () => {
          saveRenterProfileSectionData(this.section!.key, this.formData);
          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    if (this.section.key === 'employment') {
      this.isSaving = true;
      this.resolveRenterProfileCode().pipe(
        switchMap((renterProfileCode) => {
          if (!renterProfileCode) {
            this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
            return of(null);
          }

          const employmentInput: SaveRenterProfileEmploymentInput = {
            renterProfileCode,
            employerName: String(this.formData['employer'] || '').trim(),
            jobTitle: String(this.formData['jobTitle'] || '').trim(),
            employmentType: Number(this.formData['employmentType'] || 0),
            professionalReferenceName: String(this.formData['ProfessionalReferenceName'] || '').trim(),
            professionalReferenceEmail: String(this.formData['ProfessionalReferenceEmail'] || '').trim(),
            professionalReferencePhone: String(this.formData['ProfessionalReferencePhone'] || '').trim()
          };

          return this.userService.saveEmployment(employmentInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        })
      ).subscribe({
        next: (result) => {
          if (result === null) {
            this.isSaving = false;
            return;
          }
          saveRenterProfileSectionData(this.section!.key, this.formData);
          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    if (this.section.key === 'finances') {
      this.isSaving = true;
      this.resolveRenterProfileCode().pipe(
        switchMap((renterProfileCode) => {
          if (!renterProfileCode) {
            this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
            return of(null);
          }

          const financesInput: SaveRenterProfileFinancesInput = {
            renterProfileCode,
            monthlyIncome: String(this.formData['monthlyIncome'] || '').trim(),
            savings: String(this.formData['savings'] || '').trim(),
            paySlips: this.salarySlips.map(slip => ({
              file: slip.fileDataUrl,
              fileName: slip.fileName
            }))
          };

          return this.userService.saveFinances(financesInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        })
      ).subscribe({
        next: (result) => {
          if (result === null) {
            this.isSaving = false;
            return;
          }
          saveRenterProfileSectionData(this.section!.key, this.formData);
          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    if (this.section.key === 'identity-documents') {
      this.isSaving = true;
      this.resolveRenterProfileCode().pipe(
        switchMap((renterProfileCode) => {
          if (!renterProfileCode) {
            this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
            return of(null);
          }

          const identityDocument = this.createDocumentFileItem(
            String(this.formData['identityDocumentFileName'] || '').trim(),
            String(this.formData['identityDocumentFileDataUrl'] || '').trim()
          );

          if (!identityDocument) {
            this.toastr.error('Upload one identity document before saving.');
            return of(null);
          }

          const identityInput: SaveRenterProfileIdentityInput = {
            renterProfileCode,
            identityDocumentType: this.mapIdentityDocumentType(
              String(this.formData['documentType'] || '').trim()
            ),
            identityDocument
          };

          return this.userService.saveIdentityDocuments(identityInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        })
      ).subscribe({
        next: (result) => {
          if (result === null) {
            this.isSaving = false;
            return;
          }
          saveRenterProfileSectionData(this.section!.key, this.formData);
          markSectionDbSaved(this.section!.title);
          this.toastr.success(`${this.section!.title} added successfully`);
          this.isSaving = false;
          this.router.navigate(['/user-profile', 'renter-profile']);
        },
        error: () => {
          this.isSaving = false;
        }
      });
      return;
    }

    saveRenterProfileSectionData(this.section.key, this.formData);
    this.router.navigate(['/user-profile', 'renter-profile']);
  }

  submitPeopleSection(): void {
    this.submitted = true;
    this.submittedPeopleEntry = true;

    if (!this.section || !this.isPeopleSection) {
      return;
    }

    if (!this.canSubmitPeople) {
      return;
    }

    const savedPeople = this.peopleList.map(person => ({
      ...person,
      income: person.income === null ? null : Number(person.income)
    }));
    const shouldNotifyTenantVerification = !this.isLivingAlone
      && savedPeople.some(person => person.isTenant && String(person.emailAddress || '').trim() !== '');

    this.isSaving = true;
    saveRenterProfileSectionData(this.section.key, {
      people: savedPeople,
      isLivingAlone: this.isLivingAlone,
      isPeopleAdded: this.isLivingAlone,
      occupants: savedPeople.length,
      dependants: savedPeople.filter(person => person.isDependant || !person.isOver18).length
    });

    this.resolveRenterProfileCode().pipe(
      switchMap((renterProfileCode) => {
        if (!renterProfileCode) {
          this.toastr.error('Unable to resolve renter profile code. Please refresh and try again.');
          return of(null);
        }

        if (this.isLivingAlone) {
          const peopleFlagInput: SaveRenterProfilePeopleFlagInput = {
            renterProfileCode,
            isPeopleAdded: true
          };

          return this.userService.savePeopleAddedFlag(peopleFlagInput).pipe(
            switchMap(() => this.userService.getRenterProfile().pipe(
              tap(dto => {
                syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
              }),
              catchError(() => of(null))
            ))
          );
        }

        const peopleInput: SaveRenterProfilePeopleInput = {
          renterProfileCode,
          people: savedPeople.map(person => ({
            fullName: person.fullName,
            isOver18: person.isOver18,
            isRetired: person.isRetired,
            isDependant: person.isDependant,
            income: person.income,
            emailAddress: person.emailAddress || null,
            mobilePhone: person.mobilePhone || null,
            relationshipType: person.relationshipType,
            isTenant: person.isTenant
          }))
        };

        return this.userService.savePeople(peopleInput).pipe(
          switchMap(() => this.userService.getRenterProfile().pipe(
            tap(dto => {
              syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
            }),
            catchError(() => of(null))
          ))
        );
      })
    ).subscribe({
      next: (result) => {
        if (result === null) {
          this.isSaving = false;
          return;
        }

        markSectionDbSaved(this.section!.title);
        if (shouldNotifyTenantVerification) {
          this.toastr.info('Email has been sent to the other tenant to verify');
        }
        this.toastr.success(`${this.section!.title} added successfully`);
        this.isSaving = false;
        this.router.navigate(['/user-profile', 'renter-profile']);
      },
      error: () => {
        this.isSaving = false;
      }
    });
  }

  private resolveRenterProfileCode(): Observable<string | null> {
    const storedCode = getStoredRenterProfileCode();
    if (storedCode) {
      return of(storedCode);
    }

    return this.userService.getRenterProfile().pipe(
      map(dto => {
        syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
        return dto.renterProfileCode || null;
      }),
      catchError(() => of(null))
    );
  }

  private resolveRenterProfileId(): Observable<number | null> {
    return this.userService.getRenterProfile().pipe(
      map(dto => {
        syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
        return Number.isFinite(dto.id) && dto.id > 0 ? dto.id : null;
      }),
      catchError(() => of(null))
    );
  }

  isFieldInvalid(name: string, required?: boolean, type?: string): boolean {
    const shouldValidate = this.isAddressHistorySection ? this.submittedAddressEntry : this.submitted;
    if (!required || !shouldValidate) {
      return false;
    }

    const value = this.formData[name];
    if (type === 'checkbox') {
      return value !== true;
    }

    return value === null || value === undefined || String(value).trim() === '';
  }

  get isAddressHistorySection(): boolean {
    return this.section?.key === 'address-history';
  }

  get isFinancesSection(): boolean {
    return this.section?.key === 'finances';
  }

  get isIdentityDocumentsSection(): boolean {
    return this.section?.key === 'identity-documents';
  }

  get isPeopleSection(): boolean {
    return this.section?.key === 'people';
  }

  get isPetsSection(): boolean {
    return this.section?.key === 'pets';
  }

  get completedPeopleCount(): number {
    return this.peopleList.length;
  }

  get adultPeopleCount(): number {
    return this.peopleList.filter(person => this.isAdultPerson(person)).length;
  }

  get under18PeopleCount(): number {
    return this.peopleList.filter(person => this.isMinorPerson(person)).length;
  }

  get completedPetCount(): number {
    return this.petsList.length;
  }

  get microChippedPetCount(): number {
    return this.petsList.filter(pet => String(pet.microChipNumber || '').trim() !== '').length;
  }

  get identifiedPetCount(): number {
    return this.petsList.filter(pet => String(pet.identificationNumber || '').trim() !== '').length;
  }

  get canSubmitPeople(): boolean {
    const hasValidPeopleList = this.peopleList.length > 0 && !this.hasIncompletePeopleEntries();
    const canSubmitAsLivingAlone = this.isLivingAlone;

    return !this.isSaving && (hasValidPeopleList || canSubmitAsLivingAlone);
  }

  get canSubmitPets(): boolean {
    return !this.isSaving
      && ((this.hasNoPets && this.petsList.length === 0)
        || (this.petsList.length > 0 && !this.hasIncompletePetEntries()));
  }

  get isLivingAloneToggleDisabled(): boolean {
    return this.peopleList.length > 0;
  }

  get isNoPetsToggleDisabled(): boolean {
    return this.petsList.length > 0;
  }

  get orderedPeopleList(): HouseholdPersonEntry[] {
    return [...this.peopleList].sort((a, b) => {
      const adultDiff = Number(b.isOver18) - Number(a.isOver18);
      if (adultDiff !== 0) {
        return adultDiff;
      }

      return a.fullName.localeCompare(b.fullName);
    });
  }

  get orderedPetsList(): HouseholdPetEntry[] {
    return [...this.petsList].sort((a, b) => {
      const birthDateA = String(a.dateOfBirth || '');
      const birthDateB = String(b.dateOfBirth || '');
      if (birthDateA !== birthDateB) {
        return birthDateB.localeCompare(birthDateA);
      }

      return a.dogName.localeCompare(b.dogName);
    });
  }

  get salarySlips(): SalarySlipItem[] {
    const raw = this.formData['salarySlips'];
    if (!Array.isArray(raw)) {
      return [];
    }

    return raw
      .map(item => {
        const fileName = String((item as Record<string, unknown>)['fileName'] || '').trim();
        const fileDataUrl = String((item as Record<string, unknown>)['fileDataUrl'] || '').trim();
        return { fileName, fileDataUrl };
      })
      .filter(item => item.fileName !== '' && item.fileDataUrl !== '');
  }

  get orderedAddressHistoryList(): AddressHistoryEntry[] {
    return [...this.addressHistoryList].sort((a, b) => Number(b.isCurrentAddress) - Number(a.isCurrentAddress));
  }

  get filteredRealEstateAgents(): RealEstateAgentItem[] {
    const keyword = this.agentSearchQuery.trim().toLowerCase();
    if (!keyword) {
      return this.realEstateAgents;
    }

    return this.realEstateAgents.filter(agent =>
      agent.name.toLowerCase().includes(keyword)
      || agent.email.toLowerCase().includes(keyword)
      || agent.phone.includes(keyword)
    );
  }

  get needsAgentInfo(): boolean {
    const addressType = Number(this.formData['addressType'] || 0);
    return addressType === 1 || addressType === 3;
  }

  get requiresFamilyContactPhone(): boolean {
    const addressType = Number(this.formData['addressType'] || 0);
    return addressType === 4;
  }

  addOrUpdateAddress(): void {
    this.submittedAddressEntry = true;

    if (!this.isAddressFormValid()) {
      return;
    }

    const entry: AddressHistoryEntry = {
      id: this.editingAddressId || this.createAddressId(),
      address: this.composeAddressSummary(),
      unit: String(this.formData['unit'] || '').trim(),
      street: String(this.formData['street'] || '').trim(),
      cityName: String(this.formData['cityName'] || '').trim(),
      stateOrProvince: String(this.formData['stateOrProvince'] || '').trim(),
      country: String(this.formData['country'] || '').trim(),
      postalCode: String(this.formData['postalCode'] || '').trim(),
      lat: String(this.formData['lat'] || '').trim(),
      long: String(this.formData['long'] || '').trim(),
      addressType: Number(this.formData['addressType'] || 0),
      yearsAtAddress: String(this.formData['yearsAtAddress'] || '').trim(),
      startDate: String(this.formData['startDate'] || '').trim(),
      endDate: String(this.formData['endDate'] || '').trim(),
      isCurrentAddress: Boolean(this.formData['isCurrentAddress']),
      applicantName: String(this.formData['applicantName'] || '').trim(),
      proofType: String(this.formData['proofType'] || '').trim() as AddressHistoryEntry['proofType'],
      realEstateAgentIdIfRented: this.toNullableNumber(this.formData['realEstateAgentIdIfRented']),
      agentEmailIfRented: String(this.formData['agentEmailIfRented'] || '').trim(),
      agentPhoneIfRented: String(this.formData['agentPhoneIfRented'] || '').trim(),
      ifRentedFromPrivateOwner: Boolean(this.formData['ifRentedFromPrivateOwner']),
      realEstateAgentName: String(this.formData['realEstateAgentName'] || '').trim(),
      title: String(this.formData['title'] || '').trim(),
      url: String(this.formData['url'] || '').trim(),
      addressProofFileName: String(this.formData['addressProofFileName'] || '').trim(),
      addressProofFileDataUrl: String(this.formData['addressProofFileDataUrl'] || '').trim()
    };

    if (this.editingAddressId) {
      this.addressHistoryList = this.addressHistoryList.map(item =>
        item.id === this.editingAddressId ? entry : item
      );
    } else {
      this.addressHistoryList = [entry, ...this.addressHistoryList];
    }

    if (entry.isCurrentAddress) {
      this.addressHistoryList = this.addressHistoryList.map(item =>
        item.id === entry.id ? item : { ...item, isCurrentAddress: false }
      );
    }

    this.cancelAddressEdit();
  }

  addOrUpdatePerson(): void {
    this.submittedPeopleEntry = true;

    if (!this.isPeopleFormValid()) {
      return;
    }

    const existingPerson = this.editingPeopleId
      ? this.peopleList.find(person => person.id === this.editingPeopleId) || null
      : null;

    const entry: HouseholdPersonEntry = {
      id: this.editingPeopleId || this.createPeopleId(),
      fullName: String(this.peopleForm.fullName || '').trim(),
      relationshipType: Number(this.peopleForm.relationshipType || 0),
      isOver18: this.peopleForm.isOver18 === 'yes',
      isRetired: this.parseNullableBoolean(this.peopleForm.isRetired),
      isDependant: this.peopleForm.isOver18 !== 'yes',
      emailAddress: String(this.peopleForm.emailAddress || '').trim(),
      mobilePhone: String(this.peopleForm.mobilePhone || '').trim(),
      isTenant: Boolean(this.peopleForm.isTenant),
      isVerified: existingPerson?.isVerified ?? false,
      income: this.parseNullableNumber(this.peopleForm.income)
    };

    if (this.editingPeopleId) {
      this.peopleList = this.peopleList.map(person => person.id === this.editingPeopleId ? entry : person);
    } else {
      this.peopleList = [entry, ...this.peopleList];
    }

    this.cancelPeopleEdit();
  }

  editPerson(person: HouseholdPersonEntry): void {
    this.editingPeopleId = person.id;
    this.peopleForm = {
      fullName: person.fullName,
      relationshipType: String(person.relationshipType || 0),
      isOver18: person.isOver18 ? 'yes' : 'no',
      isRetired: this.mapNullableBooleanToForm(person.isRetired),
      isTenant: person.isTenant,
      emailAddress: person.emailAddress,
      mobilePhone: person.mobilePhone,
      income: person.income === null ? '' : String(person.income)
    };
  }

  removePerson(id: string): void {
    const selected = this.peopleList.find(person => person.id === id);
    if (!selected) {
      return;
    }

    this.isSaving = true;
    this.resolveRenterProfileId().pipe(
      switchMap((renterProfileId) => {
        if (!renterProfileId) {
          this.toastr.error('Unable to resolve renter profile. Please refresh and try again.');
          return of(null);
        }

        const removePeopleInput: RemoveRenterProfilePeopleInput = {
          renterProfileId,
          fullName: selected.fullName,
          relationshipType: selected.relationshipType
        };

        return this.userService.removePeople(removePeopleInput);
      })
    ).subscribe({
      next: (result) => {
        if (result === null) {
          this.isSaving = false;
          return;
        }

        const remainingPeople = this.peopleList.filter(person => person.id !== id);
        this.peopleList = remainingPeople;
        saveRenterProfileSectionData('people', {
          people: remainingPeople,
          isLivingAlone: this.isLivingAlone,
          isPeopleAdded: this.isLivingAlone,
          occupants: remainingPeople.length,
          dependants: remainingPeople.filter(person => person.isDependant || !person.isOver18).length
        });

        if (this.editingPeopleId === id) {
          this.cancelPeopleEdit();
        }

        this.toastr.success('Person removed successfully');
        this.isSaving = false;
      },
      error: () => {
        this.isSaving = false;
      }
    });
  }

  cancelPeopleEdit(): void {
    this.editingPeopleId = null;
    this.peopleForm = this.createEmptyPeopleForm();
    this.submittedPeopleEntry = false;
  }

  addOrUpdatePet(): void {
    this.submittedPetEntry = true;

    if (!this.isPetFormValid()) {
      return;
    }

    const entry: HouseholdPetEntry = {
      id: this.editingPetId || this.createPetId(),
      dogName: String(this.petForm.dogName || '').trim(),
      dogBreed: Number(this.petForm.dogBreed) || 0,
      microChipNumber: String(this.petForm.microChipNumber || '').trim(),
      dateOfBirth: String(this.petForm.dateOfBirth || '').trim(),
      identificationNumber: String(this.petForm.identificationNumber || '').trim()
    };

    if (this.editingPetId) {
      this.petsList = this.petsList.map(pet => pet.id === this.editingPetId ? entry : pet);
    } else {
      this.petsList = [entry, ...this.petsList];
    }

    this.cancelPetEdit();
  }

  editPet(pet: HouseholdPetEntry): void {
    this.editingPetId = pet.id;
    this.petForm = {
      dogName: pet.dogName,
      dogBreed: String(pet.dogBreed || ''),
      microChipNumber: pet.microChipNumber,
      dateOfBirth: pet.dateOfBirth,
      identificationNumber: pet.identificationNumber
    };
  }

  removePet(id: string): void {
    this.petsList = this.petsList.filter(pet => pet.id !== id);

    if (this.editingPetId === id) {
      this.cancelPetEdit();
    }
  }

  cancelPetEdit(): void {
    this.editingPetId = null;
    this.petForm = this.createEmptyPetForm();
    this.submittedPetEntry = false;
  }

  editAddress(item: AddressHistoryEntry): void {
    this.editingAddressId = item.id;
    this.formData = {
      address: item.address,
      unit: item.unit,
      street: item.street,
      cityName: item.cityName,
      stateOrProvince: item.stateOrProvince,
      country: item.country,
      postalCode: item.postalCode,
      lat: item.lat,
      long: item.long,
      addressType: item.addressType,
      yearsAtAddress: item.yearsAtAddress,
      startDate: item.startDate,
      endDate: item.endDate,
      isCurrentAddress: item.isCurrentAddress,
      applicantName: item.applicantName,
      proofType: item.proofType,
      realEstateAgentIdIfRented: item.realEstateAgentIdIfRented,
      agentEmailIfRented: item.agentEmailIfRented,
      agentPhoneIfRented: item.agentPhoneIfRented,
      ifRentedFromPrivateOwner: item.ifRentedFromPrivateOwner,
      realEstateAgentName: item.realEstateAgentName,
      title: item.title,
      url: item.url,
      addressProofFileName: item.addressProofFileName,
      addressProofFileDataUrl: item.addressProofFileDataUrl
    };
    this.syncSelectedAgentFromForm();
    this.agentNotFound = item.title.trim() !== '' || item.url.trim() !== '';
  }

  removeAddress(id: string): void {
    this.addressHistoryList = this.addressHistoryList.filter(item => item.id !== id);

    if (this.editingAddressId === id) {
      this.cancelAddressEdit();
    }
  }

  cancelAddressEdit(): void {
    this.editingAddressId = null;
    this.resetAddressForm();
    this.submittedAddressEntry = false;
  }

  private isAddressFormValid(): boolean {
    const isManualAddress = Boolean(this.formData['addAddressManually']);
    const unit = String(this.formData['unit'] || '').trim();
    const street = String(this.formData['street'] || '').trim();
    const cityName = String(this.formData['cityName'] || '').trim();
    const stateOrProvince = String(this.formData['stateOrProvince'] || '').trim();
    const country = String(this.formData['country'] || '').trim();
    const postalCode = String(this.formData['postalCode'] || '').trim();
    const addressType = Number(this.formData['addressType'] || 0);
    const yearsAtAddress = String(this.formData['yearsAtAddress'] || '').trim();
    const startDate = String(this.formData['startDate'] || '').trim();
    const isCurrentAddress = Boolean(this.formData['isCurrentAddress']);
    const endDate = isCurrentAddress ? 'N/A' : String(this.formData['endDate'] || '').trim();
    const applicantName = String(this.formData['applicantName'] || '').trim();
    const proofType = String(this.formData['proofType'] || '').trim();
    const addressProofFileDataUrl = String(this.formData['addressProofFileDataUrl'] || '').trim();
    const familyContactPhoneValid = !this.requiresFamilyContactPhone
      || String(this.formData['agentPhoneIfRented'] || '').trim() !== '';
    const manualAddressValid = !isManualAddress || (
      unit !== ''
      && street !== ''
      && cityName !== ''
      && stateOrProvince !== ''
      && country !== ''
      && postalCode !== ''
    );

    const rentingValid = addressType !== 1 || this.isRentingFieldsValid();

    return unit !== ''
      && street !== ''
      && manualAddressValid
      && addressType >= 0
      && yearsAtAddress !== ''
      && startDate !== ''
      && endDate !== ''
      && applicantName !== ''
      && this.isAllowedProofType(proofType)
      && addressProofFileDataUrl !== ''
        && familyContactPhoneValid
      && rentingValid;
  }

  private resetAddressForm(): void {
    this.formData = {
      address: '',
      addAddressManually: false,
      searchAddress: '',
      unit: '',
      street: '',
      cityName: '',
      stateOrProvince: '',
      district: '',
      country: '',
      postalCode: '',
      lat: '',
      long: '',
      addressType: 0,
      yearsAtAddress: '',
      startDate: '',
      endDate: '',
      isCurrentAddress: false,
      applicantName: '',
      proofType: '',
      realEstateAgentIdIfRented: '',
      agentEmailIfRented: '',
      agentPhoneIfRented: '',
      ifRentedFromPrivateOwner: false,
      realEstateAgentName: '',
      title: '',
      url: '',
      addressProofFileName: '',
      addressProofFileDataUrl: ''
    };
    this.selectedRealEstateAgent = null;
    this.agentNotFound = false;
    this.agentSearchQuery = '';
    this.selectedAddress = null;
    this.districtList = [];
    this.cityList = [];
  }

  shouldShowAddressHistoryField(fieldName: string): boolean {
    if (!this.isAddressHistorySection) {
      return true;
    }

    if (fieldName === 'endDate' && Boolean(this.formData['isCurrentAddress'])) {
      return false;
    }

    return true;
  }

  onCurrentAddressChange(): void {
    if (Boolean(this.formData['isCurrentAddress'])) {
      this.formData['endDate'] = '';
    }
  }

  onAddressTypeChange(): void {
    if (!this.needsAgentInfo) {
      this.resetRentingFields();
    }
  }

  onIfRentedFromPrivateOwnerChange(): void {
    if (Boolean(this.formData['ifRentedFromPrivateOwner'])) {
      this.selectedRealEstateAgent = null;
      this.formData['realEstateAgentIdIfRented'] = '';
      this.agentNotFound = false;
      this.formData['title'] = '';
      this.formData['url'] = '';
      return;
    }

    this.formData['realEstateAgentName'] = '';
  }

  openAgentSearchModal(): void {
    this.agentSearchModalOpen = true;
    this.agentSearchQuery = '';
  }

  closeAgentSearchModal(): void {
    this.agentSearchModalOpen = false;
  }

  selectRealEstateAgent(agent: RealEstateAgentItem): void {
    this.selectedRealEstateAgent = agent;
    this.agentNotFound = false;
    this.formData['realEstateAgentIdIfRented'] = agent.id;
    this.formData['agentEmailIfRented'] = agent.email;
    this.formData['agentPhoneIfRented'] = agent.phone;
    this.formData['title'] = '';
    this.formData['url'] = '';
    this.agentSearchModalOpen = false;
  }

  markAgentNotFound(): void {
    this.selectedRealEstateAgent = null;
    this.agentNotFound = true;
    this.formData['realEstateAgentIdIfRented'] = '';
    this.agentSearchModalOpen = false;
  }

  getSelectedAddressTypeLabel(value: number): string {
    const selected = this.addressTypeOptions.find(item => item.value === value);
    return selected?.label || 'None';
  }

  onAddressProofSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      this.formData['addressProofFileName'] = '';
      this.formData['addressProofFileDataUrl'] = '';
      return;
    }

    void this.readUploadFileWithWatermark(file)
      .then((dataUrl) => {
        this.formData['addressProofFileName'] = file.name;
        this.formData['addressProofFileDataUrl'] = dataUrl;
      })
      .catch(() => {
        this.formData['addressProofFileName'] = '';
        this.formData['addressProofFileDataUrl'] = '';
        this.toastr.error(`Unable to process ${file.name}.`);
      });
  }

  onSalarySlipsSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files;

    if (!files || files.length === 0) {
      return;
    }

    const currentSlips = this.salarySlips;
    const fileList = Array.from(files);

    fileList.forEach(file => {
      void this.readUploadFileWithWatermark(file)
        .then((fileDataUrl) => {
          const normalizedDataUrl = String(fileDataUrl || '').trim();
          if (normalizedDataUrl === '') {
            return;
          }

          this.formData['salarySlips'] = [
            ...this.salarySlips,
            {
              fileName: file.name,
              fileDataUrl: normalizedDataUrl
            }
          ];
        })
        .catch(() => {
          this.toastr.error(`Unable to process ${file.name}.`);
        });
    });

    if (currentSlips.length === 0) {
      this.formData['salarySlips'] = currentSlips;
    }

    input.value = '';
  }

  removeSalarySlip(index: number): void {
    const updated = this.salarySlips.filter((_, itemIndex) => itemIndex !== index);
    this.formData['salarySlips'] = updated;
  }

  onIdentityDocumentTypeChange(): void {
    this.formData['identityDocumentFileName'] = '';
    this.formData['identityDocumentFileDataUrl'] = '';
    this.formData['identityDocumentFileType'] = String(this.formData['documentType'] || '').trim();
  }

  onIdentityDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const documentType = String(this.formData['documentType'] || '').trim();

    if (!file || documentType === '') {
      this.formData['identityDocumentFileName'] = '';
      this.formData['identityDocumentFileDataUrl'] = '';
      this.formData['identityDocumentFileType'] = '';
      input.value = '';
      return;
    }

    void this.readUploadFileWithWatermark(file)
      .then((dataUrl) => {
        this.formData['identityDocumentFileName'] = file.name;
        this.formData['identityDocumentFileDataUrl'] = dataUrl;
        this.formData['identityDocumentFileType'] = documentType;
      })
      .catch(() => {
        this.formData['identityDocumentFileName'] = '';
        this.formData['identityDocumentFileDataUrl'] = '';
        this.formData['identityDocumentFileType'] = '';
        this.toastr.error(`Unable to process ${file.name}.`);
      });
  }

  private async readUploadFileWithWatermark(file: File): Promise<string> {
    if (this.imageWatermarkService.isImageFile(file)) {
      return this.imageWatermarkService.toWatermarkedDataUrl(file);
    }

    return this.readFileAsDataUrl(file);
  }

  private async readFileAsDataUrl(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  isIdentityDocumentMissing(): boolean {
    return this.submitted
      && this.isIdentityDocumentsSection
      && String(this.formData['identityDocumentFileDataUrl'] || '').trim() === '';
  }

  isPeopleFormInvalid(name: keyof PeopleFormState): boolean {
    if (!this.submittedPeopleEntry) {
      return false;
    }

    if (name === 'fullName' || name === 'isOver18') {
      const value = this.peopleForm[name];
      return String(value || '').trim() === '';
    }

    if (name === 'relationshipType') {
      return Number(this.peopleForm.relationshipType || 0) <= 0;
    }

    if (name === 'emailAddress' || name === 'mobilePhone' || name === 'income') {
      if (!this.peopleForm.isTenant) {
        return false;
      }

      if (name === 'emailAddress') {
        const value = this.peopleForm[name];
        return String(value || '').trim() === '';
      }

      return false;
    }

    return false;
  }

  isPetFormInvalid(name: keyof PetFormState): boolean {
    if (!this.submittedPetEntry) {
      return false;
    }

    if (name === 'dogName' || name === 'dateOfBirth') {
      return String(this.petForm[name] || '').trim() === '';
    }

    if (name === 'dogBreed') {
      return Number(this.petForm.dogBreed || 0) <= 0;
    }

    return false;
  }

  isAdultPerson(person: HouseholdPersonEntry): boolean {
    return person.isOver18;
  }

  isMinorPerson(person: HouseholdPersonEntry): boolean {
    return !person.isOver18;
  }

  isPeopleStatusVerified(person: HouseholdPersonEntry): boolean {
    return person.isOver18 && person.isVerified;
  }

  hasIncompletePeopleEntries(): boolean {
    return this.peopleList.some(person => !this.isPeopleEntryComplete(person));
  }

  hasIncompletePetEntries(): boolean {
    return this.petsList.some(pet => !this.isPetEntryComplete(pet));
  }

  isAddressProofMissing(): boolean {
    return this.submittedAddressEntry && String(this.formData['addressProofFileDataUrl'] || '').trim() === '';
  }

  isAddressProofTypeMissing(): boolean {
    const proofType = String(this.formData['proofType'] || '').trim();
    return this.submittedAddressEntry && !this.isAllowedProofType(proofType);
  }

  isRentingInfoInvalid(): boolean {
    return this.submittedAddressEntry && this.needsAgentInfo && !this.isRentingFieldsValid();
  }

  hasIncompleteAddressEntries(): boolean {
    return this.addressHistoryList.some(item => !this.isAddressEntryComplete(item));
  }

  getTotalProvedYears(): number {
    return this.addressHistoryList.reduce((sum, item) => {
      const years = Number(item.yearsAtAddress);
      return Number.isFinite(years) ? sum + years : sum;
    }, 0);
  }

  hasMinimumFiveProvedYears(): boolean {
    return this.getTotalProvedYears() >= 5;
  }

  private normalizeAddressHistory(sectionData: Record<string, unknown> | undefined): AddressHistoryEntry[] {
    const addresses = Array.isArray(sectionData?.['addresses'])
      ? (sectionData?.['addresses'] as Record<string, unknown>[])
      : [];

    if (addresses.length > 0) {
      return addresses.map(item => this.mapAddressEntry(item));
    }

    const hasLegacyAddressShape = Boolean(sectionData?.['currentAddress']);
    if (hasLegacyAddressShape) {
      return [this.mapAddressEntry(sectionData as Record<string, unknown>)];
    }

    return [];
  }

  private mapAddressEntry(item: Record<string, unknown>): AddressHistoryEntry {
    const unit = String(item['unit'] || '').trim();
    const street = String(item['street'] || '').trim();
    const cityName = String(item['cityName'] || '').trim();

    return {
      id: String(item['id'] || this.createAddressId()),
      address: String(item['address'] ?? item['currentAddress'] ?? [unit, street, cityName].filter(Boolean).join(', ')).trim(),
      unit,
      street,
      cityName,
      stateOrProvince: String(item['stateOrProvince'] || '').trim(),
      country: String(item['country'] || '').trim(),
      postalCode: String(item['postalCode'] || '').trim(),
      lat: String(item['lat'] || '').trim(),
      long: String(item['long'] || '').trim(),
      addressType: Number(item['addressType'] ?? 0),
      yearsAtAddress: String(item['yearsAtAddress'] || '').trim(),
      startDate: String(item['startDate'] || '').trim(),
      endDate: String(item['endDate'] || '').trim(),
      isCurrentAddress: Boolean(item['isCurrentAddress']),
      applicantName: String(item['applicantName'] || '').trim(),
      proofType: this.normalizeProofType(item['proofType']) as AddressHistoryEntry['proofType'],
      realEstateAgentIdIfRented: this.toNullableNumber(item['realEstateAgentIdIfRented']),
      agentEmailIfRented: String(item['agentEmailIfRented'] || '').trim(),
      agentPhoneIfRented: String(item['agentPhoneIfRented'] || '').trim(),
      ifRentedFromPrivateOwner: Boolean(item['ifRentedFromPrivateOwner']),
      realEstateAgentName: String(item['realEstateAgentName'] || '').trim(),
      title: String(item['title'] || '').trim(),
      url: String(item['url'] || '').trim(),
      addressProofFileName: String(item['addressProofFileName'] || '').trim(),
      addressProofFileDataUrl: String(item['addressProofFileDataUrl'] || '').trim()
    };
  }

  private isAddressEntryComplete(item: AddressHistoryEntry): boolean {
    const familyContactPhoneValid = item.addressType !== 4 || item.agentPhoneIfRented.trim() !== '';

    return item.address.trim() !== ''
      && item.addressType >= 0
      && item.yearsAtAddress.trim() !== ''
      && item.startDate.trim() !== ''
      && (item.isCurrentAddress || item.endDate.trim() !== '')
      && item.applicantName.trim() !== ''
      && this.isAllowedProofType(item.proofType)
      && familyContactPhoneValid
      && this.isRentingEntryValid(item)
      && item.addressProofFileName.trim() !== ''
      && item.addressProofFileDataUrl.trim() !== '';
  }

  getProofTypeLabel(type: string): string {
    if (type === 'water-bill') return 'Water Bill';
    if (type === 'electricity-bill') return 'Electricity Bill';
    if (type === 'telecom-bill') return 'Telecom Bill';
    return 'Unknown';
  }

  private normalizeProofType(value: unknown): string {
    const proofType = String(value || '').trim();
    return this.isAllowedProofType(proofType) ? proofType : '';
  }

  private isRentingEntryValid(item: AddressHistoryEntry): boolean {
    if (![1, 3].includes(item.addressType)) {
      return true;
    }

    const hasAgentContact = item.agentEmailIfRented.trim() !== '' && item.agentPhoneIfRented.trim() !== '';
    if (!hasAgentContact) {
      return false;
    }

    if (item.ifRentedFromPrivateOwner) {
      return item.realEstateAgentName.trim() !== '';
    }

    const hasSelectedAgent = item.realEstateAgentIdIfRented !== null && item.realEstateAgentIdIfRented > 0;
    const hasManualAgent = item.title.trim() !== '' && item.url.trim() !== '';
    return hasSelectedAgent || hasManualAgent;
  }

  private isRentingFieldsValid(): boolean {
    const addressType = Number(this.formData['addressType'] || 0);
    if (![1, 3].includes(addressType)) {
      return true;
    }

    const agentEmail = String(this.formData['agentEmailIfRented'] || '').trim();
    const agentPhone = String(this.formData['agentPhoneIfRented'] || '').trim();
    if (agentEmail === '' || agentPhone === '') {
      return false;
    }

    const fromPrivateOwner = Boolean(this.formData['ifRentedFromPrivateOwner']);
    if (fromPrivateOwner) {
      return String(this.formData['realEstateAgentName'] || '').trim() !== '';
    }

    const selectedAgentId = this.toNullableNumber(this.formData['realEstateAgentIdIfRented']);
    const title = String(this.formData['title'] || '').trim();
    const url = String(this.formData['url'] || '').trim();
    return (selectedAgentId !== null && selectedAgentId > 0) || (title !== '' && url !== '');
  }

  private resetRentingFields(): void {
    this.formData['realEstateAgentIdIfRented'] = '';
    this.formData['agentEmailIfRented'] = '';
    this.formData['agentPhoneIfRented'] = '';
    this.formData['ifRentedFromPrivateOwner'] = false;
    this.formData['realEstateAgentName'] = '';
    this.formData['title'] = '';
    this.formData['url'] = '';
    this.selectedRealEstateAgent = null;
    this.agentNotFound = false;
  }

  private syncSelectedAgentFromForm(): void {
    const selectedId = this.toNullableNumber(this.formData['realEstateAgentIdIfRented']);
    this.selectedRealEstateAgent = selectedId
      ? this.realEstateAgents.find(item => item.id === selectedId) || null
      : null;
  }

  private toNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private isAllowedProofType(value: string): boolean {
    return ['water-bill', 'electricity-bill', 'telecom-bill'].includes(value);
  }

  private createAddressId(): string {
    return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  private createPeopleId(): string {
    return `person_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  private createPetId(): string {
    return `pet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  private createEmptyPeopleForm(): PeopleFormState {
    return {
      fullName: '',
      relationshipType: '0',
      isOver18: '',
      isRetired: '',
      isTenant: false,
      emailAddress: '',
      mobilePhone: '',
      income: ''
    };
  }

  private createEmptyPetForm(): PetFormState {
    return {
      dogName: '',
      dogBreed: '',
      microChipNumber: '',
      dateOfBirth: '',
      identificationNumber: ''
    };
  }

  private resetPeopleForm(): void {
    this.peopleForm = this.createEmptyPeopleForm();
    this.editingPeopleId = null;
    this.submittedPeopleEntry = false;
  }

  private resetPetForm(): void {
    this.petForm = this.createEmptyPetForm();
    this.editingPetId = null;
    this.submittedPetEntry = false;
  }

  private normalizePetsList(sectionData: Record<string, unknown> | undefined): HouseholdPetEntry[] {
    const pets = Array.isArray(sectionData?.['pets'])
      ? (sectionData?.['pets'] as Record<string, unknown>[])
      : [];

    return pets
      .map(pet => ({
        id: String(pet['id'] || this.createPetId()),
        dogName: String(pet['dogName'] ?? pet['DogName'] ?? '').trim(),
        dogBreed: Number(pet['dogBreed'] ?? pet['DogBreed'] ?? 0) || 0,
        microChipNumber: String(pet['microChipNumber'] ?? pet['MicroChipNumber'] ?? '').trim(),
        dateOfBirth: String(pet['dateOfBirth'] ?? pet['DateOfBirth'] ?? '').trim(),
        identificationNumber: String(pet['identificationNumber'] ?? pet['IdentificationNumber'] ?? '').trim()
      }))
      .filter(pet => pet.dogName !== '' || pet.dogBreed > 0 || pet.dateOfBirth !== '');
  }

  private normalizePeopleList(sectionData: Record<string, unknown> | undefined): HouseholdPersonEntry[] {
    const people = Array.isArray(sectionData?.['people'])
      ? (sectionData?.['people'] as Record<string, unknown>[])
      : [];

    return people
      .map(person => ({
        id: String(person['id'] || this.createPeopleId()),
        fullName: String(person['fullName'] || '').trim(),
        relationshipType: this.resolveRelationshipType(person),
        isOver18: this.resolveIsOver18(person),
        isRetired: this.resolveNullableBoolean(person['isRetired']),
        isDependant: !this.resolveIsOver18(person),
        emailAddress: String(person['emailAddress'] || '').trim(),
        mobilePhone: String(person['mobilePhone'] ?? person['phoneNumber'] ?? '').trim(),
        isTenant: Boolean(person['isTenant']),
        isVerified: this.resolveIsVerified(person),
        income: this.parseNullableNumber(person['income'])
      }))
      .filter(person => person.fullName !== '');
  }

  private isPeopleFormValid(): boolean {
    const fullName = String(this.peopleForm.fullName || '').trim();
    const relationshipType = Number(this.peopleForm.relationshipType || 0);
    const isOver18 = this.peopleForm.isOver18;
    const isTenant = Boolean(this.peopleForm.isTenant);
    const emailAddress = String(this.peopleForm.emailAddress || '').trim();
    const mobilePhone = String(this.peopleForm.mobilePhone || '').trim();
    const tenantDetailsValid = !isTenant || emailAddress !== '';

    return fullName !== '' && relationshipType > 0 && isOver18 !== '' && tenantDetailsValid;
  }

  private isPetFormValid(): boolean {
    const dogName = String(this.petForm.dogName || '').trim();
    const dogBreed = Number(this.petForm.dogBreed || 0);
    const dateOfBirth = String(this.petForm.dateOfBirth || '').trim();

    return dogName !== '' && dogBreed > 0 && dateOfBirth !== '';
  }

  private resolveHasNoPets(sectionData: Record<string, unknown> | undefined): boolean {
    const direct = sectionData?.['hasNoPets'];
    if (typeof direct === 'boolean') {
      return direct;
    }

    const hasPets = sectionData?.['hasPets'];
    if (typeof hasPets === 'boolean') {
      return !hasPets;
    }

    return String(hasPets || '').trim().toLowerCase() === 'no';
  }

  isPeopleEntryComplete(person: HouseholdPersonEntry): boolean {
    const emailAddress = String(person.emailAddress || '').trim();
    const tenantDetailsValid = !person.isTenant || emailAddress !== '';

    return String(person.fullName || '').trim() !== ''
      && Number(person.relationshipType || 0) > 0
      && tenantDetailsValid;
  }

  isPetEntryComplete(pet: HouseholdPetEntry): boolean {
    return String(pet.dogName || '').trim() !== ''
      && Number(pet.dogBreed || 0) > 0
      && String(pet.dateOfBirth || '').trim() !== '';
  }

  isTenantFieldVisible(): boolean {
    return Boolean(this.peopleForm.isTenant);
  }

  onTenantToggle(): void {
    if (!this.peopleForm.isTenant) {
      this.peopleForm.emailAddress = '';
      this.peopleForm.mobilePhone = '';
      this.peopleForm.income = '';
    }
  }

  onLivingAloneToggle(): void {
    if (!this.isLivingAlone) {
      return;
    }

    this.editingPeopleId = null;
    this.submittedPeopleEntry = false;
    this.peopleForm = this.createEmptyPeopleForm();
  }

  onNoPetsToggle(): void {
    if (!this.hasNoPets) {
      return;
    }

    this.editingPetId = null;
    this.submittedPetEntry = false;
    this.petForm = this.createEmptyPetForm();
  }

  onOver18Change(): void {
    if (this.peopleForm.isOver18 !== 'yes') {
      this.peopleForm.isRetired = '';
    }
  }

  getRelationshipTypeLabel(type: number): string {
    return this.relationshipTypeOptions.find(option => option.value === type)?.label || 'None';
  }

  getDogBreedLabel(type: number): string {
    return type > 0 ? `Breed code ${type}` : 'Unknown breed';
  }

  private resolveRelationshipType(person: Record<string, unknown>): number {
    const value = Number(person['relationshipType'] || 0);
    if (Number.isFinite(value) && value >= 0) {
      return value;
    }

    const legacyRelationship = String(person['relationship'] || '').trim().toLowerCase();
    if (legacyRelationship === 'mother') return 1;
    if (legacyRelationship === 'father') return 2;
    if (legacyRelationship === 'friend') return 3;
    if (legacyRelationship === 'fience' || legacyRelationship === 'fiance') return 4;
    if (legacyRelationship === 'spouse') return 5;
    if (legacyRelationship === 'relative') return 6;
    if (legacyRelationship === 'manager') return 7;
    if (legacyRelationship === 'coworker' || legacyRelationship === 'co worker') return 8;
    if (legacyRelationship === 'colleague') return 9;

    return 0;
  }

  private resolveIsOver18(person: Record<string, unknown>): boolean {
    if (typeof person['isOver18'] === 'boolean') {
      return person['isOver18'];
    }

    const legacyAge = Number(person['age'] || 0);
    return Number.isFinite(legacyAge) && legacyAge >= 18;
  }

  private resolveIsVerified(person: Record<string, unknown>): boolean {
    if (typeof person['isVerified'] === 'boolean') {
      return person['isVerified'];
    }

    return false;
  }

  private resolveNullableBoolean(value: unknown): boolean | null {
    if (typeof value === 'boolean') {
      return value;
    }

    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }

    return null;
  }

  private mapNullableBooleanToForm(value: boolean | null): '' | 'yes' | 'no' {
    if (value === true) {
      return 'yes';
    }

    if (value === false) {
      return 'no';
    }

    return '';
  }

  private parseNullableBoolean(value: '' | 'yes' | 'no'): boolean | null {
    if (value === 'yes') {
      return true;
    }

    if (value === 'no') {
      return false;
    }

    return null;
  }

  private parseNullableNumber(value: unknown): number | null {
    const raw = String(value ?? '').trim();
    if (raw === '') {
      return null;
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private resolveAddressProofDocument(): DocumentFileItemInput | null {
    const candidate = this.addressHistoryList.find(item =>
      item.addressProofFileName.trim() !== '' && item.addressProofFileDataUrl.trim() !== ''
    );

    if (!candidate) {
      return null;
    }

    return this.createDocumentFileItem(
      candidate.addressProofFileName,
      candidate.addressProofFileDataUrl
    );
  }

  private createDocumentFileItem(fileName: string, fileDataUrl: string): DocumentFileItemInput | null {
    const normalizedName = String(fileName || '').trim();
    const normalizedData = String(fileDataUrl || '').trim();

    if (normalizedName === '' || normalizedData === '') {
      return null;
    }

    return {
      file: normalizedData,
      fileName: normalizedName
    };
  }

  private mapIdentityDocumentType(value: string): number {
    if (value === 'nic') return 1;
    if (value === 'passport') return 2;
    if (value === 'license') return 3;
    return 0;
  }

  onSearchAddress(event: { term: string; items: any[] }): void {
    this.searchAddressInput$.next(event.term || '');
  }

  onSelectAddress(selectedAddress: any): void {
    if (this.isManualAddressEnabled) {
      return;
    }

    this.selectedAddress = selectedAddress;

    if (!selectedAddress) {
      return;
    }

    this.formData['unit'] = String(selectedAddress.unit || selectedAddress.unitNo || '').trim();
    this.formData['street'] = String(selectedAddress.street || '').trim();
    this.formData['cityName'] = String(selectedAddress.city || selectedAddress.cityName || '').trim();
    this.formData['stateOrProvince'] = String(selectedAddress.stateOrProvince || selectedAddress.province || '').trim();
    this.formData['country'] = String(selectedAddress.country || '').trim();
    this.formData['postalCode'] = String(selectedAddress.postalCode || '').trim();
    this.formData['lat'] = String(selectedAddress.lat || '').trim();
    this.formData['long'] = String(selectedAddress.long || '').trim();
    this.formData['address'] = this.composeAddressSummary();

    const state = String(this.formData['stateOrProvince'] || '').trim();
    const district = String(selectedAddress.district || '').trim();

    if (state) {
      this.formData['district'] = district;
      this.loadDistricts(state, district);
    }
  }

  onAddAddressManuallyChange(): void {
    if (this.isManualAddressEnabled) {
      this.selectedAddress = null;
      this.formData['searchAddress'] = '';
      this.addressResults = [];
      this.formData['lat'] = '';
      this.formData['long'] = '';
      return;
    }

    this.formData['district'] = '';
  }

  onProvinceFocus(): void {
    this.provinceInput$.next('');
  }

  onProvinceSearch(event: any): void {
    this.provinceInput$.next(event?.term || '');
  }

  onDistrictSearch(event: any): void {
    this.districtInput$.next(event?.term || '');
  }

  onCitySearch(event: any): void {
    this.cityInput$.next(event?.term || '');
  }

  onProvinceSelectionChange(provinceName: any): void {
    const selectedProvince = this.getLocationName(provinceName);
    this.formData['stateOrProvince'] = selectedProvince;
    this.formData['cityName'] = '';
    this.formData['district'] = '';
    this.cityList = [];
    this.loadDistricts(selectedProvince);
    this.formData['address'] = this.composeAddressSummary();
  }

  onDistrictSelectionChange(districtName: any): void {
    const selectedDistrict = this.getLocationName(districtName);
    this.formData['district'] = selectedDistrict;
    this.formData['cityName'] = '';
    this.cityList = [];
    this.loadCities(
      String(this.formData['stateOrProvince'] || '').trim(),
      selectedDistrict,
      ''
    );
  }

  onCitySelectionChange(city: any): void {
    this.formData['cityName'] = this.getLocationName(city);
    this.formData['address'] = this.composeAddressSummary();
  }

  onAddressPartsChanged(): void {
    this.formData['address'] = this.composeAddressSummary();
  }

  private initAddressLookupStreams(): void {
    this.provinceInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.provinceLoading = true)),
        switchMap((term: string) => this.masterLocationService.getProvinces(term)),
        tap(() => (this.provinceLoading = false)),
        catchError(() => {
          this.provinceLoading = false;
          return of([]);
        })
      )
      .subscribe((provinces: any[]) => {
        this.provinceList = provinces;
      });

    this.districtInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.districtLoading = true)),
        switchMap((term: string) => this.fetchDistricts(String(this.formData['stateOrProvince'] || ''), term)),
        tap(() => (this.districtLoading = false)),
        catchError(() => {
          this.districtLoading = false;
          return of([]);
        })
      )
      .subscribe((districts: any[]) => {
        this.districtList = districts;
      });

    this.cityInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.cityLoading = true)),
        switchMap((term: string) => this.fetchCities(
          String(this.formData['stateOrProvince'] || ''),
          String(this.formData['district'] || ''),
          term
        )),
        tap(() => (this.cityLoading = false)),
        catchError(() => {
          this.cityLoading = false;
          return of([]);
        })
      )
      .subscribe((cities: any[]) => {
        this.cityList = cities;
      });

    this.searchAddressInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.addressLoading = true)),
        switchMap(term => this.fetchAddressResults(term)),
        tap(() => (this.addressLoading = false)),
        catchError(() => {
          this.addressLoading = false;
          return of([]);
        })
      )
      .subscribe((results: any[]) => {
        this.addressResults = results.map((addr: any) => {
          // The index writes the whole address as one line; the pieces are only
          // joined up when it did not, so a row is never shown blank.
          const composed = [addr.unit, addr.street, addr.city || addr.cityName, addr.stateOrProvince, addr.postalCode]
            .filter((item: any) => String(item || '').trim() !== '')
            .join(', ');

          const displayName = String(addr.displayName || '').trim() || composed;

          return { ...addr, displayName, fullAddress: displayName };
        });
      });

    this.provinceInput$.next('');
  }

  /**
   * The same address book the advert form searches, through the shared service.
   *
   * This used to post straight to http://localhost:7002, a machine that only
   * ever existed on one developer's desk - so the typeahead never returned a
   * thing for anybody else. It also read the response as a bare array, which it
   * is not: the rows arrive under `suggestions`, beside the flag saying whether
   * the index could be reached at all.
   */
  private fetchAddressResults(address: string): Observable<any[]> {
    if (!address) {
      this.addressSearchUnavailable = false;
      return of([]);
    }

    return this.addressSearchService.suggest(address).pipe(
      map(result => {
        // "No address matches" invites another spelling; "the search is down"
        // invites filling the address in by hand. The form has that second
        // option, so saying which one this is actually leads somewhere.
        this.addressSearchUnavailable = result.isAvailable === false;
        return (result.suggestions || []).filter((item: any) => item != null);
      })
    );
  }

  private fetchDistricts(provinceName: string, term: string): Observable<any[]> {
    return this.masterLocationService.searchDistricts(provinceName, term);
  }

  private fetchCities(provinceName: string, districtName: string, term: string): Observable<any[]> {
    return this.masterLocationService.searchCities(provinceName, districtName, term);
  }

  private loadDistricts(provinceName: string, selectedDistrict: string = ''): void {
    if (!provinceName) {
      this.districtList = [];
      this.formData['district'] = '';
      return;
    }

    this.districtLoading = true;
    this.fetchDistricts(provinceName, '').subscribe(districts => {
      this.districtList = districts;
      this.districtLoading = false;
      this.formData['district'] = selectedDistrict;
      if (selectedDistrict) {
        this.loadCities(provinceName, selectedDistrict, '');
      }
    });
  }

  private loadCities(provinceName: string, districtName: string, term: string): void {
    if (!provinceName || !districtName) {
      this.cityList = [];
      return;
    }

    this.cityLoading = true;
    this.fetchCities(provinceName, districtName, term).subscribe(cities => {
      this.cityList = cities;
      this.cityLoading = false;
    });
  }

  private composeAddressSummary(): string {
    return [
      String(this.formData['unit'] || '').trim(),
      String(this.formData['street'] || '').trim(),
      String(this.formData['cityName'] || '').trim(),
      String(this.formData['stateOrProvince'] || '').trim(),
      String(this.formData['country'] || '').trim()
    ]
      .filter(part => part !== '')
      .join(', ');
  }

  private getLocationName(value: any): string {
    if (typeof value === 'string') {
      return value.trim();
    }

    if (value && typeof value === 'object') {
      return String(value.name || '').trim();
    }

    return '';
  }

  get isManualAddressEnabled(): boolean {
    return Boolean(this.formData['addAddressManually']);
  }
}
