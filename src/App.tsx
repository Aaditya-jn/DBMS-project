import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Nav } from './components/Nav';
import { Home } from './pages/Home';
import { AuthPage } from './pages/AuthPage';
import { IssueDetail } from './pages/IssueDetail';
import { Report } from './pages/Report';
import { Admin } from './pages/Admin';
import { Account } from './pages/Account';
import { IndiaMapDemo } from './components/3d-globe-demo';

function Protected({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">Opening your neighborhood…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const location = useLocation();
  return (
    <>
      <Nav />
      <AnimatePresence mode="wait">
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.2 }}
        >
          <Routes location={location}>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/signup" element={<AuthPage signup />} />
            <Route
              path="/report"
              element={
                <Protected>
                  <Report />
                </Protected>
              }
            />
            <Route
              path="/issues/:id/edit"
              element={
                <Protected>
                  <Report />
                </Protected>
              }
            />
            <Route path="/issues/:id" element={<IssueDetail />} />
            <Route path="/map" element={<IndiaMapDemo />} />
            <Route
              path="/admin"
              element={
                <Protected admin>
                  <Admin />
                </Protected>
              }
            />
            <Route
              path="/account"
              element={
                <Protected>
                  <Account />
                </Protected>
              }
            />
            <Route path="*" element={<Home />} />
          </Routes>
        </motion.main>
      </AnimatePresence>
      <footer className="site-footer">
        <span>
          CivicFix <span className="footer-dot">●</span>
        </span>
        <span>Local problems. Real progress.</span>
        <span>Report it. Track it. Get it fixed.</span>
      </footer>
    </>
  );
}
