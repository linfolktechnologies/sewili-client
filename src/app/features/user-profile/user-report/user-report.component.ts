import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';

@Component({
  selector: 'app-user-report',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-report.component.html',
  styleUrl: './user-report.component.scss'
})
export class UserReportComponent {
  kpiCards = [
    { label: 'Monthly Revenue', value: 'LKR 12.8M', change: '+14.2%', icon: 'mdi-cash-multiple' },
    { label: 'Qualified Leads', value: '287', change: '+9.1%', icon: 'mdi-account-group-outline' },
    { label: 'Total Ad Views', value: '96,340', change: '+18.6%', icon: 'mdi-eye-outline' },
    { label: 'Conversion Rate', value: '6.4%', change: '+1.2%', icon: 'mdi-chart-arc' },
  ];

  marketGraph = [42, 48, 46, 55, 59, 63, 68, 66, 72, 78, 75, 84];

  personalSales = [
    { month: 'Jan', value: 8 },
    { month: 'Feb', value: 12 },
    { month: 'Mar', value: 10 },
    { month: 'Apr', value: 16 },
    { month: 'May', value: 19 },
    { month: 'Jun', value: 14 },
  ];

  adPerformance = [
    { title: 'Luxury Villa in Colombo 7', impressions: 16400, inquiries: 187, ctr: '1.14%', quality: 'High' },
    { title: 'Modern Apartment in Nawala', impressions: 12620, inquiries: 142, ctr: '1.12%', quality: 'High' },
    { title: 'Commercial Office Space', impressions: 9800, inquiries: 71, ctr: '0.72%', quality: 'Medium' },
  ];

  getMarketPointPath(): string {
    if (!this.marketGraph.length) return '';
    const max = Math.max(...this.marketGraph);
    const min = Math.min(...this.marketGraph);
    const spread = Math.max(max - min, 1);

    return this.marketGraph
      .map((value, index) => {
        const x = (index / (this.marketGraph.length - 1)) * 100;
        const y = 100 - ((value - min) / spread) * 100;
        return `${x},${y}`;
      })
      .join(' ');
  }

  getSalesBarHeight(value: number): number {
    const max = Math.max(...this.personalSales.map(i => i.value));
    return Math.round((value / Math.max(max, 1)) * 100);
  }

}
