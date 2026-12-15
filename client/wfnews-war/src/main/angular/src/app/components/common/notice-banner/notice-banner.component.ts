import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * A notice banner for status messages, warnings, or required actions.
 * The caller owns the wording, role, and action callback.
 */
@Component({
  selector: 'notice-banner',
  templateUrl: './notice-banner.component.html',
  styleUrls: ['./notice-banner.component.scss'],
})
export class NoticeBannerComponent {
  @Input() heading: string;
  @Input() message: string;
  /** Empty when no tap action applies; the banner then shows no button. */
  @Input() actionLabel: string;
  @Input() icon = '/assets/images/svg-icons/custom_warning.svg';
  /** Waiting for an operation: a spinner takes the place of the icon. */
  @Input() busy = false;
  /** Operation succeeded: a green check takes the place of the icon. */
  @Input() success = false;
  @Input() role: 'status' | 'alert' = 'status';

  @Output() action = new EventEmitter<void>();
}
