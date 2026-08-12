import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './contexts/AuthContext';
import { SettingsProvider } from './contexts/SettingsContext';
import { AccountProvider } from './contexts/AccountContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Login from './pages/Login';
import CalendarPage from './pages/CalendarPage';
import DayDetail from './pages/DayDetail';
import TradesPage from './pages/TradesPage';
import AnalyticsPage from './pages/AnalyticsPage';
import RulesPage from './pages/RulesPage';
import GoalsPage from './pages/GoalsPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <SettingsProvider>
          <AccountProvider>
            <BrowserRouter>
              <Routes>
                {/* Public marketing site */}
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />

                {/* The app lives under /app, behind auth */}
                <Route
                  path="/app"
                  element={
                    <ProtectedRoute>
                      <Layout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<CalendarPage />} />
                  <Route path="day/:date" element={<DayDetail />} />
                  <Route path="trades" element={<TradesPage />} />
                  <Route path="rules" element={<RulesPage />} />
                  <Route path="goals" element={<GoalsPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>

                {/* Legacy paths from before the landing page existed */}
                <Route path="/trades" element={<Navigate to="/app/trades" replace />} />
                <Route path="/rules" element={<Navigate to="/app/rules" replace />} />
                <Route path="/analytics" element={<Navigate to="/app/analytics" replace />} />
                <Route path="/settings" element={<Navigate to="/app/settings" replace />} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AccountProvider>
        </SettingsProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
