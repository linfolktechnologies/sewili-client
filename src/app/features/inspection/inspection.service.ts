import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

/** Identifies a single inspection slot owned by the signed-in host. */
export interface InspectionSlotActionDto {
  InspectionId: number;
  AdvertId: number;
}

/** Identifies one registered attendee inside an inspection slot. */
export interface InspectionUserActionDto {
  InspectionId: number;
  AdvertId: number;
  UserId: number;
  UserInspectionId: number;
}

export type InspectionAttendanceStatus = 'pending' | 'attended' | 'absent';

export interface UpdateInspectionAttendanceDto extends InspectionUserActionDto {
  IsInspectionAttended: boolean;
  AttendanceStatus: InspectionAttendanceStatus;
}

export interface InspectionAttendee {
  userInspectionId: number;
  userId: number;
  fullName: string;
  userName: string;
  email: string;
  profileImage: string;
  initials: string;
  attendanceStatus: InspectionAttendanceStatus;
  isActive: boolean;
  isDeleted: boolean;
}

/** One slot from `getCreatedInspectionsForCalendar` (every advert the host owns). */
export interface HostedInspection {
  inspectionId: number;
  inspectionCode: string;
  advertId: number;
  startDate: string;
  endDate: string;
  registeredUsersCount: number;
  registeredUsers: InspectionAttendee[];
}

/** One slot from `getInspections?advertId=` (attendees carry their record ids). */
export interface AdvertInspectionSlot {
  inspectionId: number;
  inspectionCode: string;
  startDate: string;
  endDate: string;
  attendees: InspectionAttendee[];
}

export interface AdvertInspectionDetails {
  advertId: number;
  advertTitle: string;
  coverImage: string;
  slots: AdvertInspectionSlot[];
}

@Injectable({
  providedIn: 'root',
})
export class InspectionService {
  private schedulingApiUrl = environment.schedulingUrl + 'scheduling/';

  constructor(private http: HttpClient) { }

