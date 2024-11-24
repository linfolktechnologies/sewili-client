import { CommonModule } from '@angular/common';
import { Component, OnInit, VERSION } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';




import PropertyData from '../../data/property.json'
@Component({
  selector: 'app-property-detail',
  standalone: true,
  imports: [CommonModule,RouterLink,SidebarComponent,TopbarComponent,FooterComponent],
  templateUrl: './property-detail.component.html',
  styleUrl: './property-detail.component.scss'
  
})
export class PropertyDetailComponent {
  constructor(private route:ActivatedRoute){}

  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }
 
  propertyData = PropertyData
  nftId:any ;
  data:any ;

  ngOnInit(): void {

    this.nftId = this.route.snapshot.params['id'];
    this.data = this.propertyData.find(x => x.id === parseInt(this.nftId));
    
  }
  name = "Angular " + VERSION.major;
  settings = {
    counter: true,
    download: false
  };
  
 
}
