import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Shield, Store, Bike, User, Sparkles } from 'lucide-react';

export default function QuickRoleBar({ activeTab, setActiveTab }) {
  const { user, switchDemoRole } = useAuth();

  const roles = [
    { id: 'customer', label: 'Customer', icon: User, color: 'hover:bg-amber-500' },
    { id: 'restaurant', label: 'Restaurant Owner', icon: Store, color: 'hover:bg-orange-500' },
    { id: 'delivery', label: 'Delivery Partner', icon: Bike, color: 'hover:bg-blue-500' },
    { id: 'admin', label: 'Super Admin', icon: Shield, color: 'hover:bg-purple-600' }
  ];

  const handleRoleClick = async (roleId) => {
    await switchDemoRole(roleId);
    if (roleId === 'customer') setActiveTab('home');
    if (roleId === 'restaurant') setActiveTab('restaurant-portal');
    if (roleId === 'delivery') setActiveTab('delivery-portal');
    if (roleId === 'admin') setActiveTab('admin-portal');
  };

  return (
    <div className="bg-gradient-to-r from-gray-900 via-gray-800 to-gray-900 text-white text-xs py-2 px-4 shadow-inner border-b border-gray-700">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span className="font-semibold text-gray-200 uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-yellow-400" />
            Live Demo Multi-Role Simulator:
          </span>
          <span className="text-gray-400 hidden sm:inline">
            Logged in as: <strong className="text-white capitalize">{user?.role || 'Guest'}</strong> ({user?.name || 'Not signed in'})
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-gray-400 hidden md:inline mr-1">Switch persona:</span>
          {roles.map((r) => {
            const Icon = r.icon;
            const isActive = user?.role === r.id;
            return (
              <button
                key={r.id}
                onClick={() => handleRoleClick(r.id)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full font-medium transition-all ${
                  isActive
                    ? 'bg-snakky-500 text-white shadow-md shadow-snakky-500/30 ring-2 ring-snakky-400'
                    : 'bg-gray-800 text-gray-300 hover:text-white border border-gray-700 hover:border-gray-500'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{r.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
