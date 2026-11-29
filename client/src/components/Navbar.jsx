import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { 
  Search, MapPin, ShoppingBag, User, LogOut, ChevronDown, 
  Store, Bike, Shield, Heart, Clock, Bell, Menu, X
} from 'lucide-react';

export default function Navbar({ activeTab, setActiveTab, onOpenAuth, onSearch }) {
  const { user, logout } = useAuth();
  const { totalItemCount } = useCart();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchVal, setSearchVal] = useState('');
  const [selectedCity, setSelectedCity] = useState('Indiranagar, Bangalore');

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchVal(val);
    if (onSearch) onSearch(val);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20 gap-4">
          
          {/* Logo & Location */}
          <div className="flex items-center gap-6">
            <button 
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2.5 text-left group focus:outline-none"
            >
              {/* Custom Snakky SVG Logo */}
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-snakky-600 via-snakky-500 to-amber-500 p-0.5 shadow-lg shadow-snakky-500/25 group-hover:scale-105 transition-transform">
                <div className="w-full h-full bg-white rounded-[14px] flex items-center justify-center">
                  <span className="text-2xl font-black bg-gradient-to-br from-snakky-600 to-snakky-500 bg-clip-text text-transparent">
                    S
                  </span>
                </div>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1">
                  <span className="text-2xl font-black tracking-tight bg-gradient-to-r from-snakky-600 via-snakky-500 to-amber-500 bg-clip-text text-transparent">
                    SNAKKY
                  </span>
                  <span className="bg-snakky-100 text-snakky-600 text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">
                    DELIVERY
                  </span>
                </div>
                <span className="text-[10px] text-gray-500 font-medium tracking-tight -mt-1 hidden sm:block">
                  Cravings Delivered to Your Doorstep
                </span>
              </div>
            </button>

            {/* Location Selector */}
            <div className="hidden lg:flex items-center gap-2 text-sm text-gray-700 bg-gray-50 hover:bg-gray-100 px-3 py-2 rounded-xl border border-gray-200/60 cursor-pointer transition-colors">
              <MapPin className="w-4 h-4 text-snakky-500 flex-shrink-0" />
              <div className="flex flex-col text-left">
                <span className="text-xs text-gray-400 font-medium leading-none">Deliver to</span>
                <span className="font-semibold text-gray-800 text-xs truncate max-w-[150px]">
                  {selectedCity}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchVal}
                onChange={handleSearchChange}
                placeholder="Search for restaurants, biryani, pizza or burgers..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-full text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500 transition-all"
              />
            </div>
          </div>

          {/* Right Navigation & Actions */}
          <div className="flex items-center gap-3">
            {/* Portals Switcher Links */}
            <div className="hidden xl:flex items-center gap-1 mr-2 text-xs font-semibold">
              <button
                onClick={() => setActiveTab('home')}
                className={`px-3 py-2 rounded-lg transition-colors ${
                  activeTab === 'home' || activeTab === 'restaurant-view'
                    ? 'text-snakky-600 bg-snakky-50 font-bold'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Food Order
              </button>
              {user?.role === 'restaurant' && (
                <button
                  onClick={() => setActiveTab('restaurant-portal')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors ${
                    activeTab === 'restaurant-portal'
                      ? 'text-snakky-600 bg-snakky-50 font-bold'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  Restaurant Portal
                </button>
              )}
              {user?.role === 'delivery' && (
                <button
                  onClick={() => setActiveTab('delivery-portal')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors ${
                    activeTab === 'delivery-portal'
                      ? 'text-snakky-600 bg-snakky-50 font-bold'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Bike className="w-3.5 h-3.5" />
                  Delivery Portal
                </button>
              )}
              {user?.role === 'admin' ? (
                <button
                  onClick={() => setActiveTab('admin-portal')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition-colors ${
                    activeTab === 'admin-portal'
                      ? 'text-purple-600 bg-purple-50 font-bold'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Super Admin
                </button>
              ) : (
                <button
                  onClick={() => setActiveTab('admin-login')}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-500 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                  title="Super Admin Dedicated Login"
                >
                  <Shield className="w-3.5 h-3.5 text-purple-600" />
                  <span>Admin Login</span>
                </button>
              )}
            </div>

            {/* Cart Button */}
            <button
              onClick={() => setActiveTab('cart')}
              className={`relative flex items-center gap-2 px-4 py-2.5 rounded-full font-bold text-sm transition-all ${
                totalItemCount > 0
                  ? 'bg-snakky-500 hover:bg-snakky-600 text-white shadow-lg shadow-snakky-500/30 scale-105'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Cart</span>
              {totalItemCount > 0 && (
                <span className="bg-white text-snakky-600 text-xs px-2 py-0.5 rounded-full font-extrabold shadow-sm">
                  {totalItemCount}
                </span>
              )}
            </button>

            {/* User Account / Login */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="flex items-center gap-2 p-1.5 rounded-full border border-gray-200 hover:border-snakky-400 focus:outline-none transition-all"
                >
                  <img
                    src={user.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80'}
                    alt={user.name}
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-snakky-500/20"
                  />
                  <span className="text-xs font-bold text-gray-700 hidden sm:inline max-w-[100px] truncate">
                    {user.name.split(' ')[0]}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-400 mr-1" />
                </button>

                {dropdownOpen && (
                  <div 
                    className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-100"
                    onMouseLeave={() => setDropdownOpen(false)}
                  >
                    <div className="px-4 py-3 border-b border-gray-100">
                      <p className="text-xs text-gray-400 font-medium">Signed in as</p>
                      <p className="text-sm font-bold text-gray-800 truncate">{user.name}</p>
                      <span className="inline-block mt-1 px-2 py-0.5 bg-snakky-50 text-snakky-600 text-[10px] font-bold rounded-full uppercase">
                        {user.role}
                      </span>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => { setActiveTab('profile'); setDropdownOpen(false); }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2.5"
                      >
                        <User className="w-4 h-4 text-gray-400" />
                        My Profile & Addresses
                      </button>
                      <button
                        onClick={() => { setActiveTab('orders'); setDropdownOpen(false); }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2.5"
                      >
                        <Clock className="w-4 h-4 text-gray-400" />
                        Order History
                      </button>
                      <button
                        onClick={() => { setActiveTab('favorites'); setDropdownOpen(false); }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2.5"
                      >
                        <Heart className="w-4 h-4 text-gray-400" />
                        Favorites
                      </button>

                      {/* Dashboards */}
                      {user.role === 'restaurant' && (
                        <button
                          onClick={() => { setActiveTab('restaurant-portal'); setDropdownOpen(false); }}
                          className="w-full px-4 py-2 text-left text-xs font-semibold text-snakky-600 hover:bg-snakky-50 flex items-center gap-2.5"
                        >
                          <Store className="w-4 h-4" />
                          Restaurant Dashboard
                        </button>
                      )}
                      {user.role === 'delivery' && (
                        <button
                          onClick={() => { setActiveTab('delivery-portal'); setDropdownOpen(false); }}
                          className="w-full px-4 py-2 text-left text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2.5"
                        >
                          <Bike className="w-4 h-4" />
                          Delivery Partner Portal
                        </button>
                      )}
                      {user.role === 'admin' && (
                        <button
                          onClick={() => { setActiveTab('admin-portal'); setDropdownOpen(false); }}
                          className="w-full px-4 py-2 text-left text-xs font-semibold text-purple-600 hover:bg-purple-50 flex items-center gap-2.5"
                        >
                          <Shield className="w-4 h-4" />
                          Super Admin Dashboard
                        </button>
                      )}
                    </div>

                    <div className="border-t border-gray-100 pt-1">
                      <button
                        onClick={() => { logout(); setDropdownOpen(false); }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5"
                      >
                        <LogOut className="w-4 h-4" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={onOpenAuth}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-full font-bold text-sm bg-gradient-to-r from-snakky-600 to-snakky-500 text-white shadow-md shadow-snakky-500/20 hover:shadow-lg hover:shadow-snakky-500/30 transition-all"
              >
                <User className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}

            {/* Mobile menu hamburger */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-gray-600 hover:bg-gray-100 md:hidden"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile search bar */}
        <div className="pb-3 md:hidden">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchVal}
              onChange={handleSearchChange}
              placeholder="Search dishes or restaurants..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-full text-xs placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-snakky-500/20"
            />
          </div>
        </div>
      </div>
    </header>
  );
}
