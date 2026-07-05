export interface RenterProfileAddressSummaryDto {
  id: number;
  unit: string | null;
  street: string | null;
  cityName: string | null;
  stateOrProvince: string | null;
  country: string | null;
  postalCode: string | null;
  lat: string | null;
  long: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrentAddress: boolean | null;
  yearsAtAddress: number;
  livingArrangement: number | null;
  ifRentedFromPrivateOwner: boolean;
  realEstateAgentName: string | null;
  agentEmailIfRented: string | null;
  agentPhoneIfRented: string | null;
  phone: string | null;
}

export interface RenterProfilePeopleSummaryDto {
  id: number;
  fullName: string | null;
  isOver18: boolean;
  isRetired: boolean | null;
  isDependant: boolean;
  income: number | null;
  salarySlipAbsolutePath: string | null;
  salarySlipRelativePath: string | null;
}

export interface RenterProfilePetSummaryDto {
  id: number;
  dogName: string | null;
  dogBreed: number;
  microChipNumber: string | null;
  dateOfBirth: string | null;
  identificationNumber: string | null;
}

export interface RenterProfileSummaryDto {
  id: number;
  renterProfileCode: string | null;
  fullName: string | null;
  dateOfBirth: string;
  phoneNumber: string | null;
  emailAddress: string | null;
  aboutMe: string | null;
  occupation: string | null;
  employerName: string | null;
  jobTitle: string | null;
  employmentType: number | null;
  professionalReferenceName: string | null;
  professionalReferenceEmail: string | null;
  professionalReferencePhone: string | null;
  monthlyIncome: number | null;
  savings: number | null;
  addresses: RenterProfileAddressSummaryDto[];
  people: RenterProfilePeopleSummaryDto[];
  pets: RenterProfilePetSummaryDto[];
  attachments: RenterProfileAttachmentSummaryDto[];
  isBasicInforAdded: boolean;
  isAddressHistoryAdded: boolean;
  isEmploymentAdded: boolean;
  isFinancesAdded: boolean;
  isIdentityDocsAdded: boolean;
  isEmergencyContactAdded: boolean;
  isPeopleAdded: boolean;
  isPetsAdded: boolean;
}

export interface RenterProfileAttachmentSummaryDto {
  id: number;
  description: string | null;
  identityDocumentType: number | null;
  fileStoreId: number | null;
  absolutePath: string | null;
  relativePath: string | null;
  publicId: string | null;
}

export interface SaveRenterProfileAddressInput {
  unit: string;
  street: string;
  cityName: string;
  stateOrProvince: string;
  country: string;
  postalCode: string;
  lat: string;
  long: string;
  addressType: number;
  yearsAtAddress: string | number;
  startDate: string;
  endDate: string;
  isCurrentAddress: boolean;
  ifRentedFromPrivateOwner: boolean;
  realEstateAgentName: string;
  agentEmailIfRented: string;
  agentPhoneIfRented: string;
}

export interface DocumentFileItemInput {
  file: string;
  fileName: string;
}

export interface DocumentFileItemRequest {
  File: string;
  FileName: string;
}

export interface SaveRenterProfileAddressesInput {
  renterProfileCode: string | null;
  addresses: SaveRenterProfileAddressInput[];
  addressProofDocument?: DocumentFileItemInput | null;
}

export interface SaveRenterProfileAddressRequest {
  unit: string | null;
  street: string | null;
  cityName: string | null;
  stateOrProvince: string | null;
  country: string | null;
  postalCode: string | null;
  lat: string | null;
  long: string | null;
  isCurrentAddress: boolean;
  yearsAtAddress: number;
  startDate: string;
  endDate: string | null;
  livingArrangement: number;
  ifRentedFromPrivateOwner: boolean;
  realEstateAgentName: string | null;
  agentEmailIfRented: string | null;
  agentPhoneIfRented: string | null;
}

export interface SaveRenterProfileAddressesRequest {
  renterProfileCode: string | null;
  addresses: SaveRenterProfileAddressRequest[];
  AddressProofDocument?: DocumentFileItemRequest | null;
}

