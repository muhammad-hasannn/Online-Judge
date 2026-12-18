import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import Home from "./pages/Home.jsx";
import Problemset from "./pages/Problemset.jsx";
import Problem from "./pages/Problem.jsx";
import Submit from "./pages/Submit.jsx";
import SubmissionResult from "./pages/SubmissionResult.jsx";
import Status from "./pages/Status.jsx";
import AdminLogin from "./pages/AdminLogin.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import NotFound from "./pages/NotFound.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="problemset" element={<Problemset />} />
        <Route path="problems/:code" element={<Problem />} />

        <Route path="submit" element={<Submit />} />
        <Route path="submit/:code" element={<Submit />} />
        <Route path="status" element={<Status />} />
        <Route path="submissions/:id" element={<SubmissionResult />} />

        <Route path="admin" element={<Navigate to="/admin/me" replace />} />
        <Route path="admin/login" element={<AdminLogin />} />
        <Route path="admin/me" element={<AdminDashboard />} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
