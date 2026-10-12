import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';
import { JoinInspectionDto } from '../rental-application/rental-application.service';

export interface InspectionDateRangeDto {
  StartDate: string;
  EndDate: string;
}

export interface ScheduleAdvertInspectionsDto {
  AdvertId: number;
  InspectionDates: InspectionDateRangeDto[];
}

export interface CancelInspectionDto {
  InspectionId: number;
  AdvertId: number;
}

/** One home-page category: its key, the types it searches for, and how many are live. */
export interface PropertyCategoryCount {
  key: string;
  propertyTypes: number[];
  count: number;
}

@Injectable({
  providedIn: 'root',
})
export class AdvertService {
  private advertUrl = environment.advertUrl + "Adverts/";
  private schedulingApiUrl = environment.schedulingUrl + 'scheduling/';

  constructor(private http: HttpClient) { }

  addAdvert(requestForm: any): Observable<ResponseModel> {

    return this.http.post<ResponseModel>(
      this.advertUrl + "add",
      requestForm
    );
  }

  /**
   * The home page's listing categories with live counts, counted by the
   * search's own rules. Anonymous, and quiet: a home page that cannot count
   * still shows its categories.
   */
  getCategoryCounts(): Observable<PropertyCategoryCount[]> {
    return this.http
      .get<ResponseModel>(this.advertUrl + 'categories', {
        headers: new HttpHeaders({ 'x-optional-auth': '1', 'x-skip-404-redirect': '1' })
      })
      .pipe(
        map((response: any) => (response?.responseBody?.content ?? []) as PropertyCategoryCount[]),
        catchError(() => of([] as PropertyCategoryCount[]))
      );
  }

  getAdverts(requestForm: any): Observable<ResponseModel> {

    return this.http.post<ResponseModel>(
      this.advertUrl + "search",
      requestForm
    );
  }

  /**
   * One advert, by whichever identifier the URL carried.
   *
   * A code goes as advertCode and a row id as advertId - the API accepts
   * either while links already in the wild are still numeric. Codes are what
   * the site builds now: an integer in a public address is a cursor over the
   * table, and the advert code also carries the title, which is what makes the
   * URL worth anything to a search engine.
   */
  getAdvertById(id: string | number): Observable<ResponseModel> {
    const value = String(id ?? '').trim();
    const parameter = /^\d+$/.test(value) ? 'advertId' : 'advertCode';

    return this.http.get<ResponseModel>(
      `${this.advertUrl}getAdvert?${parameter}=${encodeURIComponent(value)}`
    );
  }

  /**
   * The listings worth looking at next to this one.
   *
   * Answered from the database rather than the recommendation cache: this is
   * about the advert on screen, not about the visitor, so it has to work on
   * somebody's first ever page view. The images come back as thumbnails.
   */
  getRelatedAdverts(advertId: number | string, count = 6): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.advertUrl + 'related', {
      params: { advertId: String(advertId), count: String(count) }
    });
  }

  getAdvertsByCreatorUsername(username: string): Observable<ResponseModel> {
    const normalizedUsername = String(username || '').trim();
    const options = {
      params: { username: normalizedUsername },
      headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
    };

    const primary = this.http.get<ResponseModel>(
      this.advertUrl + 'getByCreatorUsername',
      options
    );

    const fallback = this.http.get<ResponseModel>(
      this.advertUrl + 'GetByCreatorUsername',
      options
    );

    return primary.pipe(catchError(() => fallback));
  }

  /**
   * Marks a listing sold or rented, leaving it on the site.
   *
   * Separate from deleteAdvert on purpose. The dashboard button used to delete,
   * which took the advert down along with every application against it - the
   * applicants were removed in the same breath as the event they should have
   * been told about. This records the outcome and emails them; taking the
   * listing down stays a second, deliberate step.
   */
  closeAdvert(advertId: number | string): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(
      this.advertUrl + 'close',
      null,
      { params: { advertId: String(advertId) } }
    );
  }

  deleteAdvert(advertId: number): Observable<ResponseModel> {
    return this.http.delete<ResponseModel>(this.advertUrl + 'deleteAdvert', {
      params: { advertId: String(advertId) }
    });
  }

  getInspection(advertId: number): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.schedulingApiUrl + 'getInspections', {
      params: { advertId: String(advertId) }
    });
  }

  getCreatedInspectionsForCalendar(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.schedulingApiUrl + 'getCreatedInspectionsForCalendar');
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
    return this.http.post<ResponseModel>(this.schedulingApiUrl + 'scheduleInspections', payload);
  }

  cancelInspection(payload: CancelInspectionDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.schedulingApiUrl + 'cancelInspection', payload);
  }

  cancelScheduledInspectionByCreator(payload: JoinInspectionDto): Observable<ResponseModel> {
    return this.http.delete<ResponseModel>(this.schedulingApiUrl + 'cancelScheduledInspectionByCreator', {
      body: payload
    });
  }

}
