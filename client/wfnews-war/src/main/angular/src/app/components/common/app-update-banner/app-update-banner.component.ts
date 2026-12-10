import { Component, EventEmitter, Output } from '@angular/core';

@Component({
  selector: 'wfnews-app-update-banner',
  templateUrl: './app-update-banner.component.html',
  styleUrls: ['./app-update-banner.component.scss'],
})
export class AppUpdateBannerComponent {
  @Output() updateClicked = new EventEmitter<void>();

  onUpdateClick(): void {
    this.updateClicked.emit();
  }
}
