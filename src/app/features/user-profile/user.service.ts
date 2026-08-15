import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { catchError, map, Observable } from 'rxjs';
import { ResponseModel } from '../../shared/models/response.mode';
import {
  DocumentFileItemInput,
  DocumentFileItemRequest,
  RenterProfilePeopleSummaryDto,
  RenterProfilePetSummaryDto,
  RenterProfileSummaryDto,
  SaveRenterProfileAddressesInput,
  SaveRenterProfileAddressesRequest,
  SaveRenterProfileEmploymentInput,
  SaveRenterProfileEmploymentRequest,
  SaveRenterProfileFinancesInput,
  SaveRenterProfileFinancesRequest,
  SaveRenterProfileIdentityInput,
  SaveRenterProfileIdentityRequest,
  RemoveRenterProfilePeopleInput,
  RemoveRenterProfilePeopleRequest,
  SaveRenterProfilePeopleInput,
  SaveRenterProfilePeopleFlagInput,
  SaveRenterProfilePeopleFlagRequest,
  SaveRenterProfilePeopleRequest,
  SaveRenterProfilePetsInput,
  SaveRenterProfilePetsRequest,
  SaveRenterProfilePersonalDetailsInput,
  SaveRenterProfilePersonalDetailsRequest
} from '../../shared/models/renter-profile.model';
import { RequestModel } from '../../shared/models/request.model';
import { User } from '../../shared/models/user.model';

export interface UserScheduledInspectionDto {
  advertId: number;
  advertTitle: string;
  coverImage: string;
  propertyLocation: string;
  inspectionId: number;
  scheduledStartTime: string;
  scheduledEndTime: string;
  isInspectionAttended: boolean;
  isHost?: boolean;
  isActive: boolean;
  isDeleted: boolean;
}

export interface OwnInspectionDto {
  userInspectionId: number;
  inspectionId: number;
  advertId: number;
  advertTitle: string;
  coverImage: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isDeleted: boolean;
}

export interface AddUserSavedSearchDto {
  Name: string;
  Email: string;
  SavedSearch: string;
}

export interface UserSavedSearchDto {
  id: number;
  name: string;
  email: string;
  userId: number;
  savedSearch: string;
  createdOn: string;
  createdBy: number;
}

@Injectable({
  providedIn: 'root',
})
export class UserService {
  baseUrl = environment.baseUrl;
  //jwtHelperService = new JwtHelperService();
  decodedToken: any;

  constructor(private http: HttpClient) {}

