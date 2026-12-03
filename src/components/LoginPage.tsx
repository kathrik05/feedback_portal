import React, { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  Moon,
  Sun,
  UserCheck,
} from 'lucide-react';
import { usePortal } from '../context/portalStore';
import type { UserRole } from '../types/portal';
import { KalviumLogo } from './KalviumLogo';

export function LoginPage() {
  const { login, theme, toggleTheme } = usePortal();

  const [role, setRole] = useState<UserRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotNotice, setForgotNotice] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(role, email);
  };

  return (
    <div
      className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-3"
      style={{ backgroundColor: 'var(--ps-bg-1)', color: 'var(--ps-text-high)' }}
    >
      {/* Top PSDS Skills Gradient Accent Bar */}
      <div
        className="fixed inset-x-0 top-0 h-[3px]"
        style={{ background: 'var(--ps-gradient-skills)' }}
      />

      {/* Theme Toggle in Top-Right */}
      <div className="fixed right-4 top-4">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="ps-btn-secondary h-8 px-3 text-xs"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </div>

      <div className="w-full max-w-[420px] animate-fade-in">
        <div className="mb-3.5 flex justify-center">
          <KalviumLogo />
        </div>

        {/* Main PSDS Auth Card */}
        <div className="ps-surface p-5 sm:p-6">
          <div>
            <h1 className="text-[24px] font-semibold leading-8">Sign in</h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--ps-text-low)' }}>
              Continue to Kalvium.
            </p>
          </div>

          {/* PSDS View Toggle: Student | Mentor */}
          <div className="mt-4 flex justify-center">
            <div className="ps-view-toggle w-full" role="tablist" aria-label="Select role">
              <button
                type="button"
                role="tab"
                aria-selected={role === 'student'}
                onClick={() => {
                  setRole('student');
                  setForgotNotice(false);
                }}
                className="ps-view-toggle-opt flex-1"
              >
                <GraduationCap className="h-4 w-4" />
                Student
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={role === 'mentor'}
                onClick={() => {
                  setRole('mentor');
                  setForgotNotice(false);
                }}
                className="ps-view-toggle-opt flex-1"
              >
                <UserCheck className="h-4 w-4" />
                Mentor
              </button>
            </div>
          </div>

          {/* PSDS Form Controls */}
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--ps-text-high)' }}
              >
                {role === 'student' ? 'Student Email or ID' : 'Mentor Email'}
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--ps-text-muted)' }}
                />
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    role === 'student' ? 'student@kalvium.community' : 'mentor@kalvium.com'
                  }
                  className="ps-input h-10 pl-9 pr-3"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--ps-text-high)' }}
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--ps-text-muted)' }}
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="ps-input h-10 pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="ps-btn-flat absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 p-0"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label
                className="flex cursor-pointer items-center gap-2 text-xs select-none"
                style={{ color: 'var(--ps-text-low)' }}
              >
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded-[2px] accent-[#0074ab]"
                />
                Remember me
              </label>

              <button
                type="button"
                onClick={() => setForgotNotice((prev) => !prev)}
                className="text-xs font-semibold hover:underline"
                style={{ color: 'var(--ps-action-text)' }}
              >
                Forgot password?
              </button>
            </div>

            {forgotNotice && (
              <div
                className="rounded-[2px] px-3 py-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--ps-badge-blue-bg)',
                  border: '1px solid var(--ps-badge-blue-border)',
                  color: 'var(--ps-badge-blue-text)',
                }}
              >
                Prototype mode: leave credentials empty and click Sign in directly.
              </div>
            )}

            <button type="submit" className="ps-btn-primary mt-2 h-10 w-full px-4 text-sm">
              Sign in as {role === 'student' ? 'Student' : 'Mentor'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p
            className="mt-4 pt-3 text-center text-xs"
            style={{
              borderTop: '1px solid var(--ps-border-low)',
              color: 'var(--ps-text-muted)',
            }}
          >
            Prototype access: credentials can stay empty for both roles.
          </p>
        </div>
      </div>
    </div>
  );
}
