import { Redirect } from 'expo-router';
import { useApp } from '../lib/app-context';

export default function Index() {
  const { session, loading } = useApp();
  if (loading) return null;
  return <Redirect href={session ? '/(app)/tasks' : '/auth'} />;
}
