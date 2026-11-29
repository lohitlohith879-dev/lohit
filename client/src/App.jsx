import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider, useCart } from './context/CartContext';

import Navbar from './components/Navbar';
import Footer from './components/Footer';
import QuickRoleBar from './components/QuickRoleBar';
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

function AppContent() {
  const { user, logout, authModalOpen, setAuthModalOpen, authModalTab } = useAuth();
  const { customizerItem, setCustomizerItem } = useCart();

  const [activeTab, setActiveTab] = useState(() => {
    const path = window.location.pathname.toLowerCase();
    if (path === '/admin' || path === '/admin-login') return 'admin-login';
    return 'home';
  });
  const [selectedRestaurantId, setSelectedRestaurantId] = useState(null);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState(null);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);

  // Handlers for switching views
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
    <div className="min-h-screen flex flex-col bg-white text-gray-900 selection:bg-snakky-100 selection:text-snakky-600">
      
      {/* 1. Quick Live Persona / Role Bar */}
      <QuickRoleBar activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* 2. Primary Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      {/* 3. Main Route Views */}
      <main className="flex-1">
        {activeTab === 'home' && (
          <HomePage
            onSelectRestaurant={handleSelectRestaurant}
            onOpenCustomizer={(item) => setCustomizerItem(item)}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'restaurant-view' && selectedRestaurantId && (
          <RestaurantDetailsPage
            restaurantId={selectedRestaurantId}
            onBack={() => setActiveTab('home')}
            onOpenCustomizer={(item) => setCustomizerItem(item)}
            onGoToCart={() => setActiveTab('cart')}
          />
        )}

        {activeTab === 'cart' && (
          <CartPage
            onBack={() => setActiveTab('home')}
            onOpenCheckout={() => setCheckoutModalOpen(true)}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'track-order' && activeTrackingOrderId && (
          <LiveOrderTrackerPage
            orderId={activeTrackingOrderId}
            onBack={() => setActiveTab('home')}
          />
        )}

        {(activeTab === 'profile' || activeTab === 'orders' || activeTab === 'favorites') && (
          <CustomerProfilePage
            onTrackOrder={handleStartTracking}
            onSelectRestaurant={handleSelectRestaurant}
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
