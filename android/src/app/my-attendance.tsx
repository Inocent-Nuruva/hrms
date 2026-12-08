import { Redirect, useLocalSearchParams } from 'expo-router';

export default function MyAttendancePage() {
  const { date } = useLocalSearchParams<{ date?: string }>();

  return <Redirect href={{ pathname: '/(tabs)/attendance/history', params: { date } }} />;
}
