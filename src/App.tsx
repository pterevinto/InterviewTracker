import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { SettingsProvider } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { InterviewsPage } from './pages/InterviewsPage';
import { LiveInterviewPage } from './pages/LiveInterviewPage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { ReportPage } from './pages/ReportPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <ToastProvider>
      <SettingsProvider>
        <AppLayout>
          <Routes>
            <Route path="/" element={<InterviewsPage />} />
            <Route path="/interviews/:id" element={<LiveInterviewPage />} />
            <Route path="/interviews/:id/report" element={<ReportPage />} />
            <Route path="/questions" element={<QuestionBankPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </AppLayout>
      </SettingsProvider>
    </ToastProvider>
  );
}
