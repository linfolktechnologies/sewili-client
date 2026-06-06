import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class MasterLocationService {
  private baseUrl = `${environment.addressUrl}MasterLocation`;

  constructor(private http: HttpClient) { }

  getProvinces(term: string = ''): Observable<any[]> {
    return this.http.get<any>(`${this.baseUrl}/GetProvinces`).pipe(
      switchMap(res => {
        let entities = res?.responseBody?.content?.entities || [];
        entities = entities.map((p: any) => ({ ...p, name: p.provinceName || p.name }));
        const filtered = term
          ? entities.filter((p: any) => p.name && p.name.toLowerCase().includes(term.toLowerCase()))
          : entities;
        return of(filtered);
      })
    );
  }

  searchDistricts(provinceName: string, term: string = ''): Observable<any[]> {
    if (!provinceName) return of([]);
    return this.http
      .get<any>(`${this.baseUrl}/SearchDistricts?provinceName=${encodeURIComponent(provinceName)}`)
      .pipe(
        switchMap(res => {
          let entities = res?.responseBody?.content?.entities || [];
          entities = entities.map((d: any) => ({ ...d, name: d.districtName || d.name }));
          entities = entities.filter((d: any) => d && d.name);
          if (term) {
            entities = entities.filter((d: any) => d.name.toLowerCase().includes(term.toLowerCase()));
          }
          return of(entities);
        })
      );
  }

  // Uses the existing SearchCity endpoint
  searchCities(provinceName: string, districtName: string, term: string = ''): Observable<any[]> {
    if (!provinceName || !districtName) return of([]);
    const body = {
      Filters: {
        Province: provinceName,
        District: districtName
      },
      Paging: {
        PageNo: 1,
        PageSize: 50
      },
      Sorting: [
        {
          ColumnName: "Name",
          SortOrder: "asc"
        }
      ]
    };
    return this.http.post<any>(`${this.baseUrl}/SearchCity`, body).pipe(
      switchMap(res => {
        let entities = res?.responseBody?.content?.entities || [];
        entities = entities.map((c: any) => ({ ...c, name: c.cityName || c.name }));
        entities = entities.filter((c: any) => c && c.name);
        if (term) {
          entities = entities.filter((c: any) => c.name.toLowerCase().includes(term.toLowerCase()));
        }
        return of(entities);
      })
    );
  }
}
