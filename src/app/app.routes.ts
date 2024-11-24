import { Routes } from '@angular/router';
import { IndexComponent } from './pages/index/index.component';
import { ExplorePropertyComponent } from './pages/explore-property/explore-property.component';
import { FavoritePropertyComponent } from './pages/favorite-property/favorite-property.component';
import { AddPropertyComponent } from './pages/add-property/add-property.component';
import { ChatComponent } from './pages/chat/chat.component';
import { ProfileComponent } from './pages/user/profile/profile.component';
import { ProfileSettingComponent } from './pages/user/profile-setting/profile-setting.component';
import { BlogComponent } from './pages/blog/blog/blog.component';
import { BlogDetailComponent } from './pages/blog/blog-detail/blog-detail.component';
import { StarterComponent } from './pages/starter/starter.component';
import { FaqsComponent } from './pages/faqs/faqs.component';
import { PricingComponent } from './pages/pricing/pricing.component';
import { ReviewComponent } from './pages/review/review.component';
import { PrivacyComponent } from './pages/privacy/privacy.component';
import { TermsComponent } from './pages/terms/terms.component';
import { LoginComponent } from './pages/auth/login/login.component';
import { SignupComponent } from './pages/auth/signup/signup.component';
import { SignupSuccessComponent } from './pages/auth/signup-success/signup-success.component';
import { ResetPasswordComponent } from './pages/auth/reset-password/reset-password.component';
import { LockScreenComponent } from './pages/auth/lock-screen/lock-screen.component';
import { ComingsoonComponent } from './pages/miscellaneous/comingsoon/comingsoon.component';
import { MaintenanceComponent } from './pages/miscellaneous/maintenance/maintenance.component';
import { ErrorComponent } from './pages/miscellaneous/error/error.component';
import { ThankyouComponent } from './pages/miscellaneous/thankyou/thankyou.component';
import { PropertyDetailComponent } from './pages/property-detail/property-detail.component';

export const routes: Routes = [
    {'path':'', component:IndexComponent},
    {'path':'explore-property', component:ExplorePropertyComponent},
    {'path':'favorite-property', component:FavoritePropertyComponent},
    {'path':'favorite-property', component:FavoritePropertyComponent},
    {'path':'add-property', component:AddPropertyComponent},
    {'path':'chat', component:ChatComponent},
    {'path':'profile', component:ProfileComponent},
    {'path':'profile-setting', component:ProfileSettingComponent},
    {'path':'blog', component:BlogComponent},
    {'path':'blog-detail', component:BlogDetailComponent},
    {'path':'blog-detail/:id', component:BlogDetailComponent},
    {'path':'starter', component:StarterComponent},
    {'path':'faqs', component:FaqsComponent},
    {'path':'pricing', component:PricingComponent},
    {'path':'review', component:ReviewComponent},
    {'path':'privacy', component:PrivacyComponent},
    {'path':'terms', component:TermsComponent},
    {'path':'login', component:LoginComponent},
    {'path':'signup', component:SignupComponent},
    {'path':'signup-success', component:SignupSuccessComponent},
    {'path':'reset-password', component:ResetPasswordComponent},
    {'path':'lock-screen', component:LockScreenComponent},
    {'path':'comingsoon', component:ComingsoonComponent},
    {'path':'maintenance', component:MaintenanceComponent},
    {'path':'error', component:ErrorComponent},
    {'path':'thankyou', component:ThankyouComponent},
    {'path':'property-detail', component:PropertyDetailComponent},
    {'path':'property-detail/:id', component:PropertyDetailComponent},
];
