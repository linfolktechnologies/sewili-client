import { HttpClient, HttpEvent, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

/** Whether a draft's create was committed, from adverts/submissionStatus. */
export interface SubmissionStatus {
  exists: boolean;
  advertId: number | null;
  advertCode: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class PropertyService {
  private advertUrl = environment.advertUrl + "adverts/";
  private apiUrl = environment.propertyUrl + "properties/"

  // A save that answers 404 - an advert deleted while it was being edited -
  // is the wizard's to explain. Sent to the 404 page instead, the person would
  // lose the form they were filling in.
  private readonly skip404 = new HttpHeaders({ 'x-skip-404-redirect': '1' });

  constructor(private http: HttpClient) { }

  addAdvert(requestForm: any): Observable<ResponseModel> {
    console.log('Sending request to:', this.advertUrl + "Add");
    console.log('Request data:', JSON.stringify(requestForm, null, 2));
    return this.http.post<ResponseModel>(
      this.advertUrl + "Add",
      requestForm
    );
  }

  /**
   * Posts a new advert and reports the upload as it goes.
   *
   * Events rather than the body alone, because a create carries every photo
   * and takes long enough on a phone connection that a bare spinner reads as
   * a hang. The body carries a submissionKey, so posting the same draft twice
   * returns the first advert rather than creating a second one.
   */
  submitAdvert(payload: any): Observable<HttpEvent<ResponseModel>> {
    return this.http.post<ResponseModel>(this.advertUrl + 'Add', payload, {
      reportProgress: true,
      observe: 'events',
      headers: this.skip404
    });
  }

  /**
   * Saves an edit of an existing advert: the whole form, not a diff, plus the
   * photos to keep and the new ones to add. The advert goes back to moderation.
   */
  updateAdvert(payload: any): Observable<HttpEvent<ResponseModel>> {
    return this.http.post<ResponseModel>(this.advertUrl + 'update', payload, {
      reportProgress: true,
      observe: 'events',
      headers: this.skip404
    });
  }

  /**
   * Whether a draft's create was committed.
   *
   * The server commits last, so a create whose answer never arrived - a closed
   * window, a dropped connection, a gateway timeout - may still have worked.
   * This is how the client finds out before offering to post it again.
   */
  getSubmissionStatus(submissionKey: string): Observable<SubmissionStatus | null> {
    return this.http
      .get<ResponseModel>(this.advertUrl + 'submissionStatus', {
        params: { submissionKey },
        headers: this.skip404
      })
      .pipe(map((response: any) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;

        if (!content) {
          return null;
        }

        const advertId = Number(content.advertId ?? content.AdvertId ?? 0);

        return {
          exists: (content.exists ?? content.Exists) === true,
          advertId: advertId > 0 ? advertId : null,
          advertCode: String(content.advertCode ?? content.AdvertCode ?? '').trim() || null
        };
      }));
  }

  getProperties(requestForm: any): Observable<ResponseModel> {
    console.log(JSON.stringify(requestForm))
    return this.http.post<ResponseModel>(
      this.apiUrl + "search",
      requestForm
    );
  }

  getPropertyById(id: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(this.apiUrl + 'get/' + id);
  }
}
