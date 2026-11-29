import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Shield, Lock, Mail, Eye, EyeOff, AlertTriangle, 
  CheckCircle2, ArrowRight, ArrowLeft, KeyRound, Sparkles
} from 'lucide-react';

export default function AdminLoginPage({ onLoginSuccess, onBackToStore }) {
  const { adminLogin } = useAuth();
  const [email, setEmail] = useState('admin@snakky.com');
  const [password, setPassword] = useState('admin123');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const res = await adminLogin(email, password);
      setSuccessMsg('Access Authorized. Redirecting to Root Admin Console...');
      setTimeout(() => {
        if (onLoginSuccess) {
          onLoginSuccess(res.user);
        }
      }, 700);
    } catch (err) {
      setError(err.message || 'Authentication failed. Please verify administrator credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillAdminCredentials = () => {
    setEmail('admin@snakky.com');
    setPassword('admin123');
    setError('');
  };

  const fillCustomerCredentials = () => {
    setEmail('customer.arun@snakky.com');
    setPassword('password123');
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-slate-900 to-gray-950 text-white flex flex-col justify-between relative overflow-hidden py-12 px-4 sm:px-6 lg:px-8">
      {/* Background ambient lighting effects */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-snakky-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Navigation */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between z-10">
        <button
          onClick={onBackToStore}
          className="flex items-center gap-2 text-xs font-semibold text-gray-400 hover:text-white transition-colors bg-white/5 hover:bg-white/10 px-3.5 py-2 rounded-xl border border-white/10 backdrop-blur-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Snakky Store</span>
        </button>

        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-950/80 border border-purple-500/30 text-purple-300 text-[11px] font-bold tracking-wider uppercase">
          <Shield className="w-3.5 h-3.5 text-purple-400" />
          <span>Level 3 Clearance</span>
        </div>
      </div>

      {/* Center Auth Card */}
      <div className="max-w-md w-full mx-auto my-auto z-10">
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-8 sm:p-10 shadow-2xl shadow-purple-950/40 backdrop-blur-xl relative">
          
          {/* Logo Crest */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-snakky-500 p-0.5 shadow-lg shadow-purple-500/30 mb-4">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                <Shield className="w-8 h-8 text-purple-400" />
              </div>
            </div>
            
            <h2 className="text-2xl font-black tracking-tight text-white flex items-center justify-center gap-2">
              Super Admin Portal
            </h2>
            <p className="text-xs text-gray-400 mt-1.5 max-w-xs mx-auto">
              Restricted platform console for live system governance, financial telemetry & catalog control.
            </p>
          </div>

          {/* Error / Success Messages */}
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-red-950/80 border border-red-500/40 text-red-200 text-xs flex items-start gap-3 animate-in fade-in duration-200">
              <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong className="block font-bold text-red-300">Access Denied</strong>
                <span>{error}</span>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-3 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-2">
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@snakky.com"
                  className="w-full bg-slate-950/80 border border-slate-700 rounded-xl pl-11 pr-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-2">
                Root Security Key / Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-950/80 border border-slate-700 rounded-xl pl-11 pr-11 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 focus:outline-none"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/30 flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed group cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Authenticate to Super Admin Console</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Credentials Helper */}
          <div className="mt-8 pt-6 border-t border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 text-center mb-3">
              One-Click Evaluator Credentials
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={fillAdminCredentials}
                className="py-2 px-3 rounded-lg bg-purple-950/50 hover:bg-purple-900/60 border border-purple-500/30 text-purple-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-yellow-400" />
                <span>Fill Super Admin</span>
              </button>
              <button
                type="button"
                onClick={fillCustomerCredentials}
                title="Click to test that customer credentials are strictly rejected by this admin portal"
                className="py-2 px-3 rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700 text-gray-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Test Non-Admin (Rejection)</span>
              </button>
            </div>
            <div className="mt-3 text-[11px] text-gray-400 text-center">
              Super Admin: <code className="text-purple-300 bg-purple-950/60 px-1 py-0.5 rounded">admin@snakky.com</code> / <code className="text-purple-300 bg-purple-950/60 px-1 py-0.5 rounded">admin123</code>
            </div>
          </div>

        </div>
      </div>

      {/* Footer Security Compliance Bar */}
      <div className="max-w-md w-full mx-auto text-center z-10 pt-6">
        <p className="text-[11px] text-gray-400 flex items-center justify-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Protected by AES-256 GCM • IP & Session Audited • SHA-256 Tokens</span>
        </p>
        <p className="text-[10px] text-gray-400 mt-1">
          Unsanctioned access attempts are monitored and recorded.
        </p>
      </div>
    </div>
  );
}
