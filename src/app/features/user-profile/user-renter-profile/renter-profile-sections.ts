import type {
  RenterProfileAddressSummaryDto,
  RenterProfileAttachmentSummaryDto,
  RenterProfilePeopleSummaryDto,
  RenterProfilePetSummaryDto,
  RenterProfileSummaryDto
} from '../../../shared/models/renter-profile.model';

export type RenterProfileFieldType = 'text' | 'textarea' | 'date' | 'number' | 'select' | 'tel' | 'email' | 'checkbox';

export interface RenterProfileFieldOption {
  label: string;
  value: string;
}

export interface RenterProfileField {
  name: string;
  label: string;
  type: RenterProfileFieldType;
  required?: boolean;
  placeholder?: string;
  options?: RenterProfileFieldOption[];
}

export interface RenterProfileSection {
  key: string;
  group: 'personal' | 'household';
  title: string;
  description?: string;
  fields: RenterProfileField[];
}

export const RENTER_PROFILE_STORAGE_KEY = 'renterProfileMiniForms';

export const RENTER_PROFILE_SECTIONS: RenterProfileSection[] = [
  {
    key: 'personal-details',
    group: 'personal',
    title: 'Personal details',
    fields: [
      { name: 'fullName', label: 'Full Name', type: 'text', required: true, placeholder: 'Your full name' },
      { name: 'dateOfBirth', label: 'Date of Birth', type: 'date', required: true },
      { name: 'phone', label: 'Phone Number', type: 'tel', required: true, placeholder: '07X XXX XXXX' },
      { name: 'email', label: 'Email Address', type: 'email', required: true, placeholder: 'you@example.com' },
      { name: 'bio', label: 'About You', type: 'textarea', required: true, placeholder: 'Write a short introduction for landlords and agents.' },
      { name: 'occupationSummary', label: 'Occupation Summary', type: 'text', required: true, placeholder: 'Eg. Senior Software Engineer' }
    ]
  },
  {
    key: 'address-history',
    group: 'personal',
    title: 'Address history',
    fields: [
      { name: 'address', label: 'Address', type: 'text', required: true, placeholder: 'Residential address' },
      { name: 'addressType', label: 'Address Type', type: 'select', required: true, options: [
        { label: 'None', value: '0' },
        { label: 'Renting', value: '1' },
        { label: 'Ownership', value: '2' },
        { label: 'Leased', value: '3' }
      ] },
      { name: 'yearsAtAddress', label: 'Years at Address', type: 'number', required: true, placeholder: 'Eg. 3' },
      { name: 'startDate', label: 'Start Date', type: 'date', required: true },
      { name: 'endDate', label: 'End Date', type: 'date', required: true },
      { name: 'isCurrentAddress', label: 'Is Current Address', type: 'checkbox' },
      { name: 'applicantName', label: 'Applicant Name', type: 'text', required: true, placeholder: 'Name on utility bill' }
    ]
  },
  {
    key: 'employment',
    group: 'personal',
    title: 'Employment',
    fields: [
      { name: 'employer', label: 'Employer', type: 'text', required: true, placeholder: 'Company or employer name' },
      { name: 'jobTitle', label: 'Job Title', type: 'text', required: true, placeholder: 'Your role' },
      { name: 'employmentType', label: 'Employment Type', type: 'select', required: true, options: [
        { label: 'Full Time', value: '1' },
        { label: 'Part Time', value: '2' },
        { label: 'Contract', value: '3' },
        { label: 'Casual', value: '4' }
      ] },
      { name: 'ProfessionalReferenceName', label: 'Professional Reference Name', type: 'text', placeholder: 'Reference full name' },
      { name: 'ProfessionalReferenceEmail', label: 'Professional Reference Email', type: 'email', placeholder: 'reference@example.com' },
      { name: 'ProfessionalReferencePhone', label: 'Professional Reference Phone', type: 'tel', placeholder: '07X XXX XXXX' }
    ]
  },
  {
    key: 'finances',
    group: 'personal',
    title: 'Finances',
    fields: [
      { name: 'monthlyIncome', label: 'Monthly Income', type: 'number', required: true, placeholder: 'Monthly income' },
      { name: 'savings', label: 'Savings', type: 'number', required: true, placeholder: 'Current savings' }
    ]
  },
  {
    key: 'identity-documents',
    group: 'personal',
    title: 'Identity documents',
    fields: [
      { name: 'documentType', label: 'Document Type', type: 'select', required: true, options: [
        { label: 'National ID', value: 'nic' },
        { label: 'Passport', value: 'passport' },
        { label: 'Driving License', value: 'license' }
      ] },
      { name: 'documentNumber', label: 'Document Number', type: 'text', required: true, placeholder: 'Enter document number' }
    ]
  },
  {
    key: 'emergency-contact',
    group: 'personal',
    title: 'Emergency contact',
    fields: [
      { name: 'contactName', label: 'Contact Name', type: 'text', required: true, placeholder: 'Emergency contact name' },
      { name: 'relationship', label: 'Relationship', type: 'text', required: true, placeholder: 'Eg. Brother' },
      { name: 'contactPhone', label: 'Contact Phone', type: 'tel', required: true, placeholder: '07X XXX XXXX' }
    ]
  },
  {
    key: 'tenant-check',
    group: 'personal',
    title: 'Tenant check (optional)',
    description: 'Verify your identity and get your own background report.',
    fields: [
      { name: 'consent', label: 'I consent to a tenant verification check', type: 'checkbox', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Optional details for your report request.' }
    ]
  },
  {
    key: 'people',
    group: 'household',
    title: 'People',
    description: 'Add each person individually. Adults are shown as verified and under-18 entries are marked in blue.',
    fields: []
  },
  {
    key: 'pets',
    group: 'household',
    title: 'Pets',
    description: 'Add each pet individually so your renter profile keeps a reusable pet roster.',
    fields: []
  },
  {
    key: 'utility-connection-service',
    group: 'household',
    title: 'Utility connection service',
    fields: [
      { name: 'needsHelp', label: 'Need help with utility connection?', type: 'select', required: true, options: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' }
      ] },
      { name: 'preferredUtilityDate', label: 'Preferred Start Date', type: 'date' }
    ]
  }
];

