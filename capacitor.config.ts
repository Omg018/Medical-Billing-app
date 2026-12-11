import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.medcare.billing',
  appName: 'MedCare Billing',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;

