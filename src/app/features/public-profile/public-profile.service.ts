import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** The agency behind an employee. Absent for a private seller. */
export interface PublicAgency {
  /** The public identifier, e.g. "AGY-9M3XK7RP2W". What links to its page. */
  agentCode: string;

  id: number;
  name: string;
  title: string;
  description: string;
  domainName: string;
  domainVerified: boolean;
  logoImage: string;
  coverImage: string;
  profileImage: string;
  colorCode: string;
}

/** One colleague, as the roster draws them. */
export interface PublicTeamMember {
  userName: string;
  fullName: string;
  profileImage: string;
  job: string;
  isPrincipal: boolean;
  liveListings: number;
}

/** One listing on somebody's profile. */
export interface PublicListing {
  id: number;

  /** The public identifier the card links by. Empty falls back to the id. */
  advertCode: string;

  title: string;
  coverImage: string;
  advertType: string;
  propertyType: string;
  price: number;
  maxPrice: number | null;
  suburb: string;
  stateOrProvince: string;
  bedrooms: number | null;
  bathrooms: number | null;
  isFeatured: boolean;

  /** 'Sold' or 'Rented' once the deal is done, empty while it is available. */
  closedAs: string;

  closedOn: string | null;
  createdOn: string;
  daysAdvertised: number;
}

export interface PublicTypeStats {
  propertyType: string;
  count: number;
  closed: number;
  medianPrice: number | null;
  medianDaysAdvertised: number | null;
}

export interface PublicProfileStats {
  liveListings: number;
  totalListed: number;
  sold: number;
  rented: number;
  medianSoldPrice: number | null;
  medianDaysAdvertised: number | null;
  suburbs: string[];
  breakdown: PublicTypeStats[];
}

export interface PublicProfile {
  userName: string;
  fullName: string;
  profileImage: string;
  coverImage: string;
  job: string;
  memberSince: string;

  /**
   * False for a private seller, and the switch the whole page turns on: no
   * branding, no colleagues, no performance figures. Somebody listing their own
   * flat is not an agent and the page must not dress them as one.
   */
  isAgencyMember: boolean;

  roleLabel: string;
  agency: PublicAgency | null;
  team: PublicTeamMember[];
  listings: PublicListing[];
  stats: PublicProfileStats;
}

/**
 * Somebody's public page, as a stranger sees it.
 *
 * One request. The endpoint behind it is anonymous and returns only what its
 * owner published by listing a property - no address, no telephone number, no
 * email. Reaching the person happens on a listing, where there is something to
 * talk about.
 */
@Injectable({ providedIn: 'root' })
export class PublicProfileService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.userUrl}publicProfile/`;

  /**
   * Resolves to null for a handle nobody has, rather than throwing.
   *
   * A profile that is not there is an ordinary outcome of a link somebody
   * pasted, so the page draws its own "no such profile" panel. The header keeps
   * the global 404 redirect out of it: bouncing to the error page would take
   * the address bar with it and lose the handle that was asked for.
   */
  getProfile(userName: string): Observable<PublicProfile | null> {
    const handle = String(userName || '').trim();

    if (!handle) {
      return of(null);
    }

    return this.http
      .get<any>(this.baseUrl + encodeURIComponent(handle), {
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(
        map((response) => this.normalize(this.content(response))),
        catchError(() => of(null))
      );
  }

  private content(response: any): any {
    return response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
  }

  /**
   * Every optional string arrives as a real string and every list as a real
   * list, so the template can ask plain questions of them. A page full of
   * `?.` and `|| ''` is a page that has moved this work into the markup.
   */
  private normalize(raw: any): PublicProfile | null {
    if (!raw) {
      return null;
    }

    const agency = raw.agency ?? raw.Agency;

    return {
      userName: this.text(raw.userName),
      fullName: this.text(raw.fullName) || this.text(raw.userName),
      profileImage: this.text(raw.profileImage),
      coverImage: this.text(raw.coverImage),
      job: this.text(raw.job),
      memberSince: this.text(raw.memberSince),
      isAgencyMember: Boolean(raw.isAgencyMember),
      roleLabel: this.text(raw.roleLabel),

      // The flag decides, not the presence of the object. Registration gives a
      // private seller an agency row too.
      agency: raw.isAgencyMember && agency
        ? {
            agentCode: this.text(agency.agentCode),
            id: Number(agency.id ?? 0),
            name: this.text(agency.name),
            title: this.text(agency.title),
            description: this.text(agency.description),
            domainName: this.text(agency.domainName),
            domainVerified: Boolean(agency.domainVerified),
            logoImage: this.text(agency.logoImage),
            coverImage: this.text(agency.coverImage),
            profileImage: this.text(agency.profileImage),
            colorCode: this.text(agency.colorCode)
          }
        : null,

      team: Array.isArray(raw.team)
        ? raw.team.map((member: any) => ({
            userName: this.text(member?.userName),
            fullName: this.text(member?.fullName) || this.text(member?.userName),
            profileImage: this.text(member?.profileImage),
            job: this.text(member?.job),
            isPrincipal: Boolean(member?.isPrincipal),
            liveListings: Number(member?.liveListings ?? 0)
          }))
        : [],

      listings: Array.isArray(raw.listings)
        ? raw.listings.map((listing: any) => ({
            id: Number(listing?.id ?? 0),
            advertCode: this.text(listing?.advertCode),
            title: this.text(listing?.title),
            coverImage: this.text(listing?.coverImage),
            advertType: this.text(listing?.advertType),
            propertyType: this.text(listing?.propertyType),
            price: Number(listing?.price ?? 0),
            maxPrice: this.nullableNumber(listing?.maxPrice),
            suburb: this.text(listing?.suburb),
            stateOrProvince: this.text(listing?.stateOrProvince),
            bedrooms: this.nullableNumber(listing?.bedrooms),
            bathrooms: this.nullableNumber(listing?.bathrooms),
            isFeatured: Boolean(listing?.isFeatured),
            closedAs: this.text(listing?.closedAs),
            closedOn: listing?.closedOn ? this.text(listing.closedOn) : null,
            createdOn: this.text(listing?.createdOn),
            daysAdvertised: Number(listing?.daysAdvertised ?? 0)
          }))
        : [],

      stats: this.normalizeStats(raw.stats)
    };
  }

  private normalizeStats(raw: any): PublicProfileStats {
    return {
      liveListings: Number(raw?.liveListings ?? 0),
      totalListed: Number(raw?.totalListed ?? 0),
      sold: Number(raw?.sold ?? 0),
      rented: Number(raw?.rented ?? 0),
      medianSoldPrice: this.nullableNumber(raw?.medianSoldPrice),
      medianDaysAdvertised: this.nullableNumber(raw?.medianDaysAdvertised),
      suburbs: Array.isArray(raw?.suburbs) ? raw.suburbs.map((s: any) => this.text(s)).filter(Boolean) : [],
      breakdown: Array.isArray(raw?.breakdown)
        ? raw.breakdown.map((row: any) => ({
            propertyType: this.text(row?.propertyType),
            count: Number(row?.count ?? 0),
            closed: Number(row?.closed ?? 0),
            medianPrice: this.nullableNumber(row?.medianPrice),
            medianDaysAdvertised: this.nullableNumber(row?.medianDaysAdvertised)
          }))
        : []
    };
  }

  private text(value: any): string {
    return String(value ?? '').trim();
  }

  /** Null stays null. Zero is a figure; a missing figure is not zero. */
  private nullableNumber(value: any): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  }
}
