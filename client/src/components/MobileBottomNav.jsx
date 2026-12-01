import React from 'react';
import { Home, Crown, Clock, ShoppingBag, User } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';

export default function MobileBottomNav({ activeTab, setActiveTab, onOpenAuth }) {
  const { totalItemCount } = useCart();
  const { user } = useAuth();

  if (['admin-portal', 'admin-login'].includes(activeTab)) return null;

  const items = [
    { id: 'home', label: 'Explore', icon: Home },
    { id: 'gold', label: 'Gold', icon: Crown },
    { id: 'orders', label: 'Orders', icon: Clock, requiresAuth: true },
    { id: 'cart', label: 'Cart', icon: ShoppingBag, badge: totalItemCount },
    { id: 'profile', label: user ? 'Account' : 'Sign In', icon: User, requiresAuth: true }
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 px-2 py-1.5 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => {
              if (item.requiresAuth && !user) {
                onOpenAuth();
              } else {
                setActiveTab(item.id);
              }
            }}
            className={`relative flex flex-col items-center justify-center px-3 py-1 rounded-xl transition-colors ${
              isActive ? 'text-snakky-600' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Icon className={`w-5 h-5 ${item.id === 'gold' && isActive ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span className="text-[10px] font-bold mt-0.5">{item.label}</span>
            {item.badge > 0 && (
              <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 bg-snakky-600 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