// ── DB-save progress tracking ──────────────────────────────────────────────
export const RENTER_PROFILE_CODE_KEY = 'renterProfileCode';
export const RENTER_PROFILE_ID_KEY = 'renterProfileId';
export const RENTER_PROFILE_PROGRESS_KEY = 'renterProfileProgress';
export const RENTER_PROFILE_COMPLETION_KEY = 'renterProfileCompletionPercent';

export function getStoredRenterProfileCode(): string | null {
  return localStorage.getItem(RENTER_PROFILE_CODE_KEY);
}

export function saveRenterProfileCode(code: string): void {
  localStorage.setItem(RENTER_PROFILE_CODE_KEY, code);
}

export function getStoredRenterProfileId(): number | null {
  const raw = localStorage.getItem(RENTER_PROFILE_ID_KEY);
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
}

export function saveRenterProfileId(id: number | null | undefined): void {
  const value = Number(id);
  if (!Number.isFinite(value) || value <= 0) {
    localStorage.removeItem(RENTER_PROFILE_ID_KEY);
    return;
  }

  localStorage.setItem(RENTER_PROFILE_ID_KEY, String(Math.trunc(value)));
}

export function getStoredRenterProfileCompletionPercent(): number {
  const raw = localStorage.getItem(RENTER_PROFILE_COMPLETION_KEY);
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.min(100, Math.max(0, Math.round(value))) : 0;
}

export function saveRenterProfileCompletionPercent(value: number): void {
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) {
    localStorage.removeItem(RENTER_PROFILE_COMPLETION_KEY);
    return;
  }

  localStorage.setItem(
    RENTER_PROFILE_COMPLETION_KEY,
    String(Math.min(100, Math.max(0, Math.round(normalized))))
  );
}

export interface RenterProfileProgressEntry {
  titleName: string;
  IsDbSaved: boolean;
}

