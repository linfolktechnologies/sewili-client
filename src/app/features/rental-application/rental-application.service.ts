import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

export interface InvitedRentalApplicationUserDto {
  EmailAddress?: string | null;
  MobilePhone?: string | null;
}

export interface AddRentalApplicationDto {
  AdvertId: number;
  GeneralStatement: string;
  ExpectedMoveInDate: string;
  ExpectedRentalAmount: number;
  ExpectedYearsOfLease: number;
  NoOfTenants?: number | null;
  InvitedUsers: InvitedRentalApplicationUserDto[];
}

export interface JoinRentalApplicationDto {
  InvitationCode: string;
  EmailAddress?: string | null;
  MobilePhone?: string | null;
  RenterProfileId?: number | null;
}

export interface JoinInspectionDto {
  InspectionId: number;
  AdvertId: number;
}

export interface RentalApplicationDto {
  id: number;
  advertId: number;
  primaryUserId?: number | null;
  generalStatement?: string | null;
  expectedMoveInDate?: string | null;
  expectedRentalAmount?: number | null;
  expectedYearsOfLease?: number | null;
  applicationStatus?: number | string | null;
  rejectionReason?: string | null;
  noOfTenants?: number | null;
  createdOn?: string | null;
  updatedOn?: string | null;
}

export interface AdvertBasicInfoDto {
  Id: number;
  Title?: string | null;
  CoverImage?: string | null;
  AdvertType?: number;
  MinimumPrice?: number | null;
  MaximumPrice?: number | null;
  Description?: string | null;
  PropertyId?: number;
  Unit?: string | null;
  Street?: string | null;
  CityName?: string | null;
  StateOrProvince?: string | null;
  Country?: string | null;
  PostalCode?: string | null;
}

export interface RentalApplicationWithAdvertDto {
  RentalApplication: RentalApplicationDto;
  Advert?: AdvertBasicInfoDto | null;
}

@Injectable({
  providedIn: 'root'
})
export class RentalApplicationService {
  private readonly baseUrl = environment.userUrl + 'rentalApplication/';
  private readonly schedulingApiUrl = environment.schedulingUrl + 'scheduling/';

  constructor(private http: HttpClient) {}

  addRentalApplication(payload: AddRentalApplicationDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'addRentalApplication', payload);
  }

  getRentalApplication(rentalApplicationId: number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'getRentalApplication', {
      params: {
        rentalApplicationId: String(rentalApplicationId)
      }
    });
  }

  joinRentalApplication(payload: JoinRentalApplicationDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'joinRentalApplication', payload);
  }

  joinInspection(payload: JoinInspectionDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.schedulingApiUrl + 'joinInspection', payload);
  }

  verifyInvitation(invitationCode: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'verifyInvitation/' + encodeURIComponent(invitationCode));
  }

  getRentalApplicationsByUser(username: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'getRentalApplicationsByUser', {
      params: {
        username: String(username).trim()
      }
    });
  }
}
