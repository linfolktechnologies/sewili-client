import { Injectable, Input } from '@angular/core';
import { HttpClient, HttpRequest, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { catchError, filter, map, Observable, of } from 'rxjs';
import { FilePickerAdapter, FilePreviewModel, UploadResponse, UploadStatus } from 'ngx-awesome-uploader';
import { FileUpload } from '../../models/file.upload';

@Injectable()
export class CustomFilePickerAdapter extends FilePickerAdapter {
  
  @Input() uploadRequest = {} as FileUpload;
  constructor(private http: HttpClient) {
    super();
  }
  
  public uploadFile(
    fileItem: FilePreviewModel
  ): Observable<UploadResponse | undefined> {
    // Bypass the actual upload API call and return success immediately
    // The component will handle the base64 conversion in the onFileAdded method
    const fileName = fileItem.file instanceof File ? fileItem.file.name : 'unknown-file';
    console.log('File upload bypassed for:', fileName);
    
    return of({
      body: {
        success: true,
        message: 'File selected successfully (upload bypassed)',
        fileName: fileName
      },
      status: UploadStatus.UPLOADED,
    });
  }
  
  public removeFile(fileItem: FilePreviewModel): Observable<any> {
    // Bypass the remove API call as well
    const fileName = fileItem.file instanceof File ? fileItem.file.name : 'unknown-file';
    console.log('File remove bypassed for:', fileName);
    return of({ success: true, message: 'File removed successfully (remove bypassed)' });
  }
}