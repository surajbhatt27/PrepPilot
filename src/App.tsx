import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom"
import Home from "./pages/Home"
import Navbar from "./components/layout/Navbar"
import { Spinner } from "./components/ui/Spinner"
import AuthProvider, { useAuth } from './context/AuthContext';
import { X } from "lucide-react";

const Onboarding = lazy(() => import("./pages/Onboarding"));
const Profile = lazy(() => import("./pages/Profile"));
const History = lazy(() => import("./pages/History"));
const Auth = lazy(() => import("./pages/Auth"));
const Account = lazy(() => import("./pages/Account"));
const AuthCallback = lazy(() =>
  import("@neondatabase/neon-js/auth/react").then((m) => ({ default: m.AuthCallback })),
);
const AuthUIProvider = lazy(() => import("./components/auth/AuthUIProvider"));

function AppContent() {
  const { user, dataError, clearDataError } = useAuth();
  const location = useLocation();

  const needsAuthUI = user !== null || location.pathname !== "/";

  const page = (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        {dataError && (
          <div
            role="alert"
            className="fixed top-20 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-red-500/30 bg-card px-4 py-3 text-sm text-red-400 shadow-lg"
          >
            <p className="flex-1">{dataError}</p>
            <button
              type="button"
              onClick={clearDataError}
              aria-label="Dismiss error"
              className="rounded-lg p-0.5 text-muted hover:text-foreground cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <Suspense
          fallback={<Spinner label="Loading..." className="min-h-screen pt-24" />}
        >
          <Routes>
            <Route index element={<Home/>}/>
            <Route path="/onboarding" element={<Onboarding />}/>
            <Route path="/profile" element={<Profile />}/>
            <Route path="/history" element={<History />}/>
            <Route path="/auth/:pathname" element={<Auth />}/>
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/account/:pathname" element={<Account />}/>
          </Routes>
        </Suspense>
      </main>
    </div>
  );

  return needsAuthUI ? (
    <Suspense fallback={<Spinner label="Loading..." className="min-h-screen" />}>
      <AuthUIProvider>{page}</AuthUIProvider>
    </Suspense>
  ) : (
    page
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
