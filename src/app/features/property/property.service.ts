import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

@Injectable({
  providedIn: 'root',
})
export class PropertyService {
  private advertUrl = environment.advertUrl + "adverts/";
  private apiUrl = environment.propertyUrl + "properties/"

  constructor(private http: HttpClient) { }

  addAdvert(requestForm: any): Observable<ResponseModel> {
    console.log('Sending request to:', this.advertUrl + "Add");
    console.log('Request data:', JSON.stringify(requestForm, null, 2));
    return this.http.post<ResponseModel>(
      this.advertUrl + "Add",
      requestForm
    );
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