export function getStoredProgress(): RenterProfileProgressEntry[] {
  try {
    const raw = localStorage.getItem(RENTER_PROFILE_PROGRESS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return Array.isArray(parsed.progress) ? parsed.progress : [];
  } catch {
    return [];
  }
}

export function saveProgress(entries: RenterProfileProgressEntry[]): void {
  localStorage.setItem(RENTER_PROFILE_PROGRESS_KEY, JSON.stringify({ progress: entries }));
}

export function markSectionDbSaved(titleName: string): void {
  const entries = getStoredProgress();
  const existing = entries.find(e => e.titleName === titleName);
  if (existing) {
    existing.IsDbSaved = true;
  } else {
    entries.push({ titleName, IsDbSaved: true });
  }
  saveProgress(entries);
}

export function getStoredRenterProfileData(): Record<string, Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(RENTER_PROFILE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveRenterProfileSectionData(
  sectionKey: string,
  data: Record<string, unknown>
): Record<string, Record<string, unknown>> {
  const stored = getStoredRenterProfileData();
  stored[sectionKey] = data;
  localStorage.setItem(RENTER_PROFILE_STORAGE_KEY, JSON.stringify(stored));
  saveRenterProfileCompletionPercent(calculateStoredRenterProfileCompletionPercent(stored));
  return stored;
}

export function syncRenterProfileSummaryToStorage(
  dto: RenterProfileSummaryDto,
  options: { overwriteAddressesWhenEmpty?: boolean } = {}
): Record<string, Record<string, unknown>> {
  const stored = getStoredRenterProfileData();

  saveRenterProfileId(dto.id);

  if (dto.renterProfileCode) {
    saveRenterProfileCode(dto.renterProfileCode);
  }

  const personalDetails = mapRenterProfilePersonalDetails(dto);
  if (Object.values(personalDetails).some(value => String(value).trim() !== '')) {
    stored['personal-details'] = personalDetails;
  }

  if (dto.addresses.length > 0 || options.overwriteAddressesWhenEmpty) {
    const addressProofAttachment = findAttachmentByDescription(dto.attachments, ['addressproofdocument', 'addressproof']);
    stored['address-history'] = {
      __isDbSaved: dto.isAddressHistoryAdded,
      addresses: dto.addresses.map((address, index) =>
        mapRenterProfileAddress(address, index, addressProofAttachment)
      )
    };
  }

  const employment = mapRenterProfileEmployment(dto);
  if (hasMeaningfulEmploymentData(employment)) {
    stored['employment'] = employment;
  }

  const finances = mapRenterProfileFinances(dto);
  if (hasMeaningfulFinancesData(finances)) {
    stored['finances'] = finances;
  }

  const identityDocuments = mapRenterProfileIdentityDocuments(dto);
  if (hasMeaningfulIdentityDocumentsData(identityDocuments)) {
    stored['identity-documents'] = identityDocuments;
  }

  stored['personal-details'] = {
    ...(stored['personal-details'] || {}),
    __isDbSaved: dto.isBasicInforAdded
  };

  if (stored['employment']) {
    stored['employment'] = {
      ...stored['employment'],
      __isDbSaved: dto.isEmploymentAdded
    };
  }

  if (stored['finances']) {
    stored['finances'] = {
      ...stored['finances'],
      __isDbSaved: dto.isFinancesAdded
    };
  }

  if (stored['identity-documents']) {
    stored['identity-documents'] = {
      ...stored['identity-documents'],
      __isDbSaved: dto.isIdentityDocsAdded
    };
  }

  stored['emergency-contact'] = {
    ...(stored['emergency-contact'] || {}),
    __isDbSaved: dto.isEmergencyContactAdded
  };

  stored['people'] = {
    ...(stored['people'] || {}),
    __isDbSaved: dto.isPeopleAdded,
    isPeopleAdded: dto.isPeopleAdded,
    people: mapRenterProfilePeopleList(dto.people)
  };

  stored['pets'] = {
    ...(stored['pets'] || {}),
    __isDbSaved: dto.isPetsAdded,
    hasNoPets: dto.isPetsAdded && dto.pets.length === 0,
    hasPets: dto.pets.length > 0,
    pets: mapRenterProfilePetsList(dto.pets)
  };

  localStorage.setItem(RENTER_PROFILE_STORAGE_KEY, JSON.stringify(stored));
  saveRenterProfileCompletionPercent(calculateStoredRenterProfileCompletionPercent(stored));
  return stored;
}

function calculateStoredRenterProfileCompletionPercent(
  stored: Record<string, Record<string, unknown>>
): number {
  const completedCount = RENTER_PROFILE_SECTIONS
    .filter((section) => isSectionCompleted(section, stored[section.key]))
    .length;

  return Math.round((completedCount / RENTER_PROFILE_SECTIONS.length) * 100);
}

function mapRenterProfilePersonalDetails(dto: RenterProfileSummaryDto): Record<string, unknown> {
  return {
    fullName: dto.fullName ?? '',
    dateOfBirth: dto.dateOfBirth ?? '',
    phone: dto.phoneNumber ?? '',
    email: dto.emailAddress ?? '',
    bio: dto.aboutMe ?? '',
    occupationSummary: dto.occupation ?? ''
  };
}

function mapRenterProfileAddress(
  address: RenterProfileAddressSummaryDto,
  index: number,
  addressProofAttachment: RenterProfileAttachmentSummaryDto | null
): Record<string, unknown> {
  const proofFileName = deriveAttachmentFileName(addressProofAttachment);
  const proofFileData = addressProofAttachment?.absolutePath ?? '';

  return {
    id: `addr_api_${address.id}_${index}`,
    address: [address.unit, address.street, address.cityName].filter(Boolean).join(', '),
    unit: address.unit ?? '',
    street: address.street ?? '',
    cityName: address.cityName ?? '',
    stateOrProvince: address.stateOrProvince ?? '',
    country: address.country ?? '',
    postalCode: address.postalCode ?? '',
    lat: address.lat ?? '',
    long: address.long ?? '',
    addressType: address.livingArrangement ?? 0,
    yearsAtAddress: String(address.yearsAtAddress ?? ''),
    startDate: address.startDate ?? '',
    endDate: address.endDate ?? '',
    isCurrentAddress: address.isCurrentAddress ?? false,
    applicantName: '',
    proofType: '',
    realEstateAgentIdIfRented: null,
    agentEmailIfRented: address.agentEmailIfRented ?? '',
    agentPhoneIfRented: address.agentPhoneIfRented ?? '',
    ifRentedFromPrivateOwner: address.ifRentedFromPrivateOwner,
    realEstateAgentName: address.realEstateAgentName ?? '',
    title: '',
    url: '',
    addressProofFileName: proofFileName,
    addressProofFileDataUrl: proofFileData
  };
}

function mapRenterProfileEmployment(dto: RenterProfileSummaryDto): Record<string, unknown> {
  return {
    employer: dto.employerName ?? '',
    jobTitle: dto.jobTitle ?? '',
    employmentType: String(dto.employmentType ?? ''),
    ProfessionalReferenceName: dto.professionalReferenceName ?? '',
    ProfessionalReferenceEmail: dto.professionalReferenceEmail ?? '',
    ProfessionalReferencePhone: dto.professionalReferencePhone ?? ''
  };
}

function mapRenterProfileFinances(dto: RenterProfileSummaryDto): Record<string, unknown> {
  const paySlipAttachments = dto.attachments
    .filter(item => normalizeAttachmentDescription(item.description) === 'payslip')
    .map(item => ({
      fileName: deriveAttachmentFileName(item),
      fileDataUrl: item.absolutePath ?? ''
    }))
    .filter(item => item.fileName !== '' && item.fileDataUrl !== '');

  return {
    monthlyIncome: dto.monthlyIncome != null ? String(dto.monthlyIncome) : '',
    savings: dto.savings != null ? String(dto.savings) : '',
    salarySlips: paySlipAttachments
  };
}

function mapRenterProfileIdentityDocuments(dto: RenterProfileSummaryDto): Record<string, unknown> {
  const attachment = findAttachmentByDescription(dto.attachments, ['identitydocument']);
  const documentType = mapIdentityDocumentTypeToFormValue(attachment?.identityDocumentType ?? null);

  return {
    documentType,
    documentNumber: attachment?.publicId ?? '',
    identityDocumentFileName: deriveAttachmentFileName(attachment),
    identityDocumentFileDataUrl: attachment?.absolutePath ?? '',
    identityDocumentFileType: documentType
  };
}

function mapRenterProfilePeopleList(people: RenterProfilePeopleSummaryDto[]): Record<string, unknown>[] {
  return people.map((person, index) => ({
    id: `person_api_${person.id}_${index}`,
    fullName: person.fullName ?? '',
    relationshipType: 0,
    isOver18: Boolean(person.isOver18),
    isRetired: person.isRetired,
    isDependant: Boolean(person.isDependant),
    income: person.income,
    emailAddress: '',
    mobilePhone: '',
    isTenant: false,
    isVerified: Boolean(person.isOver18)
  }));
}

function mapRenterProfilePetsList(pets: RenterProfilePetSummaryDto[]): Record<string, unknown>[] {
  return pets.map((pet, index) => ({
    id: `pet_api_${pet.id}_${index}`,
    dogName: pet.dogName ?? '',
    dogBreed: Number(pet.dogBreed) || 0,
    microChipNumber: pet.microChipNumber ?? '',
    dateOfBirth: pet.dateOfBirth ?? '',
    identificationNumber: pet.identificationNumber ?? ''
  }));
}

function hasMeaningfulFinancesData(data: Record<string, unknown>): boolean {
  const monthlyIncome = String(data['monthlyIncome'] || '').trim();
  const savings = String(data['savings'] || '').trim();
  const salarySlips = Array.isArray(data['salarySlips']) ? data['salarySlips'] : [];

  return monthlyIncome !== '' || savings !== '' || salarySlips.length > 0;
}

function hasMeaningfulIdentityDocumentsData(data: Record<string, unknown>): boolean {
  const documentType = String(data['documentType'] || '').trim();
  const fileName = String(data['identityDocumentFileName'] || '').trim();
  const fileDataUrl = String(data['identityDocumentFileDataUrl'] || '').trim();

  return documentType !== '' || fileName !== '' || fileDataUrl !== '';
}

function normalizeAttachmentDescription(description: string | null): string {
  return String(description || '').trim().toLowerCase();
}

function findAttachmentByDescription(
  attachments: RenterProfileAttachmentSummaryDto[],
  descriptions: string[]
): RenterProfileAttachmentSummaryDto | null {
  const keys = descriptions.map(item => item.toLowerCase());
  return attachments.find(item => keys.includes(normalizeAttachmentDescription(item.description))) || null;
}

function deriveAttachmentFileName(attachment: RenterProfileAttachmentSummaryDto | null): string {
  const relativePath = String(attachment?.relativePath || '').trim();
  if (relativePath !== '') {
    const parts = relativePath.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }

  const absolutePath = String(attachment?.absolutePath || '').trim();
  if (absolutePath !== '') {
    const sanitized = absolutePath.split('?')[0];
    const parts = sanitized.split('/').filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || '');
  }

  return '';
}

function mapIdentityDocumentTypeToFormValue(value: number | null): string {
  if (value === 1) return 'nic';
  if (value === 2) return 'passport';
  if (value === 3) return 'license';
  return '';
}

function hasMeaningfulEmploymentData(data: Record<string, unknown>): boolean {
  const employer = String(data['employer'] || '').trim();
  const jobTitle = String(data['jobTitle'] || '').trim();
  const employmentType = Number(data['employmentType']);
  const referenceName = String(data['ProfessionalReferenceName'] || '').trim();
  const referenceEmail = String(data['ProfessionalReferenceEmail'] || '').trim();
  const referencePhone = String(data['ProfessionalReferencePhone'] || '').trim();

  return employer !== ''
    || jobTitle !== ''
    || (Number.isFinite(employmentType) && employmentType > 0)
    || referenceName !== ''
    || referenceEmail !== ''
    || referencePhone !== '';
}

export function isSectionCompleted(section: RenterProfileSection, data: Record<string, unknown> | undefined): boolean {
  if (!data) {
    return false;
  }

  // Trust positive DB-completion flags, but allow rich section data to still mark
  // completion when backend flags are false/outdated.
  if (data['__isDbSaved'] === true) {
    return true;
  }

  if (section.key === 'address-history') {
    const addressData = data as Record<string, unknown>;
    const addresses = Array.isArray(addressData['addresses'])
      ? (addressData['addresses'] as Record<string, unknown>[])
      : [];

    const hasValidAddressEntries = addresses.length > 0 && addresses.every(address => {
      const addressValue = address['address'] ?? address['currentAddress'];
      if (addressValue === null || addressValue === undefined || String(addressValue).trim() === '') {
        return false;
      }

      const startDate = String(address['startDate'] ?? '').trim();
      if (startDate === '') {
        return false;
      }

      if (address['isCurrentAddress'] !== true) {
        const endDate = String(address['endDate'] ?? '').trim();
        if (endDate === '') {
          return false;
        }
      }

      const years = Number(address['yearsAtAddress']);
      return Number.isFinite(years) && years > 0;
    });

    if (!hasValidAddressEntries) {
      return false;
    }

    const totalProvedYears = addresses.reduce((sum, address) => {
      const years = Number(address['yearsAtAddress']);
      return Number.isFinite(years) ? sum + years : sum;
    }, 0);

    return totalProvedYears >= 5;
  }

  if (section.key === 'identity-documents') {
    const documentType = String(data['documentType'] || '').trim();
    const documentNumber = String(data['documentNumber'] || '').trim();
    const fileName = String(data['identityDocumentFileName'] || '').trim();
    const fileDataUrl = String(data['identityDocumentFileDataUrl'] || '').trim();
    const uploadedType = String(data['identityDocumentFileType'] || '').trim();

    return documentType !== ''
      && documentNumber !== ''
      && fileName !== ''
      && fileDataUrl !== ''
      && uploadedType === documentType;
  }

  if (section.key === 'employment') {
    const employer = String(data['employer'] || '').trim();
    const jobTitle = String(data['jobTitle'] || '').trim();
    const employmentType = Number(data['employmentType']);

    return employer !== ''
      && jobTitle !== ''
      && Number.isFinite(employmentType)
      && employmentType > 0;
  }

  if (section.key === 'people') {
    if (data['isPeopleAdded'] === true || data['isLivingAlone'] === true) {
      return true;
    }

    const people = Array.isArray(data['people']) ? (data['people'] as Record<string, unknown>[]) : [];
    const isCompletePerson = (person: Record<string, unknown>): boolean => {
      const fullName = String(person['fullName'] || '').trim();
      const relationshipType = Number(person['relationshipType'] || 0);
      const hasOver18 = typeof person['isOver18'] === 'boolean';

      return fullName !== '' && relationshipType > 0 && hasOver18;
    };

    if (people.length > 0) {
      return people.every(isCompletePerson);
    }

    const occupants = Number(data['occupants']);
    return Number.isFinite(occupants) && occupants > 0;
  }

  if (section.key === 'pets') {
    if (data['hasNoPets'] === true || data['hasPets'] === false || String(data['hasPets'] || '').trim().toLowerCase() === 'no') {
      return true;
    }

    const pets = Array.isArray(data['pets']) ? (data['pets'] as Record<string, unknown>[]) : [];
    if (pets.length === 0) {
      return false;
    }

    return pets.every(pet => {
      const dogName = String(pet['dogName'] ?? pet['DogName'] ?? '').trim();
      const dogBreed = Number(pet['dogBreed'] ?? pet['DogBreed'] ?? 0);
      const dateOfBirth = String(pet['dateOfBirth'] ?? pet['DateOfBirth'] ?? '').trim();

      return dogName !== '' && Number.isFinite(dogBreed) && dogBreed > 0 && dateOfBirth !== '';
    });
  }

  return section.fields
    .filter(field => field.required)
    .every(field => {
      const value = data[field.name];
      if (field.type === 'checkbox') {
        return value === true;
      }
      return value !== null && value !== undefined && String(value).trim() !== '';
    });
}
