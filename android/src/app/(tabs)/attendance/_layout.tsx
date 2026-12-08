import { Stack } from 'expo-router';

export const unstable_settings = { initialRouteName: 'index' };

export default function AttendanceLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
