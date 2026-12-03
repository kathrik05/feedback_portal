import { PortalProvider } from './context/PortalContext';
import { usePortal } from './context/portalStore';
import { LoginPage } from './components/LoginPage';
import { TopBar } from './components/TopBar';
import { ToastContainer } from './components/ToastContainer';
import { StudentDashboard } from './components/student/StudentDashboard';
import { MentorDashboard } from './components/mentor/MentorDashboard';

function PortalRouter() {
  const { user } = usePortal();

  if (!user) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  return (
    <div
      className="ps-app-shell"
      style={{ backgroundColor: 'var(--ps-bg-1)', color: 'var(--ps-text-high)' }}
    >
      <TopBar />
      <main className="ps-app-main px-3 py-2.5 sm:px-5 sm:py-3">
        {user.role === 'student' ? <StudentDashboard /> : <MentorDashboard />}
      </main>
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <PortalProvider>
      <PortalRouter />
    </PortalProvider>
  );
}
