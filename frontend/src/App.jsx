import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import Home from "./pages/Home.jsx";
import Problemset from "./pages/Problemset.jsx";
import Problem from "./pages/Problem.jsx";
import ComingSoon from "./pages/ComingSoon.jsx";
import NotFound from "./pages/NotFound.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="problemset" element={<Problemset />} />
        <Route path="problems/:code" element={<Problem />} />

        {/* Module 2 */}
        <Route path="submit" element={<ComingSoon title="Submit" module={2} />} />
        <Route path="submit/:code" element={<ComingSoon title="Submit" module={2} />} />
        <Route path="status" element={<ComingSoon title="Status" module={2} />} />
        <Route path="submissions/:id" element={<ComingSoon title="Submission" module={2} />} />

        {/* Module 3 */}
        <Route path="admin" element={<Navigate to="/admin/me" replace />} />
        <Route path="admin/login" element={<ComingSoon title="Admin login" module={3} />} />
        <Route path="admin/me" element={<ComingSoon title="Admin dashboard" module={3} />} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

