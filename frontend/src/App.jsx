import { Navigate, Route, Routes } from "react-router-dom";

import { useAuth } from "./context/AuthContext";
import WorkspaceApp from "./WorkspaceApp";

import Login from "./pages/auth/Login";
import Signup from "./pages/auth/Signup";
import VerifyEmail from "./pages/auth/VerifyEmail";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";
import PolicyPage from "./pages/PolicyPage";
import ProtectedRoute from "./components/ProtectedRoute";

function GuestRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) return <div className="min-h-screen bg-[#050b09] flex items-center justify-center text-emerald-400">Checking session…</div>;

  return isAuthenticated
    ? <Navigate to="/dashboard" replace />
    : children;
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <GuestRoute>
            <Login />
          </GuestRoute>
        }
      />

      <Route
        path="/signup"
        element={
          <GuestRoute>
            <Signup />
          </GuestRoute>
        }
      />

      <Route
        path="/verify-email"
        element={<VerifyEmail />}
      />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/terms" element={<PolicyPage kind="terms" />} />
      <Route path="/privacy" element={<PolicyPage kind="privacy" />} />

      <Route element={<ProtectedRoute />}>
        <Route
          path="/dashboard"
          element={<WorkspaceApp />}
        />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
