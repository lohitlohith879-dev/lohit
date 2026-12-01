import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import {
  Search, MapPin, ShoppingBag, User, LogOut, ChevronDown,
  Store, Bike, Shield, Heart, Clock, Bell, Menu, X, Crown, Check
} from 'lucide-react';

const DEFAULT_LOCATIONS = [
  { label: 'Indiranagar, Bangalore', city: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { label: 'Koramangala 4th Block, Bangalore', city: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { label: 'Brigade Road, Ashok Nagar', city: 'Brigade Road', lat: 12.9734, lng: 77.6080 },
  { label: 'Whitefield Main Road, Bangalore', city: 'Whitefield', lat: 12.9961, lng: 77.6975 },
  { label: 'All Bangalore', city: '', lat: 12.9716, lng: 77.5946 }
];

export default function Navbar({
  activeTab,
  setActiveTab,
  onOpenAuth,
  searchQuery = '',
  onSearch,
  selectedLocation,
  onLocationChange
}) {
  const {
    user,
    logout,
    notifications = [],
    unreadCount = 0,
    markNotificationRead,
    isGoldMember
  } = useAuth();
  const { totalItemCount } = useCart();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);

  useEffect(() => {
    if (!user) {
      setSavedAddresses([]);
      return;
    }
    api.getAddresses().then((list) => {
      if (Array.isArray(list)) setSavedAddresses(list);
    }).catch(() => {});
  }, [user]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    if (onSearch) onSearch(val);
    if (activeTab !== 'home') setActiveTab('home');
  };

  const currentLocLabel = selectedLocation?.label || 'Indiranagar, Bangalore';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20 gap-3 sm:gap-4">
          {/* Logo & Location */}
          <div className="flex items-center gap-4 lg:gap-6">
            <button
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2.5 text-left group focus:outline-none"
            >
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
            <div className="relative hidden lg:block">
              <button
                type="button"
                onClick={() => {
                  setLocationOpen(!locationOpen);
                  setNotifOpen(false);
                  setDropdownOpen(false);
                }}
                className="flex items-center gap-2 text-sm text-gray-700 bg-gray-50 hover:bg-gray-100 px-3 py-2 rounded-xl border border-gray-200/60 cursor-pointer transition-colors"
              >
                <MapPin className="w-4 h-4 text-snakky-500 flex-shrink-0" />
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-gray-400 font-bold uppercase leading-none">Deliver to</span>
                  <span className="font-semibold text-gray-800 text-xs truncate max-w-[165px]">
                    {currentLocLabel}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
              </button>

              {locationOpen && (
                <div className="absolute left-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 z-50">
                  {savedAddresses.length > 0 && (
                    <>
                      <div className="px-4 py-1.5 text-[10px] font-black uppercase text-gray-400">
                        Your Saved Addresses
                      </div>
                      {savedAddresses.map((addr) => {
                        const label = `${addr.label}: ${addr.address_line}`;
                        return (
                          <button
                            key={addr.id}
                            onClick={() => {
                              if (onLocationChange) {
                                onLocationChange({
                                  label: addr.address_line.split(',')[0],
                                  city: addr.city || 'Bangalore',
                                  lat: addr.latitude || 12.9716,
                                  lng: addr.longitude || 77.5946
                                });
                              }
                              setLocationOpen(false);
                            }}
                            className="w-full px-4 py-2 text-left text-xs hover:bg-snakky-50 flex items-start gap-2"
                          >
                            <MapPin className="w-3.5 h-3.5 text-snakky-500 mt-0.5 flex-shrink-0" />
                            <div className="min-w-0">
                              <div className="font-bold text-gray-900 truncate">{label}</div>
                              <div className="text-[10px] text-gray-400">{addr.city} - {addr.postal_code}</div>
                            </div>
                          </button>
                        );
                      })}
                      <div className="border-t border-gray-100 my-1" />
                    </>
                  )}
                  <div className="px-4 py-1.5 text-[10px] font-black uppercase text-gray-400">
                    Popular Zones
                  </div>
                  {DEFAULT_LOCATIONS.map((loc) => (
                    <button
                      key={loc.label}
                      onClick={() => {
                        if (onLocationChange) onLocationChange(loc);
                        setLocationOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center justify-between"
                    >
                      <span>{loc.label}</span>
                      {currentLocLabel === loc.label && <Check className="w-3.5 h-3.5 text-snakky-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search restaurants, biryani, pizza, Chinese..."
                className="w-full pl-10 pr-8 py-2.5 bg-gray-50 border border-gray-200 rounded-full text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => onSearch && onSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right Navigation & Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden xl:flex items-center gap-1 mr-1 text-xs font-semibold">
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

              <button
                onClick={() => {
                  setActiveTab('home');
                  setTimeout(() => {
                    document.getElementById('food-menu-section')?.scrollIntoView({ behavior: 'smooth' });
                  }, 60);
                }}
                className="px-3 py-2 rounded-lg text-gray-600 hover:text-snakky-600 hover:bg-snakky-50/60 transition-colors"
              >
                Food Menu
              </button>

              <button
                onClick={() => setActiveTab('gold')}
                className={`flex items-center gap-1 px-3 py-2 rounded-lg transition-colors ${
                  activeTab === 'gold'
                    ? 'bg-amber-100 text-amber-800 font-black'
                    : 'text-amber-700 hover:bg-amber-50 font-bold'
                }`}
              >
                <Crown className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                <span>{isGoldMember ? 'Gold Active' : 'Gold'}</span>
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
                  <span>Admin</span>
                </button>
              )}
            </div>

            {/* Notifications Bell */}
            {user && (
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen(!notifOpen);
                    setDropdownOpen(false);
                    setLocationOpen(false);
                  }}
                  className="relative p-2.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
                  title="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-snakky-600 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 z-50">
                    <div className="px-4 py-2.5 border-b border-gray-100 flex items-center justify-between">
                      <span className="text-xs font-black text-gray-900">Notifications</span>
                      <button
                        onClick={() => { setActiveTab('notifications'); setNotifOpen(false); }}
                        className="text-[11px] font-bold text-snakky-600 hover:underline"
                      >
                        View All
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-gray-50">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-gray-400">
                          No notifications yet. Order updates & offers appear here live.
                        </div>
                      ) : (
                        notifications.slice(0, 6).map((n) => (
                          <button
                            key={n.id || `${n.title}-${n.created_at}`}
                            onClick={() => {
                              if (n.id && !n.is_read) markNotificationRead(n.id);
                              setNotifOpen(false);
                              setActiveTab('orders');
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors ${
                              !n.is_read ? 'bg-snakky-50/40' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-gray-900">{n.title}</span>
                              {!n.is_read && <span className="w-2 h-2 rounded-full bg-snakky-500 flex-shrink-0" />}
                            </div>
                            <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2">{n.message}</p>
                            <span className="text-[10px] text-gray-400 mt-1 block">
                              {n.created_at ? new Date(n.created_at).toLocaleString() : 'Just now'}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Cart Button */}
            <button
              onClick={() => setActiveTab('cart')}
              className={`relative flex items-center gap-2 px-3.5 sm:px-4 py-2.5 rounded-full font-bold text-sm transition-all ${
                totalItemCount > 0
                  ? 'bg-snakky-500 hover:bg-snakky-600 text-white shadow-lg shadow-snakky-500/30'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Cart</span>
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
                  onClick={() => {
                    setDropdownOpen(!dropdownOpen);
                    setNotifOpen(false);
                    setLocationOpen(false);
                  }}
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
                    className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 z-50"
                    onMouseLeave={() => setDropdownOpen(false)}
                  >
                    <div className="px-4 py-3 border-b border-gray-100">
                      <p className="text-xs text-gray-400 font-medium">Signed in as</p>
                      <p className="text-sm font-bold text-gray-800 truncate">{user.name}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="px-2 py-0.5 bg-snakky-50 text-snakky-600 text-[10px] font-bold rounded-full uppercase">
                          {user.role}
                        </span>
                        {isGoldMember && (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-black rounded-full uppercase flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5 fill-amber-600" /> Gold
                          </span>
                        )}
                      </div>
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
                        Saved Kitchens & Dishes
                      </button>
                      <button
                        onClick={() => { setActiveTab('gold'); setDropdownOpen(false); }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2.5"
                      >
                        <Crown className="w-4 h-4 text-amber-500" />
                        Snakky Gold Membership
                      </button>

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
                className="flex items-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-full font-bold text-xs sm:text-sm bg-gradient-to-r from-snakky-600 to-snakky-500 text-white shadow-md shadow-snakky-500/20 hover:shadow-lg transition-all"
              >
                <User className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}

            {/* Mobile menu hamburger */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-gray-600 hover:bg-gray-100 xl:hidden"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile search & location bar */}
        <div className="pb-3 md:hidden space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search dishes, cuisines or restaurants..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-full text-xs placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-snakky-500/20"
            />
          </div>
        </div>

        {/* Mobile slide-down menu */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-gray-100 py-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => { setActiveTab('home'); setMobileMenuOpen(false); }}
                className="px-3 py-1.5 rounded-xl bg-gray-100 text-xs font-bold text-gray-800"
              >
                Explore Food
              </button>
              <button
                onClick={() => { setActiveTab('gold'); setMobileMenuOpen(false); }}
                className="px-3 py-1.5 rounded-xl bg-amber-100 text-xs font-black text-amber-800 flex items-center gap-1"
              >
                <Crown className="w-3.5 h-3.5" /> Snakky Gold
              </button>
              {user?.role === 'restaurant' && (
                <button
                  onClick={() => { setActiveTab('restaurant-portal'); setMobileMenuOpen(false); }}
                  className="px-3 py-1.5 rounded-xl bg-snakky-50 text-xs font-bold text-snakky-600"
                >
                  Restaurant Portal
                </button>
              )}
              {user?.role === 'delivery' && (
                <button
                  onClick={() => { setActiveTab('delivery-portal'); setMobileMenuOpen(false); }}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-xs font-bold text-blue-600"
                >
                  Delivery Portal
                </button>
              )}
              {user?.role === 'admin' ? (
                <button
                  onClick={() => { setActiveTab('admin-portal'); setMobileMenuOpen(false); }}
                  className="px-3 py-1.5 rounded-xl bg-purple-50 text-xs font-bold text-purple-600"
                >
                  Super Admin
                </button>
              ) : (
                <button
                  onClick={() => { setActiveTab('admin-login'); setMobileMenuOpen(false); }}
                  className="px-3 py-1.5 rounded-xl bg-purple-50 text-xs font-bold text-purple-600"
                >
                  Admin Login
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
