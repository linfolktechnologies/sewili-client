import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class GlobalService {
  private loggedIn = new BehaviorSubject(false);
  isUserLoggedIn = this.loggedIn.asObservable();

  private userDetail = new BehaviorSubject(null);
  loggedInUserDetail = this.userDetail.asObservable();

  private userRole = new BehaviorSubject(null);
  loggedInUserRole = this.userRole.asObservable();

  private cartDetail = new BehaviorSubject(null);
  currentCartDetail = this.cartDetail.asObservable();

  private refreshRequested = new Subject<void>();
  refreshRequested$ = this.refreshRequested.asObservable();
  // GetCurrent Value
  // this.shareModuleService.currentSidebarMenu.subscribe(sidebarMenu => {
  //   this.menu = sidebarMenu;
  // });
  triggerRefresh() {
    this.refreshRequested.next();
  }

  setCartDetail(message: any) {
    this.cartDetail.next(message);
  }

  setUserDetail(message: any) {
    this.userDetail.next(message);
  }

  setUserRole(message: any) {
    this.userRole.next(message);
  }

  setIsUserLoggedIn(message: any) {
    this.loggedIn.next(message);
  }
}
