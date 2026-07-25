import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kr1da.planner',
  appName: 'UPSC',
  webDir: 'dist',
  backgroundColor: '#060808',
  ios: {
    contentInset: 'never',
    backgroundColor: '#060808',
  },
  plugins: {
    LocalNotifications: {
      // Suppress in-foreground delivery of the phase-end notification — the
      // app is visibly flipping phases itself and plays its own chime; the
      // notification's sound is for the locked/background case only.
      presentationOptions: [],
    },
  },
};

export default config;
