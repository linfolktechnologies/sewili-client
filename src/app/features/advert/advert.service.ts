import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.docker';
import { ResponseModel } from '../../shared/models/response.mode';

@Injectable({
  providedIn: 'root',
})
export class AdvertService {
  private advertUrl = environment.advertUrl + "Adverts/";
  private apiUrl = environment.propertyUrl + "properties/"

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
}