  /** Every inspection slot created by the signed-in host, across all their adverts. */
  getHostedInspections(): Observable<HostedInspection[]> {
    return this.http
      .get<any>(this.schedulingApiUrl + 'getCreatedInspectionsForCalendar', {
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(map((response: any) => this.mapHostedInspections(response)));
  }

  /** Inspection slots for one advert. Attendees here carry the UserInspection id. */
  getAdvertInspections(advertId: number): Observable<AdvertInspectionDetails> {
    return this.http
      .get<any>(this.schedulingApiUrl + 'getInspections', {
        params: { advertId: String(advertId) },
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(map((response: any) => this.mapAdvertInspectionDetails(response)));
  }

  /** Removes the whole slot. Only the host that created it may do this. */
  cancelScheduledInspection(payload: InspectionSlotActionDto): Observable<ResponseModel> {
    return this.http.delete<ResponseModel>(this.schedulingApiUrl + 'cancelScheduledInspectionByCreator', {
      body: payload
    });
  }

  /** Marks one attendee as inspected or absent. */
  updateInspectionAttendance(payload: UpdateInspectionAttendanceDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.schedulingApiUrl + 'updateInspectionAttendance', payload, {
      headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
    });
  }

  /** Drops one attendee's registration from the slot. */
  removeInspectionUser(payload: InspectionUserActionDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.schedulingApiUrl + 'removeInspectionUser', payload, {
      headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
    });
  }

  private mapHostedInspections(response: any): HostedInspection[] {
    const content = this.extractContent(response);
    const list: any[] = Array.isArray(content)
      ? content
      : Array.isArray(content?.entities)
        ? content.entities
        : [];

    return list
      .map((item: any): HostedInspection => ({
        // `id` is the numeric inspection key the scheduling endpoints expect;
        // `inspectionId` on this payload is a human readable reference code.
        inspectionId: this.toPositiveInt(item?.id ?? item?.Id),
        inspectionCode: String(item?.inspectionId ?? item?.InspectionId ?? '').trim(),
        advertId: this.toPositiveInt(item?.advertId ?? item?.AdvertId),
        startDate: String(item?.startDate ?? item?.StartDate ?? '').trim(),
        endDate: String(item?.endDate ?? item?.EndDate ?? '').trim(),
        registeredUsersCount: this.toPositiveInt(item?.registeredUsersCount ?? item?.RegisteredUsersCount),
        registeredUsers: this.mapAttendees(item?.registeredUsers ?? item?.RegisteredUsers)
      }))
      .filter((item) => item.inspectionId > 0 && item.startDate !== '');
  }

  private mapAdvertInspectionDetails(response: any): AdvertInspectionDetails {
    const content = this.extractContent(response) ?? {};
    const slots: any[] = Array.isArray(content?.inspectionSlots ?? content?.InspectionSlots)
      ? (content.inspectionSlots ?? content.InspectionSlots)
      : [];

    return {
      advertId: this.toPositiveInt(content?.advertId ?? content?.AdvertId),
      advertTitle: String(content?.advertTitle ?? content?.AdvertTitle ?? '').trim(),
      coverImage: String(content?.coverImage ?? content?.CoverImage ?? '').trim(),
      slots: slots.map((slot: any): AdvertInspectionSlot => ({
        inspectionId: this.toPositiveInt(slot?.inspectionId ?? slot?.InspectionId),
        inspectionCode: String(slot?.instpectionId ?? slot?.InstpectionId ?? '').trim(),
        startDate: String(slot?.startDate ?? slot?.StartDate ?? '').trim(),
        endDate: String(slot?.endDate ?? slot?.EndDate ?? '').trim(),
        attendees: this.mapAttendees(slot?.inspectionUsers ?? slot?.InspectionUsers)
      }))
    };
  }

  private mapAttendees(value: any): InspectionAttendee[] {
    const list: any[] = Array.isArray(value) ? value : [];
    return list.map((item: any) => this.mapAttendee(item));
  }

  private mapAttendee(item: any): InspectionAttendee {
    const firstName = String(item?.firstName ?? item?.FirstName ?? '').trim();
    const lastName = String(item?.lastName ?? item?.LastName ?? '').trim();
    const userName = String(item?.userName ?? item?.UserName ?? item?.username ?? '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim()
      || String(item?.fullName ?? item?.FullName ?? '').trim()
      || userName
      || 'Registered user';

    return {
      userInspectionId: this.toPositiveInt(item?.id ?? item?.Id ?? item?.userInspectionId ?? item?.UserInspectionId),
      userId: this.toPositiveInt(item?.userId ?? item?.UserId),
      fullName,
      userName,
      email: String(item?.email ?? item?.Email ?? item?.emailAddress ?? item?.EmailAddress ?? '').trim(),
      profileImage: String(item?.profileImage ?? item?.ProfileImage ?? item?.profileImageRelative ?? item?.ProfileImageRelative ?? '').trim(),
      initials: this.buildInitials(fullName),
      attendanceStatus: this.readAttendanceStatus(item),
      isActive: this.toBoolean(item?.isActive ?? item?.IsActive, true),
      isDeleted: this.toBoolean(item?.isDeleted ?? item?.IsDeleted, false)
    };
  }

  private readAttendanceStatus(item: any): InspectionAttendanceStatus {
    const explicit = String(item?.attendanceStatus ?? item?.AttendanceStatus ?? '').trim().toLowerCase();
    if (explicit === 'attended' || explicit === 'absent' || explicit === 'pending') {
      return explicit;
    }

    const attended = item?.isInspectionAttended ?? item?.IsInspectionAttended;
    if (attended === undefined || attended === null) {
      return 'pending';
    }

    return this.toBoolean(attended, false) ? 'attended' : 'pending';
  }

  private buildInitials(name: string): string {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (parts.length === 0) {
      return 'RU';
    }

    return parts.map((part) => part.charAt(0).toUpperCase()).join('');
  }

  private extractContent(response: any): any {
    return response?.responseBody?.content
      ?? response?.ResponseBody?.Content
      ?? response?.content
      ?? response?.Content
      ?? response;
  }

  private toPositiveInt(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
  }

  private toBoolean(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return fallback;
  }
}
