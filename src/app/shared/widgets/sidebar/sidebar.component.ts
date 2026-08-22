import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  OnInit,
  ElementRef,
  ViewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import SimpleBar from 'simplebar';
import * as feather from 'feather-icons';
import { SHARED_IMPORTS } from '../../imports/shared-standalone-imports';
import { TopbarComponent } from '../topbar/topbar.component';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, ...SHARED_IMPORTS, TranslatePipe],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit, AfterViewInit {
  activeManu: string = '';
  manuOpen: string = '';

  constructor(private router: Router) {}
  @ViewChild('simplebar', { static: false }) simplebarRef!: ElementRef;

  ngAfterViewInit() {
    feather.replace();
    new SimpleBar(this.simplebarRef.nativeElement);
  }

  ngOnInit(): void {
    this.activeManu = this.router.url;
    window.scrollTo(0, 0);
    this.manuOpen = this.activeManu;
  }

  manu: boolean = true;

  subManu(item: any) {
    this.manu = !this.manu;
    this.manuOpen = item;
  }
}
