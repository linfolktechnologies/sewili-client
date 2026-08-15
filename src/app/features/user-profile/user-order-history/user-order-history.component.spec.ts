import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { UserOrderHistoryComponent } from './user-order-history.component';
import { PaymentService } from '../../../shared/services/payment.service';

describe('UserOrderHistoryComponent', () => {
  let component: UserOrderHistoryComponent;
  let fixture: ComponentFixture<UserOrderHistoryComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserOrderHistoryComponent],
      providers: [{
        provide: PaymentService,
        useValue: {
          getMyOrders: () => of([])
        }
      }]
    }).compileComponents();

    fixture = TestBed.createComponent(UserOrderHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
