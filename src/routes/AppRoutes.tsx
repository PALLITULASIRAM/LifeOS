import { Navigate, Route, Routes } from 'react-router-dom';
import LandingPage from '@/pages/LandingPage';
import AuthPage from '@/pages/AuthPage';
import AppLayout from '@/layouts/AppLayout';
import DashboardPage from '@/pages/DashboardPage';
import AssistantPage from '@/pages/AssistantPage';
import PlannerPage from '@/pages/PlannerPage';
import FinancePage from '@/pages/FinancePage';
import BillsPage from '@/pages/BillsPage';
import DocumentsPage from '@/pages/DocumentsPage';
import HabitsPage from '@/pages/HabitsPage';
import GoalsPage from '@/pages/GoalsPage';
import InsightsPage from '@/pages/InsightsPage';
import VaultPage from '@/pages/VaultPage';
import SettingsPage from '@/pages/SettingsPage';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="assistant" element={<AssistantPage />} />
        <Route path="planner" element={<PlannerPage />} />
        <Route path="finance" element={<FinancePage />} />
        <Route path="bills" element={<BillsPage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="habits" element={<HabitsPage />} />
        <Route path="goals" element={<GoalsPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="vault" element={<VaultPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
