import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Route,
  RouterProvider,
} from "react-router-dom";

import Navbar from "./components/Navbar";
import AppLayout from "./layouts/AppLayout";
import ProtectedRoute from "./routes/ProtectedRoute";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import VerifyEmail from "./pages/VerifyEmail";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Applications from "./pages/Applications";
import ResumeBuilder from "./pages/ResumeBuilder";
import ResumeAnalyzer from "./pages/ResumeAnalyzer";
import JobMatcher from "./pages/JobMatcher";
import AICareer from "./pages/AICareer";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import ComingSoon from "./pages/ComingSoon";

const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      {/* Public Routes */}
      <Route
        path="/"
        element={
          <>
            <Navbar />
            <Landing />
          </>
        }
      />

      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Authenticated Workspace Routes */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/applications" element={<Applications />} />

        {/* Resume Studio */}
        <Route path="/resume-builder" element={<ResumeBuilder />} />
        <Route path="/resume-analyzer" element={<ResumeAnalyzer />} />
        <Route
          path="/resume"
          element={<Navigate to="/resume-analyzer" replace />}
        />
        <Route path="/job-matcher" element={<JobMatcher />} />

        {/* Career Intelligence */}
        <Route path="/ai-career" element={<AICareer />} />
        <Route
          path="/skill-gap"
          element={
            <ComingSoon
              title="Skill Gap Analysis"
              section="Career Intelligence"
              description="Role-targeted skill gap analysis and learning roadmaps are scheduled for an upcoming phase."
            />
          }
        />
        <Route
          path="/career-journey"
          element={
            <ComingSoon
              title="Career Journey"
              section="Career Intelligence"
              description="Visual career timeline, milestones, and progress analytics are scheduled for an upcoming phase."
            />
          }
        />

        {/* Account */}
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </>
  )
);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
