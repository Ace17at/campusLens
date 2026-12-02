import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Camera,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Search,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const unread = notifData?.unreadCount || 0;

  const navLinkClass = ({ isActive }) =>
    `whitespace-nowrap px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800'
    }`;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Camera className="h-5 w-5" />
            </span>
            <span>CampusLens</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
            <NavLink to="/browse" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-4 w-4" /> Browse
              </span>
            </NavLink>
            {user && (
              <>
                <NavLink to="/dashboard" className={navLinkClass}>
                  Dashboard
                </NavLink>
                <NavLink to="/report/lost" className={navLinkClass}>
                  Report Lost
                </NavLink>
                <NavLink to="/report/found" className={navLinkClass}>
                  Report Found
                </NavLink>
                <NavLink to="/claims" className={navLinkClass}>
                  My Claims
                </NavLink>
                {user.role === 'admin' && (
                  <NavLink to="/admin" className={navLinkClass}>
                    <span className="inline-flex items-center gap-1">
                      <Shield className="h-4 w-4" /> Admin
                    </span>
                  </NavLink>
                )}
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>

          {user ? (
            <>
              <Link
                to="/notifications"
                aria-label="Notifications"
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>

              <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
                <span className="whitespace-nowrap text-sm font-medium text-slate-700 dark:text-slate-200">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-4 w-4" /> Logout
                </button>
              </div>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <PlusCircle className="h-4 w-4" /> Sign up
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-1 lg:hidden dark:border-slate-800 dark:bg-slate-950">
          <NavLink to="/browse" onClick={() => setMenuOpen(false)} className={navLinkClass}>
            Browse &amp; Search
          </NavLink>
          {user ? (
            <>
              <NavLink to="/dashboard" onClick={() => setMenuOpen(false)} className={navLinkClass}>
                Dashboard
              </NavLink>
              <NavLink to="/report/lost" onClick={() => setMenuOpen(false)} className={navLinkClass}>
                Report Lost
              </NavLink>
              <NavLink
                to="/report/found"
                onClick={() => setMenuOpen(false)}
                className={navLinkClass}
              >
                Report Found
              </NavLink>
              <NavLink to="/claims" onClick={() => setMenuOpen(false)} className={navLinkClass}>
                My Claims
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin" onClick={() => setMenuOpen(false)} className={navLinkClass}>
                  Admin
                </NavLink>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleLogout();
                }}
                className="block w-full text-left px-3 py-2 text-sm font-medium text-rose-600"
              >
                Logout ({user.name})
              </button>
            </>
          ) : (
            <div className="flex gap-2 pt-2">
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-center text-sm font-medium dark:border-slate-700"
              >
                Log in
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-center text-sm font-semibold text-white"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
