import {
  Directive,
  Inject,
  Input,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthLoginService } from '../../../features/auth/auth.service';

@Directive({
  selector: '[appHasRole]',
  standalone: true
})
export class HasRoleDirective implements OnInit, OnDestroy {
  private allowedRoles: string[] = [];
  private hasView = false;
  private updateCounter = 0;

  @Input() set appHasRole(roles: string[] | string) {
    this.allowedRoles = this.normalizeRoles(roles);
    this.updateView();
  }

  constructor(
    private templateRef: TemplateRef<any>,
    private viewContainer: ViewContainerRef,
    private authService: AuthLoginService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  ngOnInit() {
    this.updateView();
  }

  private normalizeRoles(value: unknown): string[] {
    const roles: string[] = [];

    const collect = (item: unknown) => {
      if (item == null) return;

      if (Array.isArray(item)) {
        item.forEach(collect);
        return;
      }

      if (typeof item === 'string' || typeof item === 'number') {
        String(item)
          .split(',')
          .map((role) => role.trim().toLowerCase())
          .filter(Boolean)
          .forEach((role) => roles.push(role));
        return;
      }

      if (typeof item === 'object') {
        const roleObject = item as Record<string, unknown>;
        collect(roleObject['role']);
        collect(roleObject['roles']);
        collect(roleObject['Role']);
        collect(roleObject['Roles']);
        collect(roleObject['name']);
      }
    };

    collect(value);
    return [...new Set(roles)];
  }

  private getRolesFromLoginPayload(): string[] {
    if (!isPlatformBrowser(this.platformId)) {
      return [];
    }

    try {
      const authUserRaw = localStorage.getItem('authUser');
      if (!authUserRaw) {
        return [];
      }

      const authUser = JSON.parse(authUserRaw) as Record<string, unknown>;
      const userRoles = this.normalizeRoles(authUser['userRoles']);
      if (userRoles.length > 0) {
        return userRoles;
      }

      return this.normalizeRoles([
        authUser['roles'],
        authUser['Roles'],
      ]);
    } catch {
      return [];
    }
  }

  private hasRoleLocally(): boolean {
    if (!this.allowedRoles.length) {
      return false;
    }

    const currentRoles = this.normalizeRoles([
      this.authService.getRoles(),
      this.getRolesFromLoginPayload(),
    ]);

    return this.allowedRoles.some((allowedRole) =>
      currentRoles.includes(allowedRole)
    );
  }

  private async updateView() {
    const currentUpdate = ++this.updateCounter;

    let shouldShow = this.hasRoleLocally();
    if (!shouldShow && this.allowedRoles.length) {
      shouldShow = await this.authService.isRoleMatch(this.allowedRoles);
    }

    if (currentUpdate !== this.updateCounter) {
      return;
    }

    if (shouldShow && !this.hasView) {
      this.viewContainer.createEmbeddedView(this.templateRef);
      this.hasView = true;
      return;
    }

    if (!shouldShow && this.hasView) {
      this.viewContainer.clear();
      this.hasView = false;
    }
  }

  ngOnDestroy() {
    this.viewContainer.clear();
    this.hasView = false;
  }
}