import React, { useState } from 'react';
import { X, Mail, Lock, User, Phone, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export default function AuthModal({ isOpen, onClose, initialTab = 'login' }) {
  const { login, register, switchDemoRole } = useAuth();
  const [tab, setTab] = useState(initialTab); // 'login', 'register', 'forgot', 'otp'
  const [role, setRole] = useState('customer'); // 'customer', 'restaurant', 'delivery', 'admin'

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    otp: '',
    newPassword: ''
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (tab === 'login') {
        await login(formData.email, formData.password);
        onClose();
      } else if (tab === 'register') {
        await register({
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          password: formData.password,
          role
        });
        onClose();
      } else if (tab === 'forgot') {
        const res = await api.forgotPassword(formData.email);
        setSuccess(`OTP code sent: ${res.mockOtp}`);
        setFormData(prev => ({ ...prev, otp: res.mockOtp }));
        setTab('otp');
      } else if (tab === 'otp') {
        await api.verifyOtp({
          email: formData.email,
          otp: formData.otp,
          newPassword: formData.newPassword
        });
        setSuccess('Password updated successfully! Please log in.');
        setTimeout(() => setTab('login'), 1200);
      }
    } catch (err) {
      setError(err.message || 'Operation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (roleName) => {
    setLoading(true);
    try {
      await switchDemoRole(roleName);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border border-gray-100 flex flex-col">
        
        {/* Banner */}
        <div className="bg-gradient-to-r from-snakky-600 via-snakky-500 to-amber-500 p-6 text-white relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 mb-2">
            <span className="text-2xl font-black">SNAKKY</span>
            <span className="bg-white/20 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
              Auth
            </span>
          </div>
          <h2 className="text-xl font-black">
            {tab === 'login' && 'Welcome Back! 👋'}
            {tab === 'register' && 'Create Your Snakky Account 🍕'}
            {tab === 'forgot' && 'Reset Your Password 🔐'}
            {tab === 'otp' && 'Verify OTP Code 📲'}
          </h2>
          <p className="text-xs text-white/80 mt-1">
            Cravings delivered to your doorstep in minutes.
          </p>
        </div>

        {/* Quick Demo Impersonators */}
        <div className="bg-gray-50 border-b border-gray-100 px-5 py-3">
          <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-snakky-500" />
            1-Click Demo Login
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleQuickDemo('customer')}
              className="text-left text-xs p-2 rounded-xl bg-white border border-gray-200 hover:border-snakky-400 hover:shadow-sm transition-all"
            >
              <div className="font-bold text-gray-800">Arun Kumar</div>
              <div className="text-[10px] text-gray-400">Customer</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemo('restaurant')}
              className="text-left text-xs p-2 rounded-xl bg-white border border-gray-200 hover:border-snakky-400 hover:shadow-sm transition-all"
            >
              <div className="font-bold text-gray-800">Meghana Biryani</div>
              <div className="text-[10px] text-gray-400">Restaurant Owner</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemo('delivery')}
              className="text-left text-xs p-2 rounded-xl bg-white border border-gray-200 hover:border-snakky-400 hover:shadow-sm transition-all"
            >
              <div className="font-bold text-gray-800">Rahul Sharma</div>
              <div className="text-[10px] text-gray-400">Delivery Partner</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemo('admin')}
              className="text-left text-xs p-2 rounded-xl bg-purple-50 border border-purple-200 hover:border-purple-400 hover:shadow-sm transition-all"
            >
              <div className="font-bold text-purple-900">Admin</div>
              <div className="text-[10px] text-purple-500">Super Admin</div>
            </button>
          </div>
        </div>

        {/* Tab switchers */}
        <div className="flex border-b border-gray-100 px-6 pt-2">
          <button
            onClick={() => { setTab('login'); setError(''); setSuccess(''); }}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all ${
              tab === 'login' ? 'border-snakky-500 text-snakky-600' : 'border-transparent text-gray-400 hover:text-gray-700'
            }`}
          >
            Sign In
          </button>
          <button
            onClick={() => { setTab('register'); setError(''); setSuccess(''); }}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all ${
              tab === 'register' ? 'border-snakky-500 text-snakky-600' : 'border-transparent text-gray-400 hover:text-gray-700'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-600 text-xs font-medium border border-red-100">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-100">
              {success}
            </div>
          )}

          {tab === 'register' && (
            <>
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Rahul Verma"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Account Role</label>
                <select
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500 font-semibold"
                >
                  <option value="customer">Customer (Food Ordering)</option>
                  <option value="restaurant">Restaurant Owner (Menu & Orders)</option>
                  <option value="delivery">Delivery Partner (Rider & Fleet)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Phone Number</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 9876543210"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                  />
                </div>
              </div>
            </>
          )}

          {(tab === 'login' || tab === 'register' || tab === 'forgot') && (
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  placeholder="name@domain.com"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                />
              </div>
            </div>
          )}

          {(tab === 'login' || tab === 'register') && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-gray-700">Password</label>
                {tab === 'login' && (
                  <button
                    type="button"
                    onClick={() => { setTab('forgot'); setError(''); }}
                    className="text-[11px] font-semibold text-snakky-600 hover:underline"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                />
              </div>
            </div>
          )}

          {tab === 'otp' && (
            <>
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">6-Digit OTP</label>
                <input
                  type="text"
                  required
                  value={formData.otp}
                  onChange={e => setFormData({ ...formData, otp: e.target.value })}
                  placeholder="482910"
                  className="w-full px-3 py-2 text-xs text-center font-mono tracking-widest text-lg bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={formData.newPassword}
                  onChange={e => setFormData({ ...formData, newPassword: e.target.value })}
                  placeholder="Enter new password"
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-snakky-600 to-snakky-500 hover:from-snakky-700 hover:to-snakky-600 text-white font-extrabold text-xs tracking-wider uppercase shadow-md shadow-snakky-500/25 flex items-center justify-center gap-1.5 transition-all"
          >
            {loading ? (
              <span>Please wait...</span>
            ) : (
              <>
                <span>
                  {tab === 'login' && 'Sign In'}
                  {tab === 'register' && 'Create Account'}
                  {tab === 'forgot' && 'Send Reset Code'}
                  {tab === 'otp' && 'Verify & Update'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </form>

      </div>
    </div>
  );
}
