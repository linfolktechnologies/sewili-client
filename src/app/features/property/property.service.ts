import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.docker';
import { ResponseModel } from '../../shared/models/response.mode';

@Injectable({
  providedIn: 'root',
})
export class PropertyService {
  private advertUrl = environment.baseUrl+"advert/";
  private apiUrl = environment.baseUrl+"property/"

  constructor(private http: HttpClient) {}

  addAdvert(requestForm: any): Observable<ResponseModel> {

    console.log(JSON.stringify(requestForm))
    return this.http.post<ResponseModel>(
      this.advertUrl + "add",
      requestForm
    );
  }

  getProperties(requestForm: any): Observable<ResponseModel> {

    console.log(JSON.stringify(requestForm))
    return this.http.post<ResponseModel>(
      this.advertUrl + "Properties",
      requestForm
    );
  }
}
