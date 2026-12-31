import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { DashboardErrorBoundary } from './components/DashboardErrorBoundary';
import { installDashboardErrorCapture } from './services/dashboardRecovery';
import './index.css';

const removeErrorCapture = installDashboardErrorCapture();
if (import.meta.hot) import.meta.hot.dispose(removeErrorCapture);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DashboardErrorBoundary><App /></DashboardErrorBoundary>
  </StrictMode>,
);
