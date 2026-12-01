import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider, useCart } from './context/CartContext';

import Navbar from './components/Navbar';
import Footer from './components/Footer';
import QuickRoleBar from './components/QuickRoleBar';
import MobileBottomNav from './components/MobileBottomNav';
import AuthModal from './components/AuthModal';
import CustomizerModal from './components/CustomizerModal';
import CheckoutModal from './components/CheckoutModal';

import HomePage from './pages/HomePage';
import RestaurantDetailsPage from './pages/RestaurantDetailsPage';
import CartPage from './pages/CartPage';
import LiveOrderTrackerPage from './pages/LiveOrderTrackerPage';
import CustomerProfilePage from './pages/CustomerProfilePage';
import RestaurantDashboardPage from './pages/RestaurantDashboardPage';
import DeliveryPartnerDashboardPage from './pages/DeliveryPartnerDashboardPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdminLoginPage from './pages/AdminLoginPage';
import GoldMembershipPage from './pages/GoldMembershipPage';

function AppContent() {
  const { user, loading: authLoading, logout, authModalOpen, setAuthModalOpen, authModalTab } = useAuth();
  const { customizerItem, setCustomizerItem } = useCart();

  const [activeTab, setActiveTab] = useState(() => {
    const path = window.location.pathname.toLowerCase();
    if (path === '/admin' || path === '/admin-login') return 'admin-login';
    return 'home';
  });
  const [selectedRestaurantId, setSelectedRestaurantId] = useState(null);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState(null);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState({
    label: 'Indiranagar, Bangalore',
    city: '',
    lat: 12.9784,
    lng: 77.6408
  });

  useEffect(() => {
    if (!authLoading && user?.role === 'admin' && activeTab === 'admin-login') {
      setActiveTab('admin-portal');
    }
  }, [authLoading, user?.role, activeTab]);

  const handleSelectRestaurant = (restaurantId) => {
    setSelectedRestaurantId(restaurantId);
    setActiveTab('restaurant-view');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartTracking = (orderId) => {
    setActiveTrackingOrderId(orderId);
    setActiveTab('track-order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (authLoading && (activeTab === 'admin-login' || activeTab === 'admin-portal')) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-400">Verifying administrator session...</p>
      </div>
    );
  }

  // Dedicated Super Admin Login Guard View
  if (activeTab === 'admin-login' || (activeTab === 'admin-portal' && user?.role !== 'admin')) {
    return (
      <AdminLoginPage
        onLoginSuccess={() => setActiveTab('admin-portal')}
        onBackToStore={() => {
          if (window.location.pathname !== '/') {
            window.history.replaceState({}, '', '/');
          }
          setActiveTab('home');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900 selection:bg-snakky-100 selection:text-snakky-600 pb-14 md:pb-0">
      {/* 1. Quick Live Persona / Role Bar */}
      <QuickRoleBar activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* 2. Primary Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAuth={() => setAuthModalOpen(true)}
        searchQuery={searchQuery}
        onSearch={setSearchQuery}
        selectedLocation={selectedLocation}
        onLocationChange={setSelectedLocation}
      />

      {/* 3. Main Route Views */}
      <main className="flex-1">
        {activeTab === 'home' && (
          <HomePage
            onSelectRestaurant={handleSelectRestaurant}
            onOpenCustomizer={(item) => setCustomizerItem(item)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenGold={() => setActiveTab('gold')}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedLocation={selectedLocation}
          />
        )}

        {activeTab === 'restaurant-view' && selectedRestaurantId && (
          <RestaurantDetailsPage
            restaurantId={selectedRestaurantId}
            onBack={() => setActiveTab('home')}
            onOpenCustomizer={(item) => setCustomizerItem(item)}
            onGoToCart={() => setActiveTab('cart')}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'gold' && (
          <GoldMembershipPage
            onBack={() => setActiveTab('home')}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'cart' && (
          <CartPage
            onBack={() => setActiveTab('home')}
            onOpenCheckout={() => setCheckoutModalOpen(true)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenGold={() => setActiveTab('gold')}
          />
        )}

        {activeTab === 'track-order' && activeTrackingOrderId && (
          <LiveOrderTrackerPage
            orderId={activeTrackingOrderId}
            onBack={() => setActiveTab('home')}
          />
        )}

        {(activeTab === 'profile' || activeTab === 'orders' || activeTab === 'favorites' || activeTab === 'notifications') && (
          <CustomerProfilePage
            initialTab={activeTab === 'profile' ? 'orders' : activeTab}
            onTrackOrder={handleStartTracking}
            onSelectRestaurant={handleSelectRestaurant}
            onGoToCart={() => setActiveTab('cart')}
            onOpenGold={() => setActiveTab('gold')}
          />
        )}

        {activeTab === 'restaurant-portal' && (
          <RestaurantDashboardPage />
        )}

        {activeTab === 'delivery-portal' && (
          <DeliveryPartnerDashboardPage />
        )}

        {activeTab === 'admin-portal' && (
          <AdminDashboardPage
            onLogout={() => {
              logout();
              setActiveTab('admin-login');
            }}
            onBackToStore={() => setActiveTab('home')}
          />
        )}
      </main>

      {/* 4. Global Modals */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialTab={authModalTab}
      />

      <CustomizerModal
        item={customizerItem}
        onClose={() => setCustomizerItem(null)}
      />

      <CheckoutModal
        isOpen={checkoutModalOpen}
        onClose={() => setCheckoutModalOpen(false)}
        onOrderPlaced={handleStartTracking}
      />

      {/* 5. Footer */}
      <Footer onOpenAdminLogin={() => setActiveTab('admin-login')} />

      {/* 6. Mobile Bottom Navigation */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAuth={() => setAuthModalOpen(true)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <AppContent />
      </CartProvider>
    </AuthProvider>
  );
}
