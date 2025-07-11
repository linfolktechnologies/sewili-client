
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ResponseModel } from '../../models/response.mode';

const httpOptions =
{
    headers: new HttpHeaders({
        'Authorization': 'Bearer ' + localStorage.getItem('token')
    })
}

@Injectable({
    providedIn: 'root'
})

export class UploadService{
    baseUrl = environment.mediaUrl;
    decodedToken: any;
    
    constructor(private http: HttpClient) { }

    uploadFile(requestForm: any): Observable<ResponseModel> 
    { 
        return this.http.post<ResponseModel>(this.baseUrl + 'Images/UploadImageCropped',requestForm);
    }
}