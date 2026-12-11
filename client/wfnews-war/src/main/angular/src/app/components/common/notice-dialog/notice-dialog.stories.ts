import { CommonModule } from '@angular/common';
import { WfnewsButtonComponent } from '@app/components/common/wfnews-button/wfnews-button.component';
import { Meta, StoryObj, moduleMetadata } from '@storybook/angular';
import { NoticeDialogComponent } from './notice-dialog.component';

interface NoticeDialogStoryArgs {
  title: string;
  icon?: string;
  role?: 'dialog' | 'alertdialog';
  leadMessage?: string;
  messages?: string[];
  listHeading?: string;
  listItems?: string[];
  primaryLabel?: string;
  primaryIconPath?: string;
  secondaryLabel?: string;
}

const meta: Meta<NoticeDialogStoryArgs> = {
  title: 'Dialogs/NoticeDialog',
  tags: ['autodocs'],
  decorators: [
    moduleMetadata({
      declarations: [NoticeDialogComponent, WfnewsButtonComponent],
      imports: [CommonModule],
    }),
  ],
  render: (args) => ({
    props: { data: args },
    template: `
      <div style="width: 80vw; max-width: 400px; background: #fff; border-radius: 4px; box-shadow: 0 11px 15px -7px rgba(0, 0, 0, 0.2), 0 24px 38px 3px rgba(0, 0, 0, 0.14), 0 9px 46px 8px rgba(0, 0, 0, 0.12);">
        <wfnews-notice-dialog
          [title]="data.title"
          [icon]="data.icon"
          [role]="data.role || 'dialog'"
          [primaryLabel]="data.primaryLabel"
          [primaryIconPath]="data.primaryIconPath"
          [secondaryLabel]="data.secondaryLabel">
          <p *ngIf="data.leadMessage" class="lead">{{ data.leadMessage }}</p>
          <p *ngFor="let message of data.messages">{{ message }}</p>
          <ng-container *ngIf="data.listItems?.length">
            <p *ngIf="data.listHeading" class="lead">{{ data.listHeading }}</p>
            <ul class="notice-list">
              <li *ngFor="let item of data.listItems">{{ item }}</li>
            </ul>
          </ng-container>
        </wfnews-notice-dialog>
      </div>
    `,
  }),
};

export default meta;
type Story = StoryObj<NoticeDialogStoryArgs>;

export const appUpdate: Story = {
  args: {
    title: 'App Update Available',
    icon: '/assets/images/svg-icons/custom_warning.svg',
    messages: [
      'A new version of the app is available. Updates help ensure you have access to the latest wildfire information.',
      'Update now for the best experience.',
    ],
    primaryLabel: 'Update Now',
    secondaryLabel: 'Later',
  },
};

export const locationPermissionOff: Story = {
  args: {
    title: 'Location turned off',
    icon: '/assets/images/svg-icons/location-off.svg',
    messages: [
      'Location is needed to show where you are on the map. Turn on location in your device settings to continue.',
    ],
    primaryLabel: 'Open settings',
    secondaryLabel: 'Cancel',
  },
};

export const rofNotDeliveredSingle: Story = {
  args: {
    role: 'alertdialog',
    title: 'Your report was not sent',
    icon: '/assets/images/svg-icons/custom_warning.svg',
    leadMessage: 'A report submitted on this device today at 9:02 AM.',
    messages: [
      'Your device was unable to send this report, this could be due to connectivity issues.',
    ],
    primaryLabel: 'Review report',
    secondaryLabel: 'Close',
  },
};

export const rofNotDeliveredMultiple: Story = {
  args: {
    role: 'alertdialog',
    title: 'Your reports were not sent',
    icon: '/assets/images/svg-icons/custom_warning.svg',
    messages: [
      'Your device was unable to send these reports. Please call to report.',
    ],
    listHeading: 'Submitted on this device:',
    listItems: ['Today at 9:02 AM', 'Yesterday at 3:14 PM'],
    primaryLabel: 'Call to report',
    primaryIconPath: '/assets/images/svg-icons/phone.svg',
    secondaryLabel: 'Close',
  },
};

export const wildfireOut: Story = {
  args: {
    title: 'This wildfire is Out',
    icon: '/assets/images/svg-icons/carbon_crop-growth-gray.svg',
    messages: [
      "The wildfire is extinguished. To find this wildfire on the map, turn on the 'Out Wildfires' map layer.",
    ],
    primaryLabel: 'See full details',
    secondaryLabel: 'Close',
  },
};
