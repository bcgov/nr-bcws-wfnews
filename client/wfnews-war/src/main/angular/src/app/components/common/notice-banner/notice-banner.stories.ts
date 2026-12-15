import type { Meta, StoryObj } from '@storybook/angular';
import { PERMISSION_BANNER } from '@app/components/common/permission-dialog/permission.constants';
import { NoticeBannerComponent } from './notice-banner.component';

const meta: Meta<NoticeBannerComponent> = {
  title: 'Banners/NoticeBanner',
  component: NoticeBannerComponent,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<NoticeBannerComponent>;

const push = PERMISSION_BANNER.push;
const location = PERMISSION_BANNER.location;

export const notificationsOff: Story = {
  args: {
    heading: push.heading,
    message: push.message.savedLocations,
    actionLabel: push.action.turnOn,
  },
};

export const notificationsDenied: Story = {
  args: {
    heading: push.heading,
    message: push.message.savedLocations,
    actionLabel: push.action.appSettings,
  },
};

export const locationPrompt: Story = {
  args: {
    heading: location.heading.off,
    message: location.message.reportOfFire,
    actionLabel: location.action.turnOn,
  },
};

// Location fails two ways, and each way needs its own settings page.
export const locationDenied: Story = {
  args: {
    heading: location.heading.off,
    message: location.message.nearestFirst,
    actionLabel: location.action.appSettings,
  },
};

export const locationServicesOff: Story = {
  args: {
    heading: location.heading.off,
    message: location.message.nearestFirst,
    actionLabel: location.action.locationSettings,
  },
};

export const updateRequired: Story = {
  args: {
    role: 'alert',
    heading: 'Update Required',
    message:
      'A newer version of the app is required. Update now for the latest wildfire information.',
    actionLabel: 'Update Now',
  },
};
