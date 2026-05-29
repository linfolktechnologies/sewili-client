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
        { label: 'Full Time', value: 'full-time' },
        { label: 'Part Time', value: 'part-time' },
        { label: 'Contract', value: 'contract' },
        { label: 'Self Employed', value: 'self-employed' }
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
    fields: [
      { name: 'occupants', label: 'Number of Occupants', type: 'number', required: true, placeholder: 'How many people will live there?' },
      { name: 'dependants', label: 'Dependants', type: 'number', placeholder: 'Number of dependants' }
    ]
  },
  {
    key: 'pets',
    group: 'household',
    title: 'Pets',
    fields: [
      { name: 'hasPets', label: 'Do you have pets?', type: 'select', required: true, options: [
        { label: 'No', value: 'no' },
        { label: 'Yes', value: 'yes' }
      ] },
      { name: 'petDetails', label: 'Pet Details', type: 'textarea', placeholder: 'Type, breed, and count of pets.' }
    ]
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

export function getStoredRenterProfileData(): Record<string, Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(RENTER_PROFILE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function isSectionCompleted(section: RenterProfileSection, data: Record<string, unknown> | undefined): boolean {
  if (!data) {
    return false;
  }

  if (section.key === 'address-history') {
    const addressData = data as Record<string, unknown>;
    const addresses = Array.isArray(addressData['addresses'])
      ? (addressData['addresses'] as Record<string, unknown>[])
      : [];

    const requiredFields = section.fields
      .filter(field => field.required)
      .map(field => field.name);

    const allEntriesValid = addresses.length > 0 && addresses.every(address => {
      const hasRequiredFields = requiredFields.every(fieldName => {
        if (fieldName === 'address') {
          const addressValue = address['address'] ?? address['currentAddress'];
          return addressValue !== null && addressValue !== undefined && String(addressValue).trim() !== '';
        }

        if (fieldName === 'endDate' && address['isCurrentAddress'] === true) {
          return true;
        }

        const value = address[fieldName];
        return value !== null && value !== undefined && String(value).trim() !== '';
      });

      const proofType = String(address['proofType'] || '').trim();
      const proofFileName = String(address['addressProofFileName'] || '').trim();
      const proofFileData = String(address['addressProofFileDataUrl'] || '').trim();
      const allowedProofTypes = ['water-bill', 'electricity-bill', 'telecom-bill'];
      const addressType = Number(address['addressType']);
      const requiresAgentInfo = addressType === 1 || addressType === 3;

      const ifRentedFromPrivateOwner = address['ifRentedFromPrivateOwner'] === true;
      const realEstateAgentName = String(address['realEstateAgentName'] || '').trim();
      const realEstateAgentIdIfRented = Number(address['realEstateAgentIdIfRented']);
      const agentTitle = String(address['title'] || '').trim();
      const agentUrl = String(address['url'] || '').trim();

      const rentingValid = !requiresAgentInfo || (
        String(address['agentEmailIfRented'] || '').trim() !== ''
        && String(address['agentPhoneIfRented'] || '').trim() !== ''
        && (
          (ifRentedFromPrivateOwner && realEstateAgentName !== '')
          || (!ifRentedFromPrivateOwner && (
            Number.isFinite(realEstateAgentIdIfRented) && realEstateAgentIdIfRented > 0
            || (agentTitle !== '' && agentUrl !== '')
          ))
        )
      );

      return hasRequiredFields
        && allowedProofTypes.includes(proofType)
        && proofFileName !== ''
        && proofFileData !== ''
        && rentingValid;
    });

    if (!allEntriesValid) {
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
