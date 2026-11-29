import { Navigate } from 'react-router-dom';
import { useSession } from '../lib/session.js';
import { Layout } from './Layout.js';

export function ProtectedRoute() {
  const keys = useSession((state) => state.keys);
  return keys ? <Layout /> : <Navigate to="/login" replace />;
}
