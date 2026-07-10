import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

export interface InspectionDateRangeDto {
  StartDate: string;
  EndDate: string;
}

export interface ScheduleAdvertInspectionsDto {
  AdvertId: number;
  InspectionDates: InspectionDateRangeDto[];
}

@Injectable({
  providedIn: 'root',
})
export class AdvertService {
  private advertUrl = environment.advertUrl + "Adverts/";

  constructor(private http: HttpClient) { }

  addAdvert(requestForm: any): Observable<ResponseModel> {

    console.log(JSON.stringify(requestForm))
    return this.http.post<ResponseModel>(
      this.advertUrl + "add",
      requestForm
    );
  }

  getAdverts(requestForm: any): Observable<ResponseModel> {

    return this.http.post<ResponseModel>(
      this.advertUrl + "search",
      requestForm
    );
  }

  getAdvertById(id: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.advertUrl + "getAdvert?advertId=" + id);
  }

  getInspection(advertId: number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.advertUrl + 'getInspections', {
      params: { advertId: String(advertId) }
    });
  }

  addFavourite(advertId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.advertUrl + 'addFavourite',
      {},
      {
        params: { advertId: String(advertId) }
      }
    );
  }

  removeFavourite(advertId: number): Observable<ResponseModel> {
    return this.http.delete<ResponseModel>(
      this.advertUrl + 'removeFavourite',
      {
        params: { advertId: String(advertId) }
      }
    );
  }

  getMyFavourites(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.advertUrl + 'myFavourites');
  }

  scheduleInspections(payload: ScheduleAdvertInspectionsDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.advertUrl + 'scheduleInspections', payload);
  }

  cancelInspection(inspectionId: number): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.advertUrl + 'cancelInspection', {}, {
      params: { inspectionId: String(inspectionId) }
    });
  }
}
