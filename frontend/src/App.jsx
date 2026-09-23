import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import Unauthorized from "./pages/Unauthorized";

import PlayerDashboard from "./pages/player/PlayerDashboard";
import Facilities from "./pages/player/Facilities";
import OwnerDashboard from "./pages/owner/OwnerDashboard";
import AdminDashboard from "./pages/admin/AdminDashboard";

import ProtectedRoute from "./components/ProtectedRoute";
import "./App.css";

function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    <Route path="/" element={<Navigate to="/facilities" replace />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/unauthorized" element={<Unauthorized />} />

                    <Route
                        path="/player"
                        element={
                            <ProtectedRoute allowedRoles={["player"]}>
                                <PlayerDashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/player/facilities"
                        element={
                            <ProtectedRoute allowedRoles={["player"]}>
                                <Facilities />
                            </ProtectedRoute>
                        }
                    />

                    <Route path="/facilities" element={<Facilities />} />

                    <Route
                        path="/owner"
                        element={
                            <ProtectedRoute allowedRoles={["owner"]}>
                                <OwnerDashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/admin"
                        element={
                            <ProtectedRoute allowedRoles={["admin"]}>
                                <AdminDashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route path="*" element={<Navigate to="/facilities" replace />} />
                </Routes>
            </AuthProvider>
        </BrowserRouter>
    );
}

export default App;
