import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Permanent: changing it makes Android treat the app as a different one.
  appId: 'app.clothcare.wardrobe',
  appName: 'ClothCare',
  webDir: 'dist',
  // The app's data belongs to https://localhost, Capacitor's default address. Changing that would hide everyone's wardrobe.
};

export default config;
