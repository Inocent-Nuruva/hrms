import { MyAttendanceScreen } from '../../../screens/MyAttendanceScreen';
import { useAuth } from '../../../hooks/useAuth';

export default function AttendanceHistoryPage() {
  const auth = useAuth();
  return <MyAttendanceScreen auth={auth} />;
}
