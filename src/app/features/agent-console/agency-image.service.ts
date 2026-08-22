import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** The four images an agency controls, and where each is used. */
export type AgencyImageKind = 'profile' | 'cover' | 'watermark' | 'logo';

/**
 * Uploads an agency's branding images.
 *
 * The media service files uploads by type and folder, and clears the folder
 * before writing - so a second upload of the same kind replaces the first
 * rather than accumulating. That is exactly the behaviour wanted here: an
 * agency has one logo, not a history of them.
 */
@Injectable({ providedIn: 'root' })
export class AgencyImageService {
  private readonly http = inject(HttpClient);
  // The gateway's media route already points at the service's /api root, so
  // the path continues from there rather than repeating it.
  private readonly uploadUrl = `${environment.mediaUrl}Images/UploadImageCropped`;

  /** FileResourceType on the server. Cover has its own value; the rest are Agent. */
  private static readonly resourceType: Record<AgencyImageKind, number> = {
    profile: 4,
    logo: 4,
    watermark: 4,
    cover: 6
  };

  /**
   * The folder each kind lands in. Distinct per kind, because the server wipes
   * the folder before writing - shared folders would mean uploading a logo
   * deleted the watermark.
   */
  private static readonly folder: Record<AgencyImageKind, string> = {
    profile: 'profile',
    cover: 'cover',
    watermark: 'watermark',
    logo: 'logo'
  };

  upload(kind: AgencyImageKind, agentId: number, file: File): Observable<string> {
    return new Observable<string>((observer) => {
      const reader = new FileReader();

      reader.onerror = () => observer.error(new Error('That file could not be read.'));

      reader.onload = () => {
        const payload = {
          id: 0,
          title: AgencyImageService.folder[kind],
          description: `${kind} image`,
          file: String(reader.result ?? ''),
          publicId: '',
          url: '',
          relativeUrl: '',
          imageType: AgencyImageService.resourceType[kind],
          resourceId: agentId
        };

        this.http
          .post<any>(this.uploadUrl, payload)
          .pipe(
            map((response) => {
              const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
              const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
              const absolute = String(content?.url ?? content?.Url ?? '').trim();

              if (!relative && !absolute) {
                throw new Error(
                  response?.responseBody?.description ?? 'The image could not be uploaded.'
                );
              }

              // Served back through the gateway rather than as the storage
              // provider's own URL. Two reasons: it is the same origin the rest
              // of the site's images come from, so the browser will let a canvas
              // read it when stamping a watermark; and it does not bake the
              // storage provider into rows that outlive it.
              return relative ? `${environment.mediaUrl}Images/${relative}` : absolute;
            })
          )
          .subscribe({
            next: (url) => {
              observer.next(url);
              observer.complete();
            },
            error: (error) => observer.error(error)
          });
      };

      reader.readAsDataURL(file);
    });
  }
}
