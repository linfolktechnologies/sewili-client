import {
  Directive,
  Input,
  OnInit,
  TemplateRef,
  ViewContainerRef,
  effect,
  inject,
  signal
} from '@angular/core';
import { PermissionsService } from '../services/permissions.service';

/**
 * Shows a block only when the plan includes a feature.
 *
 *   <div *hasFeature="'PROPERTY_HISTORY'"> ... </div>
 *   <div *hasFeature="'ANALYTICS_DASHBOARD'; else upsell"> ... </div>
 *
 * The sibling of appHasRole, and deliberately a different directive rather than
 * more of it. Roles say who somebody is; features say what they pay for. They
 * are answered by different systems, change at different moments, and mixing
 * them into one directive would mean neither name says what it checks.
 *
 * UI hinting only, like everything on this side. The endpoint refuses on its
 * own; this is what stops the site offering a button whose only reply is a
 * price. The <ng-template #upsell> form is what turns a hidden feature into a
 * visible reason to upgrade, which is the point of drawing it at all.
 */
@Directive({
  selector: '[hasFeature]',
  standalone: true
})
export class HasFeatureDirective implements OnInit {
  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly permissions = inject(PermissionsService);

  private readonly code = signal<string>('');
  private elseTemplate: TemplateRef<unknown> | null = null;
  private shown: 'main' | 'else' | null = null;

  @Input() set hasFeature(code: string) {
    this.code.set(String(code ?? '').trim());
  }

  /** Rendered instead when the plan does not carry it. Usually an upgrade prompt. */
  @Input() set hasFeatureElse(template: TemplateRef<unknown> | null) {
    this.elseTemplate = template ?? null;
    this.render();
  }

  constructor() {
    // The answer arrives after the first paint - the permissions call is in
    // flight while the page draws - so this redraws when it lands rather than
    // deciding once against an empty plan and leaving the feature hidden for
    // somebody who pays for it.
    effect(() => {
      this.code();
      this.permissions.features();
      this.render();
    });
  }

  ngOnInit(): void {
    this.permissions.load().subscribe();
    this.render();
  }

  private render(): void {
    const code = this.code();
    const allowed = code.length > 0 && this.permissions.hasFeature(code);
    const wanted = allowed ? 'main' : this.elseTemplate ? 'else' : null;

    if (wanted === this.shown) {
      return;
    }

    this.viewContainer.clear();
    this.shown = wanted;

    if (wanted === 'main') {
      this.viewContainer.createEmbeddedView(this.templateRef);
      return;
    }

    if (wanted === 'else' && this.elseTemplate) {
      this.viewContainer.createEmbeddedView(this.elseTemplate);
    }
  }
}