  getuserRoles(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'user/GetUserRoles');
  }
  getUsers(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'user');
  }

  // getFollowers(): Observable<ResponseModel> {
  //   return this.http.get<ResponseModel>(this.baseUrl + 'user');
  // }
  getFollowings(requestForm: RequestModel): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/searchFollowings',
      requestForm
    );
  }

  getUser(id: any): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl + 'user/GetUserById?id=' + id
    );
  }

  getUserByEmail(email: string): Observable<User> {
    return this.http.get<User>(
      this.baseUrl + 'users/GetUserByEmail?email=' + email
    );
  }

  getUserByName(name: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl + 'user/GetUserByName?name=' + name
    );
  }

  addFollower(follower: any) {
    return this.http.post(this.baseUrl + 'user/addFollower', follower);
  }

  removeFollower(follower: any) {
    return this.http.post(this.baseUrl + 'user/removeFollower', follower);
  }

  sendResetEmail(email: any) {
    return this.http.get(
      this.baseUrl + 'auth/PasswordResetSendCode?email=' + email
    );
  }

  getRecoveryRight(requestForm: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'auth/RecieveCode',
      requestForm
    );
  }

  recoverPassword(requestForm: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'auth/RecoverPassword',
      requestForm
    );
  }

  uploadProfileImage(requestForm: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/UploadProfileImage',
      requestForm
    );
  }

  uploadCoverImage(requestForm: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/UploadCoverImage',
      requestForm
    );
  }

  editUser(requestForm: any, userId: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/edit?userId=' + userId,
      requestForm
    );
  }

  checkUserInfo(userInfo: string) {
    return this.http.get(
      this.baseUrl + 'user/CheckUserInfo?userInfo=' + userInfo
    );
  }

  getReadHistory(articleType: string | number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl + 'article/GetReadingHistory?articleType=' + articleType
    );
  }

  addSubCategories(requestForm: any): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/MapToSubCategories',
      requestForm
    );
  }

  updateFirstTimeLogin(): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.baseUrl + 'user/UpdateFirstTimeLogin',
      null
    );
  }

  getUserScheduledInspections(userCode: string): Observable<UserScheduledInspectionDto[]> {
    const normalizedUserCode = encodeURIComponent(String(userCode || '').trim());
    const schedulingApiUrl = environment.schedulingUrl + 'scheduling/';
    const options = {
      params: { userCode: normalizedUserCode },
      headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
    };

    return this.http.get<any>(
      schedulingApiUrl + 'getUserScheduledInspections',
      options
    )
      .pipe(
        map((response: any) => {
          const content = response?.responseBody?.content
            ?? response?.ResponseBody?.Content
            ?? response?.content
            ?? response?.Content
            ?? response;
          const entities = Array.isArray(content)
            ? content
            : Array.isArray(content?.entities)
              ? content.entities
              : Array.isArray(content?.Entities)
                ? content.Entities
                : [];

          return entities.map((item: any) => ({
            advertId: Number(item?.advertId ?? item?.AdvertId ?? 0),
            advertTitle: String(item?.advertTitle ?? item?.AdvertTitle ?? '').trim(),
            coverImage: String(item?.coverImage ?? item?.CoverImage ?? '').trim(),
            propertyLocation: String(item?.propertyLocation ?? item?.PropertyLocation ?? '').trim(),
            inspectionId: Number(item?.inspectionId ?? item?.InspectionId ?? 0),
            scheduledStartTime: String(item?.scheduledStartTime ?? item?.ScheduledStartTime ?? '').trim(),
            scheduledEndTime: String(item?.scheduledEndTime ?? item?.ScheduledEndTime ?? '').trim(),
            isInspectionAttended: this.toBoolean(item?.isInspectionAttended ?? item?.IsInspectionAttended, false),
            isHost: this.toBoolean(item?.isHost ?? item?.IsHost ?? item?.isCreator ?? item?.isCreatorOfSchedule, false),
            isActive: this.toBoolean(item?.isActive ?? item?.IsActive, true),
            isDeleted: this.toBoolean(item?.isDeleted ?? item?.IsDeleted, false),
          })) as UserScheduledInspectionDto[];
        })
      );
  }

  getOwnInspections(): Observable<OwnInspectionDto[]> {
    const schedulingApiUrl = environment.schedulingUrl + 'scheduling/';
    const url = schedulingApiUrl + 'getOwnInspections';
    const options = { headers: new HttpHeaders({ 'x-skip-404-redirect': '1' }) };

    return this.http.get<any>(url, options).pipe(
      map((response: any) => {
        const content = response?.responseBody?.content
          ?? response?.ResponseBody?.Content
          ?? response?.content
          ?? response;
        const raw: any[] = Array.isArray(content) ? content : [];
        return raw.map((item: any): OwnInspectionDto => ({
          userInspectionId: Number(item?.userInspectionId ?? item?.UserInspectionId ?? 0),
          inspectionId: Number(item?.inspectionId ?? item?.InspectionId ?? 0),
          advertId: Number(item?.advertId ?? item?.AdvertId ?? 0),
          advertTitle: String(item?.advertTitle ?? item?.AdvertTitle ?? '').trim(),
          coverImage: String(item?.coverImage ?? item?.CoverImage ?? '').trim(),
          startDate: String(item?.startDate ?? item?.StartDate ?? '').trim(),
          endDate: String(item?.endDate ?? item?.EndDate ?? '').trim(),
          isActive: this.toBoolean(item?.isActive ?? item?.IsActive, true),
          isDeleted: this.toBoolean(item?.isDeleted ?? item?.IsDeleted, false),
        }));
      })
    );
  }

  private toBoolean(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return fallback;
  }

  getRenterProfile(): Observable<RenterProfileSummaryDto> {
    return this.http
      .get<any>(environment.userUrl + 'renterProfile/getRenterProfile')
      .pipe(map(response => this.mapRenterProfileSummaryResponse(response)));
  }

  saveAddresses(input: SaveRenterProfileAddressesInput): Observable<any> {
    return this.http.post<any>(
      environment.userUrl + 'renterProfile/addAddresses',
      this.mapSaveAddressesRequest(input)
    );
  }

  savePersonalDetails(input: SaveRenterProfilePersonalDetailsInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addPersonalDetails',
      this.mapSavePersonalDetailsRequest(input)
    );
  }

  saveEmployment(input: SaveRenterProfileEmploymentInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addEmployment',
      this.mapSaveEmploymentRequest(input)
    );
  }

  saveFinances(input: SaveRenterProfileFinancesInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addFinances',
      this.mapSaveFinancesRequest(input)
    );
  }

  saveIdentityDocuments(input: SaveRenterProfileIdentityInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addIdentityDocuments',
      this.mapSaveIdentityRequest(input)
    );
  }

  savePeople(input: SaveRenterProfilePeopleInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addPeople',
      this.mapSavePeopleRequest(input)
    );
  }

  savePeopleAddedFlag(input: SaveRenterProfilePeopleFlagInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/save',
      this.mapSavePeopleAddedFlagRequest(input)
    );
  }

  verifyRenterProfilePeople(token: string): Observable<any> {
    const userUrl = environment.userUrl;
    const normalizedToken = encodeURIComponent(String(token || '').trim());
    return this.http.get<any>(
      userUrl + 'renterProfile/verifyRenterProfilePeople/' + normalizedToken
    );
  }

  removePeople(input: RemoveRenterProfilePeopleInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/removePeople',
      this.mapRemovePeopleRequest(input)
    );
  }

  savePets(input: SaveRenterProfilePetsInput): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addPets',
      this.mapSavePetsRequest(input)
    );
  }

  addUserSavedSearch(input: AddUserSavedSearchDto): Observable<any> {
    const userUrl = environment.userUrl;
    return this.http.post<any>(
      userUrl + 'renterProfile/addUserSavedSearch',
      {
        Name: String(input?.Name || '').trim(),
        Email: String(input?.Email || '').trim(),
        SavedSearch: String(input?.SavedSearch || '').trim()
      }
    );
  }

  getUserSavedSearches(): Observable<UserSavedSearchDto[]> {
    const userUrl = environment.userUrl;
    return this.http.get<any>(userUrl + 'renterProfile/getUserSavedSearches').pipe(
      map((response: any) => {
        const content = response?.responseBody?.content
          ?? response?.ResponseBody?.Content
          ?? response?.content
          ?? response?.Content
          ?? response;

        const entities = Array.isArray(content)
          ? content
          : Array.isArray(content?.entities)
            ? content.entities
            : Array.isArray(content?.Entities)
              ? content.Entities
              : [];

        return entities.map((item: any): UserSavedSearchDto => ({
          id: Number(item?.id ?? item?.Id ?? 0),
          name: String(item?.name ?? item?.Name ?? '').trim(),
          email: String(item?.email ?? item?.Email ?? '').trim(),
          userId: Number(item?.userId ?? item?.UserId ?? 0),
          savedSearch: String(item?.savedSearch ?? item?.SavedSearch ?? '').trim(),
          createdOn: String(item?.createdOn ?? item?.CreatedOn ?? '').trim(),
          createdBy: Number(item?.createdBy ?? item?.CreatedBy ?? 0)
        }));
      })
    );
  }

  deleteUserSavedSearch(savedSearchId: number): Observable<any> {
    const userUrl = environment.userUrl;
    const normalizedId = Number(savedSearchId) || 0;
    return this.http.delete<any>(
      userUrl + 'renterProfile/deleteUserSavedSearch/' + normalizedId
    );
  }

  private mapSaveAddressesRequest(
    input: SaveRenterProfileAddressesInput
  ): SaveRenterProfileAddressesRequest {
    return {
      renterProfileCode: input.renterProfileCode,
      addresses: input.addresses.map(address => ({
        unit: this.toNullableString(address.unit),
        street: this.toNullableString(address.street),
        cityName: this.toNullableString(address.cityName),
        stateOrProvince: this.toNullableString(address.stateOrProvince),
        country: this.toNullableString(address.country),
        postalCode: this.toNullableString(address.postalCode),
        lat: this.toNullableString(address.lat),
        long: this.toNullableString(address.long),
        isCurrentAddress: address.isCurrentAddress,
        yearsAtAddress: Number(address.yearsAtAddress) || 0,
        startDate: address.startDate,
        endDate: address.isCurrentAddress ? null : this.toNullableString(address.endDate),
        livingArrangement: Number(address.addressType),
        ifRentedFromPrivateOwner: address.ifRentedFromPrivateOwner,
        realEstateAgentName: this.toNullableString(address.realEstateAgentName),
        agentEmailIfRented: this.toNullableString(address.agentEmailIfRented),
        agentPhoneIfRented: this.toNullableString(address.agentPhoneIfRented)
      })),
      AddressProofDocument: input.addressProofDocument
        ? this.mapDocumentFileItem(input.addressProofDocument)
        : null
    };
  }

  private mapSavePersonalDetailsRequest(
    input: SaveRenterProfilePersonalDetailsInput
  ): SaveRenterProfilePersonalDetailsRequest {
    return {
      RenterProfileCode: input.renterProfileCode,
      FullName: input.fullName,
      DateOfBirth: input.dateOfBirth,
      PhoneNumber: input.phone,
      Email: input.email,
      AboutMe: input.bio,
      Occupation: input.occupationSummary
    };
  }

  private mapSaveEmploymentRequest(
    input: SaveRenterProfileEmploymentInput
  ): SaveRenterProfileEmploymentRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      EmployerName: String(input.employerName || '').trim(),
      JobTitle: String(input.jobTitle || '').trim(),
      EmploymentType: Number(input.employmentType) || 0,
      ProfessionalReferenceName: this.toNullableString(input.professionalReferenceName),
      ProfessionalReferenceEmail: this.toNullableString(input.professionalReferenceEmail),
      ProfessionalReferencePhone: this.toNullableString(input.professionalReferencePhone)
    };
  }

  private mapSaveFinancesRequest(
    input: SaveRenterProfileFinancesInput
  ): SaveRenterProfileFinancesRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      MonthlyIncome: Number(input.monthlyIncome) || 0,
      Savings: Number(input.savings) || 0,
      PaySlips: input.paySlips.map(item => this.mapDocumentFileItem(item))
    };
  }

  private mapSaveIdentityRequest(
    input: SaveRenterProfileIdentityInput
  ): SaveRenterProfileIdentityRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      IdentityDocumentType: Number(input.identityDocumentType) || 0,
      IdentityDocument: this.mapDocumentFileItem(input.identityDocument)
    };
  }

  private mapSavePeopleRequest(
    input: SaveRenterProfilePeopleInput
  ): SaveRenterProfilePeopleRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      People: input.people.map(person => ({
        FullName: String(person.fullName || '').trim(),
        IsOver18: Boolean(person.isOver18),
        IsRetired: person.isRetired,
        IsDependant: Boolean(person.isDependant),
        Income: person.income === null ? null : Number(person.income),
        EmailAddress: this.toNullableString(person.emailAddress),
        MobilePhone: this.toNullableString(person.mobilePhone),
        RelationshipType: Number(person.relationshipType) || 0,
        IsTenant: Boolean(person.isTenant)
      }))
    };
  }

  private mapSavePeopleAddedFlagRequest(
    input: SaveRenterProfilePeopleFlagInput
  ): SaveRenterProfilePeopleFlagRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      IsPeopleAdded: Boolean(input.isPeopleAdded)
    };
  }

  private mapRemovePeopleRequest(
    input: RemoveRenterProfilePeopleInput
  ): RemoveRenterProfilePeopleRequest {
    return {
      RenterProfileId: Number(input.renterProfileId) || 0,
      FullName: String(input.fullName || '').trim(),
      RelationshipType: Number(input.relationshipType) || 0
    };
  }

  private mapSavePetsRequest(
    input: SaveRenterProfilePetsInput
  ): SaveRenterProfilePetsRequest {
    return {
      RenterProfileCode: String(input.renterProfileCode || '').trim(),
      HasNoPets: Boolean(input.hasNoPets),
      Pets: input.pets.map(pet => ({
        DogName: this.toNullableString(pet.dogName),
        DogBreed: Number(pet.dogBreed) || 0,
        MicroChipNumber: this.toNullableString(pet.microChipNumber),
        DateOfBirth: String(pet.dateOfBirth || '').trim(),
        IdentificationNumber: this.toNullableString(pet.identificationNumber)
      }))
    };
  }

  private mapDocumentFileItem(item: DocumentFileItemInput): DocumentFileItemRequest {
    return {
      File: String(item.file || '').trim(),
      FileName: String(item.fileName || '').trim()
    };
  }

  private toNullableString(value: string | null | undefined): string | null {
    const normalized = String(value || '').trim();
    return normalized === '' ? null : normalized;
  }

  private mapRenterProfileSummaryResponse(response: any): RenterProfileSummaryDto {
    const content = response?.responseBody?.content
      ?? response?.ResponseBody?.Content
      ?? response;

    const rawAddresses = content?.addresses ?? content?.Addresses;
    const addresses = Array.isArray(rawAddresses)
      ? rawAddresses.map((address: any) => this.mapRenterProfileAddress(address))
      : [];

    const rawAttachments = content?.attachments ?? content?.Attachments;
    const attachments = Array.isArray(rawAttachments)
      ? rawAttachments.map((attachment: any) => this.mapRenterProfileAttachment(attachment))
      : [];

    const rawPeople = content?.people ?? content?.People;
    const people = Array.isArray(rawPeople)
      ? rawPeople.map((person: any) => this.mapRenterProfilePeople(person))
      : [];

    const rawPets = content?.pets ?? content?.Pets;
    const pets = Array.isArray(rawPets)
      ? rawPets.map((pet: any) => this.mapRenterProfilePet(pet))
      : [];

    return {
      id: Number(content?.id ?? content?.Id ?? 0),
      renterProfileCode: this.firstNonEmptyString(
        content?.renterProfileCode,
        content?.RenterProfileCode,
        content?.renterprofileCode
      ),
      fullName: this.firstNonEmptyString(content?.fullName, content?.FullName),
      dateOfBirth: this.firstNonEmptyString(content?.dateOfBirth, content?.DateOfBirth) || '',
      phoneNumber: this.firstNonEmptyString(content?.phoneNumber, content?.PhoneNumber),
      emailAddress: this.firstNonEmptyString(content?.emailAddress, content?.EmailAddress),
      aboutMe: this.firstNonEmptyString(content?.aboutMe, content?.AboutMe),
      occupation: this.firstNonEmptyString(content?.occupation, content?.Occupation),
      employerName: this.firstNonEmptyString(content?.employerName, content?.EmployerName),
      jobTitle: this.firstNonEmptyString(content?.jobTitle, content?.JobTitle),
      employmentType: this.toNullableNumber(content?.employmentType ?? content?.EmploymentType),
      professionalReferenceName: this.firstNonEmptyString(
        content?.professionalReferenceName,
        content?.ProfessionalReferenceName
      ),
      professionalReferenceEmail: this.firstNonEmptyString(
        content?.professionalReferenceEmail,
        content?.ProfessionalReferenceEmail
      ),
      professionalReferencePhone: this.firstNonEmptyString(
        content?.professionalReferencePhone,
        content?.ProfessionalReferencePhone
      ),
      monthlyIncome: this.toNullableNumber(content?.monthlyIncome ?? content?.MonthlyIncome),
      savings: this.toNullableNumber(content?.savings ?? content?.Savings),
      addresses,
      people,
      pets,
      attachments,
      isBasicInforAdded: Boolean(content?.isBasicInforAdded ?? content?.IsBasicInforAdded),
      isAddressHistoryAdded: Boolean(content?.isAddressHistoryAdded ?? content?.IsAddressHistoryAdded),
      isEmploymentAdded: Boolean(content?.isEmploymentAdded ?? content?.IsEmploymentAdded),
      isFinancesAdded: Boolean(content?.isFinancesAdded ?? content?.IsFinancesAdded),
      isIdentityDocsAdded: Boolean(content?.isIdentityDocsAdded ?? content?.IsIdentityDocsAdded),
      isEmergencyContactAdded: Boolean(content?.isEmergencyContactAdded ?? content?.IsEmergencyContactAdded),
      isPeopleAdded: Boolean(content?.isPeopleAdded ?? content?.IsPeopleAdded),
      isPetsAdded: Boolean(content?.isPetsAdded ?? content?.IsPetsAdded)
    };
  }

  private mapRenterProfilePeople(person: any): RenterProfilePeopleSummaryDto {
    return {
      id: Number(person?.id ?? person?.Id ?? 0),
      fullName: this.firstNonEmptyString(person?.fullName, person?.FullName),
      isOver18: Boolean(person?.isOver18 ?? person?.IsOver18),
      isRetired: this.toNullableBoolean(person?.isRetired ?? person?.IsRetired),
      isDependant: Boolean(person?.isDependant ?? person?.IsDependant),
      income: this.toNullableNumber(person?.income ?? person?.Income),
      salarySlipAbsolutePath: this.firstNonEmptyString(
        person?.salarySlipAbsolutePath,
        person?.SalarySlipAbsolutePath
      ),
      salarySlipRelativePath: this.firstNonEmptyString(
        person?.salarySlipRelativePath,
        person?.SalarySlipRelativePath
      )
    };
  }

  private mapRenterProfilePet(pet: any): RenterProfilePetSummaryDto {
    return {
      id: Number(pet?.id ?? pet?.Id ?? 0),
      dogName: this.firstNonEmptyString(pet?.dogName, pet?.DogName),
      dogBreed: Number(pet?.dogBreed ?? pet?.DogBreed ?? 0),
      microChipNumber: this.firstNonEmptyString(pet?.microChipNumber, pet?.MicroChipNumber),
      dateOfBirth: this.firstNonEmptyString(pet?.dateOfBirth, pet?.DateOfBirth),
      identificationNumber: this.firstNonEmptyString(pet?.identificationNumber, pet?.IdentificationNumber)
    };
  }

  private mapRenterProfileAddress(address: any) {
    return {
      id: Number(address?.id ?? address?.Id ?? 0),
      unit: this.firstNonEmptyString(address?.unit, address?.Unit),
      street: this.firstNonEmptyString(address?.street, address?.Street),
      cityName: this.firstNonEmptyString(address?.cityName, address?.CityName),
      stateOrProvince: this.firstNonEmptyString(address?.stateOrProvince, address?.StateOrProvince),
      country: this.firstNonEmptyString(address?.country, address?.Country),
      postalCode: this.firstNonEmptyString(address?.postalCode, address?.PostalCode),
      lat: this.firstNonEmptyString(address?.lat, address?.Lat),
      long: this.firstNonEmptyString(address?.long, address?.Long),
      startDate: this.firstNonEmptyString(address?.startDate, address?.StartDate),
      endDate: this.firstNonEmptyString(address?.endDate, address?.EndDate),
      isCurrentAddress: this.toNullableBoolean(address?.isCurrentAddress ?? address?.IsCurrentAddress),
      yearsAtAddress: Number(address?.yearsAtAddress ?? address?.YearsAtAddress ?? 0),
      livingArrangement: this.toNullableNumber(address?.livingArrangement ?? address?.LivingArrangement),
      ifRentedFromPrivateOwner: Boolean(address?.ifRentedFromPrivateOwner ?? address?.IfRentedFromPrivateOwner),
      realEstateAgentName: this.firstNonEmptyString(address?.realEstateAgentName, address?.RealEstateAgentName),
      agentEmailIfRented: this.firstNonEmptyString(address?.agentEmailIfRented, address?.AgentEmailIfRented),
      agentPhoneIfRented: this.firstNonEmptyString(
        address?.agentPhoneIfRented,
        address?.AgentPhoneIfRented,
        address?.phone,
        address?.Phone
      ),
      phone: this.firstNonEmptyString(address?.phone, address?.Phone)
    };
  }

  private mapRenterProfileAttachment(attachment: any) {
    return {
      id: Number(attachment?.id ?? attachment?.Id ?? 0),
      description: this.firstNonEmptyString(attachment?.description, attachment?.Description),
      identityDocumentType: this.toNullableNumber(
        attachment?.identityDocumentType ?? attachment?.IdentityDocumentType
      ),
      fileStoreId: this.toNullableNumber(attachment?.fileStoreId ?? attachment?.FileStoreId),
      absolutePath: this.firstNonEmptyString(attachment?.absolutePath, attachment?.AbsolutePath),
      relativePath: this.firstNonEmptyString(attachment?.relativePath, attachment?.RelativePath),
      publicId: this.firstNonEmptyString(attachment?.publicId, attachment?.PublicId)
    };
  }

  private firstNonEmptyString(...values: any[]): string | null {
    for (const value of values) {
      const normalized = String(value ?? '').trim();
      if (normalized !== '') {
        return normalized;
      }
    }
    return null;
  }

  private toNullableNumber(value: any): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
      return null;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private toNullableBoolean(value: any): boolean | null {
    if (value === null || value === undefined || String(value).trim() === '') {
      return null;
    }

    return Boolean(value);
  }
}
