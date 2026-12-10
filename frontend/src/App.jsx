import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";

import FacilityBrowser from "./pages/player/FacilityBrowser";
import FacilityDetails from "./pages/player/FacilityDetails";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import OwnerRegister from "./pages/auth/OwnerRegister";
import OwnerLogin from "./pages/auth/OwnerLogin";
import AdminLogin from "./pages/auth/AdminLogin";

import Unauthorized from "./pages/Unauthorized";

import PlayerDashboard from "./pages/player/PlayerDashboard";
import Facilities from "./pages/player/Facilities";
import CreateReservation from "./pages/player/CreateReservation";

import OwnerDashboard from "./pages/owner/OwnerDashboard";
import FacilitiesManagement from "./pages/owner/FacilitiesManagement";
import OwnerFacilityDetails from "./pages/owner/FacilityDetails";

import AdminDashboard from "./pages/admin/AdminDashboard";
import CourtApproval from "./pages/admin/CourtApproval";

import ProtectedRoute from "./components/ProtectedRoute";

import "./App.css";


function App() {
    return (
        <BrowserRouter>

            <AuthProvider>

                <Routes>

                    {/* ==================================================
                        PUBLIC
                    ================================================== */}

                    <Route
                        path="/"
                        element={
                            <Navigate
                                to="/facilities"
                                replace
                            />
                        }
                    />

                    <Route
                        path="/facilities"
                        element={
                            <FacilityBrowser />
                        }
                    />

                    <Route
                        path="/facilities/:facilityId"
                        element={
                            <FacilityDetails />
                        }
                    />

                    {/* PLAYER AUTH */}

                    <Route
                        path="/login"
                        element={
                            <Login />
                        }
                    />

                    <Route
                        path="/register"
                        element={
                            <Register />
                        }
                    />

                    {/* OWNER AUTH */}

                    <Route
                        path="/owner/login"
                        element={
                            <OwnerLogin />
                        }
                    />

                    <Route
                        path="/admin/login"
                        element={
                            <AdminLogin />
                        }
                    />

                    <Route
                        path="/owner/register"
                        element={
                            <OwnerRegister />
                        }
                    />

                    <Route
                        path="/unauthorized"
                        element={
                            <Unauthorized />
                        }
                    />


                    {/* ==================================================
                        PLAYER
                    ================================================== */}

                    <Route
                        path="/player"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "player"
                                ]}
                            >
                                <PlayerDashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/player/facilities"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "player"
                                ]}
                            >
                                <Facilities />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/player/reservations/create"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "player"
                                ]}
                            >
                                <CreateReservation />
                            </ProtectedRoute>
                        }
                    />


                    {/* ==================================================
                        OWNER
                    ================================================== */}

                    <Route
                        path="/owner"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "owner"
                                ]}
                            >
                                <OwnerDashboard initialSection="overview" />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/owner/reservations"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "owner"
                                ]}
                            >
                                <OwnerDashboard initialSection="reservations" />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/owner/open-play"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "owner"
                                ]}
                            >
                                <OwnerDashboard initialSection="open-play" />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/owner/facilities"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "owner"
                                ]}
                            >
                                <FacilitiesManagement />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/owner/facilities/:facilityId"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "owner"
                                ]}
                            >
                                <OwnerFacilityDetails />
                            </ProtectedRoute>
                        }
                    />


                    {/* ==================================================
                        ADMIN
                    ================================================== */}

                    <Route
                        path="/admin"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "admin"
                                ]}
                            >
                                <AdminDashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/admin/courts/pending"
                        element={
                            <ProtectedRoute
                                allowedRoles={[
                                    "admin"
                                ]}
                            >
                                <CourtApproval />
                            </ProtectedRoute>
                        }
                    />


                    {/* ==================================================
                        FALLBACK
                    ================================================== */}

                    <Route
                        path="*"
                        element={
                            <Navigate
                                to="/facilities"
                                replace
                            />
                        }
                    />

                </Routes>

            </AuthProvider>

        </BrowserRouter>
    );
}


export default App;