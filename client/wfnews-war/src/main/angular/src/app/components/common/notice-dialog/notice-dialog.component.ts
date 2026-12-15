import {
  Component,
  EventEmitter,
  Input,
  Output,
  ViewEncapsulation,
} from '@angular/core';

export const noticeDialogConfig = {
  autoFocus: false,
  width: '80vw',
  maxWidth: '400px',
};

/**
 * Shared notice dialog layout shell. Callers project the message body with
 * `<ng-content>` and provide titles, optional icon, and button actions.
 */
@Component({
  selector: 'wfnews-notice-dialog',
  templateUrl: './notice-dialog.component.html',
  styleUrls: ['./notice-dialog.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class NoticeDialogComponent {
  private static nextId = 0;
  readonly titleId = `wfnews-notice-dialog-title-${++NoticeDialogComponent.nextId}`;

  @Input() title: string;
  @Input() icon?: string;
  @Input() role: 'dialog' | 'alertdialog' = 'dialog';
  @Input() primaryLabel?: string;
  @Input() primaryIconPath?: string;
  @Input() primaryDisabled = false;
  @Input() secondaryLabel?: string;

  @Output() primaryClick = new EventEmitter<void>();
  @Output() secondaryClick = new EventEmitter<void>();
}
