import { Component } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';

export type AppUpdateDialogResult = 'update' | 'later';

@Component({
  selector: 'wfnews-app-update-dialog',
  templateUrl: './app-update-dialog.component.html',
  styleUrls: ['./app-update-dialog.component.scss'],
})
export class AppUpdateDialogComponent {
  constructor(
    private dialogRef: MatDialogRef<
      AppUpdateDialogComponent,
      AppUpdateDialogResult
    >,
  ) {}

  updateNow(): void {
    this.dialogRef.close('update');
  }

  later(): void {
    this.dialogRef.close('later');
  }
}
