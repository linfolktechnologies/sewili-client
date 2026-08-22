import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { environment } from '../../../../environments/environment';

/**
 * Changing the picture on your own profile.
 *
 * Two calls, in order: the media service takes the bytes and answers with a
 * URL, then the account records it. Split that way because the bytes have no
 * business travelling through the user service, and because a failed save then
 * leaves an unreferenced file rather than a half-written account.
 */
@Injectable({ providedIn: 'root' })
export class ProfileImageService {
  private readonly http = inject(HttpClient);

  private readonly uploadUrl = `${environment.mediaUrl}Images/UploadImageCropped`;
  private readonly saveUrl = `${environment.userUrl}profile/image`;

  /** The media service's own type for a profile picture. */
  private static readonly profileImageType = 4;

  /**
   * Uploads the file and records the result, answering with the URL now on the
   * account.
   */
  change(file: File): Observable<string> {
    // The account id, from the server. The media service files by type and
    // folder and wipes the folder before writing, so the folder key has to be
    // this person and nobody else - a shared one would mean each upload
    // deleting the previous person's picture.
    return this.http.get<any>(`${environment.userUrl}profile/me`).pipe(
      map((response) => Number(
        response?.responseBody?.content?.userId ?? response?.ResponseBody?.Content?.userId ?? 0)),
      switchMap((userId) => {
        if (!userId) {
          throw new Error('Sign in again to change your picture.');
        }

        return this.read(file).pipe(map((dataUrl) => ({ dataUrl, userId })));
      }),
      switchMap(({ dataUrl, userId }) =>
        this.http.post<any>(this.uploadUrl, {
          id: 0,
          title: 'profile',
          description: 'profile image',
          file: dataUrl,
          publicId: '',
          url: '',
          relativeUrl: '',
          imageType: ProfileImageService.profileImageType,
          resourceId: userId
        })
      ),
      map((response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content;
        const relative = String(content?.relativeUrl ?? content?.RelativeUrl ?? '').trim();
        const absolute = String(content?.url ?? content?.Url ?? '').trim();

        if (!relative && !absolute) {
          throw new Error(
            response?.responseBody?.description ?? 'That image could not be uploaded.'
          );
        }

        // Through the gateway rather than the storage provider's own address,
        // so the picture comes from the same origin as everything else on the
        // page and the stored value outlives whichever provider is behind it.
        return {
          url: relative ? `${environment.mediaUrl}Images/${relative}` : absolute,
          relative
        };
      }),
      switchMap(({ url, relative }) =>
        this.http
          .post<any>(this.saveUrl, { Url: url, RelativeUrl: relative })
          .pipe(map(() => url))
      )
    );
  }

  private read(file: File): Observable<string> {
    return new Observable<string>((observer) => {
      const reader = new FileReader();

      reader.onerror = () => observer.error(new Error('That file could not be read.'));

      reader.onload = () => {
        observer.next(String(reader.result ?? ''));
        observer.complete();
      };

      reader.readAsDataURL(file);
    });
  }
}
