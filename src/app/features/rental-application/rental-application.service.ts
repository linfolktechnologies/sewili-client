import { Injectable } from '@angular/core';
import { HttpClient, HttpResponse } from '@angular/common/http';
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

  /**
   * Applications other people sent for the signed in user's properties.
   * Ownership is resolved server side, so there is nothing to pass.
   */
  /**
   * Fetches a document as a blob through the API rather than the storage
   * bucket, so the file is checked against who is asking.
   *
   * Deliberately not a plain <a download> link: the API is a different origin,
   * so a bare navigation may not carry the session cookie. Going through
   * HttpClient uses the same authenticated path as every other call.
   */
  downloadDocument(applicationId: number, documentId: number): Observable<HttpResponse<Blob>> {
    return this.http.get(this.baseUrl + 'downloadDocument', {
      params: { applicationId: String(applicationId), documentId: String(documentId) },
      responseType: 'blob',
      observe: 'response',
      withCredentials: true
    });
  }

  /**
   * Opens a one-time window onto a document.
   *
   * Comes back with a token rather than a link: the token is spent by the very
   * next call, so nothing that could be copied out of a browser's history or a
   * shared screen is worth anything afterwards.
   */
  createDocumentViewSession(applicationId: number, documentId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'documentViewSession', {
      ApplicationId: applicationId,
      DocumentId: documentId
    });
  }

  /**
   * Spends the token and returns the file for display only. The response has
   * no file name on it, so the browser will not treat it as a download, and the
   * viewer paints it into a canvas rather than handing it to a plugin.
   */
  viewDocument(token: string): Observable<HttpResponse<Blob>> {
    return this.http.get(this.baseUrl + 'viewDocument', {
      params: { token },
      responseType: 'blob',
      observe: 'response',
      withCredentials: true
    });
  }

  /** One application in full for review: applicant, renter profile, attachments. */
  getApplicationForReview(applicationId: number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'getApplicationForReview', {
      params: { applicationId: String(applicationId) }
    });
  }

  /**
   * Moves the application on. The API rejects anything that is not a forward
   * move, so the UI offers only what it returned as allowed.
   */
  updateApplicationStatus(applicationId: number, status: string, note?: string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.baseUrl + 'updateApplicationStatus', {
      ApplicationId: applicationId,
      Status: status,
      Note: note ?? null
    });
  }

  getReceivedApplications(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'getReceivedApplications');
  }

  getRentalApplicationsByUser(username: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'getRentalApplicationsByUser', {
      params: {
        username: String(username).trim()
      }
    });
  }

  /**
   * Whether the signed-in user is on a live application for this advert - as
   * the main applicant or as a joint one. Quiet: nobody is waiting on it, so a
   * 401 here must not sign the whole session out.
   */
  getApplicationStateForAdvert(advertId: number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.baseUrl + 'applicationStateForAdvert', {
      params: { advertId: String(advertId) },
      headers: { 'x-optional-auth': '1' }
    });
  }
}