export interface SaveRenterProfilePersonalDetailsInput {
  renterProfileCode: string | null;
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  bio: string;
  occupationSummary: string;
}

export interface SaveRenterProfilePersonalDetailsRequest {
  RenterProfileCode: string | null;
  FullName: string;
  DateOfBirth: string;
  PhoneNumber: string;
  Email: string;
  AboutMe: string;
  Occupation: string;
}

export interface SaveRenterProfileEmploymentInput {
  renterProfileCode: string | null;
  employerName: string;
  jobTitle: string;
  employmentType: number;
  professionalReferenceName: string;
  professionalReferenceEmail: string;
  professionalReferencePhone: string;
}

export interface SaveRenterProfileEmploymentRequest {
  RenterProfileCode: string;
  EmployerName: string;
  JobTitle: string;
  EmploymentType: number;
  ProfessionalReferenceName: string | null;
  ProfessionalReferenceEmail: string | null;
  ProfessionalReferencePhone: string | null;
}

export interface SaveRenterProfileFinancesInput {
  renterProfileCode: string | null;
  monthlyIncome: string | number;
  savings: string | number;
  paySlips: DocumentFileItemInput[];
}

export interface SaveRenterProfileFinancesRequest {
  RenterProfileCode: string;
  MonthlyIncome: number;
  Savings: number;
  PaySlips: DocumentFileItemRequest[];
}

export interface SaveRenterProfileIdentityInput {
  renterProfileCode: string | null;
  identityDocumentType: number;
  identityDocument: DocumentFileItemInput;
}

export interface SaveRenterProfileIdentityRequest {
  RenterProfileCode: string;
  IdentityDocumentType: number;
  IdentityDocument: DocumentFileItemRequest;
}

export interface SaveRenterProfilePeopleItemInput {
  fullName: string;
  isOver18: boolean;
  isRetired: boolean | null;
  isDependant: boolean;
  income: number | null;
  emailAddress: string | null;
  mobilePhone: string | null;
  relationshipType: number;
  isTenant: boolean;
}

export interface SaveRenterProfilePeopleInput {
  renterProfileCode: string | null;
  people: SaveRenterProfilePeopleItemInput[];
}

export interface SaveRenterProfilePeopleItemRequest {
  FullName: string;
  IsOver18: boolean;
  IsRetired: boolean | null;
  IsDependant: boolean;
  Income: number | null;
  EmailAddress: string | null;
  MobilePhone: string | null;
  RelationshipType: number;
  IsTenant: boolean;
}

export interface SaveRenterProfilePeopleRequest {
  RenterProfileCode: string;
  People: SaveRenterProfilePeopleItemRequest[];
}

export interface SaveRenterProfilePeopleFlagInput {
  renterProfileCode: string | null;
  isPeopleAdded: boolean;
}

export interface SaveRenterProfilePeopleFlagRequest {
  RenterProfileCode: string;
  IsPeopleAdded: boolean;
}

export interface SaveRenterProfilePetItemInput {
  dogName: string | null;
  dogBreed: number;
  microChipNumber: string | null;
  dateOfBirth: string;
  identificationNumber: string | null;
}

export interface SaveRenterProfilePetsInput {
  renterProfileCode: string | null;
  hasNoPets: boolean;
  pets: SaveRenterProfilePetItemInput[];
}

export interface SaveRenterProfilePetItemRequest {
  DogName: string | null;
  DogBreed: number;
  MicroChipNumber: string | null;
  DateOfBirth: string;
  IdentificationNumber: string | null;
}

export interface SaveRenterProfilePetsRequest {
  RenterProfileCode: string;
  HasNoPets: boolean;
  Pets: SaveRenterProfilePetItemRequest[];
}

export interface RemoveRenterProfilePeopleInput {
  renterProfileId: number;
  fullName: string;
  relationshipType: number;
}

export interface RemoveRenterProfilePeopleRequest {
  RenterProfileId: number;
  FullName: string;
  RelationshipType: number;
}