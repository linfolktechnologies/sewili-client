import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import { catchError, debounceTime, map, Observable, of, Subject, switchMap, tap } from 'rxjs';
import {
  DocumentFileItemInput,
  SaveRenterProfileAddressesInput,
  SaveRenterProfileEmploymentInput,
  SaveRenterProfileFinancesInput,
  SaveRenterProfileIdentityInput,
  SaveRenterProfilePersonalDetailsInput
} from '../../../shared/models/renter-profile.model';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { getStoredRenterProfileCode, getStoredRenterProfileData, isSectionCompleted, markSectionDbSaved, RENTER_PROFILE_SECTIONS, RenterProfileSection, saveRenterProfileSectionData, syncRenterProfileSummaryToStorage } from '../user-renter-profile/renter-profile-sections';
import { UserService } from '../user.service';
import { ToastrService } from 'ngx-toastr';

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

@Component({
  selector: 'app-user-renter-profile-section',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NgSelectModule],
  templateUrl: './user-renter-profile-section.component.html',
  styleUrl: './user-renter-profile-section.component.scss'
})
export class UserRenterProfileSectionComponent {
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
  searchAddressInput$ = new Subject<string>();
  selectedAddress: any = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private masterLocationService: MasterLocationService,
    private userService: UserService,
    private toastr: ToastrService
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

    const reader = new FileReader();
    reader.onload = () => {
      this.formData['addressProofFileName'] = file.name;
      this.formData['addressProofFileDataUrl'] = String(reader.result || '');
    };
    reader.readAsDataURL(file);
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
      const reader = new FileReader();
      reader.onload = () => {
        const fileDataUrl = String(reader.result || '').trim();
        if (fileDataUrl === '') {
          return;
        }

        this.formData['salarySlips'] = [
          ...this.salarySlips,
          {
            fileName: file.name,
            fileDataUrl
          }
        ];
      };
      reader.readAsDataURL(file);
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

    const reader = new FileReader();
    reader.onload = () => {
      this.formData['identityDocumentFileName'] = file.name;
      this.formData['identityDocumentFileDataUrl'] = String(reader.result || '');
      this.formData['identityDocumentFileType'] = documentType;
    };
    reader.readAsDataURL(file);
  }

  isIdentityDocumentMissing(): boolean {
    return this.submitted
      && this.isIdentityDocumentsSection
      && String(this.formData['identityDocumentFileDataUrl'] || '').trim() === '';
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
        this.addressResults = results.map((addr: any) => ({
          ...addr,
          fullAddress: [addr.unit, addr.street, addr.city || addr.cityName, addr.stateOrProvince, addr.postalCode]
            .filter((item: any) => String(item || '').trim() !== '')
            .join(', ')
        }));
      });

    this.provinceInput$.next('');
  }

  private fetchAddressResults(address: string): Observable<any[]> {
    if (!address) {
      return of([]);
    }

    const body = { Address: address };
    return this.http.post<any>('http://localhost:7002/api/AddressSearch/SearchAddress', body).pipe(
      map(res => {
        const content = res?.responseBody?.content || [];
        return content.filter((item: any) => item != null);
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
