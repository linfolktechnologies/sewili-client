import { Routes } from '@angular/router';

/**
 * The agency directory.
 *
 * Anonymous to read. This is where somebody deciding who to list with lands,
 * and a sign-in wall in front of it asks for a commitment before offering a
 * reason - besides which, a directory search engines cannot read is one nobody
 * finds. Writing a review needs an account, which the server enforces; the
 * form checks first only so nobody types four paragraphs to be refused.
 *
 * Reviewing has its own address rather than a dialog, so "review this agency"
 * can be a link in an email after a sale.
 */
export const AGENTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./agent-directory.component').then((m) => m.AgentDirectoryComponent)
  },

  // Before :agentCode, or "review" would be read as an agency code.
  {
    path: ':agentCode/review',
    loadComponent: () =>
      import('./write-review.component').then((m) => m.WriteReviewComponent)
  },
  {
    path: ':agentCode/review/:userName',
    loadComponent: () =>
      import('./write-review.component').then((m) => m.WriteReviewComponent)
  },
  {
    path: ':agentCode',
    loadComponent: () =>
      import('./agent-detail.component').then((m) => m.AgentDetailComponent)
  }
];
