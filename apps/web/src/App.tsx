import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute.js';
import Diary from './pages/Diary.js';
import Journal from './pages/Journal.js';
import Login from './pages/Login.js';
import Recovery from './pages/Recovery.js';
import Register from './pages/Register.js';
import Settings from './pages/Settings.js';
import Trackers from './pages/Trackers.js';
import Capsules from './pages/Capsules.js';
import Collections from './pages/Collections.js';
import Dashboard from './pages/Dashboard.js';
import Data from './pages/Data.js';
import Trash from './pages/Trash.js';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/recovery" element={<Recovery />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/diary" element={<Diary />} />
        <Route path="/journal" element={<Journal />} />
        <Route path="/trackers" element={<Trackers />} />
        <Route path="/capsules" element={<Capsules />} />
        <Route path="/collections" element={<Collections />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/data" element={<Data />} />
        <Route path="/trash" element={<Trash />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
