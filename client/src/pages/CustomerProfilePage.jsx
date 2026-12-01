import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { resolveAssetUrl } from '../services/config';
import { loadRazorpayScript, getPaymentBadgeMeta } from '../utils/paymentHelpers';
import {
  User, MapPin, Clock, Heart, Trash2, Plus,
  ShoppingBag, RefreshCw, CreditCard, AlertCircle,
  Bell, Crown, RotateCcw, Check
} from 'lucide-react';

export default function CustomerProfilePage({ initialTab = 'orders', onTrackOrder, onSelectRestaurant, onGoToCart, onOpenGold }) {
  const { user, refreshUser, notifications = [], markNotificationRead, activeMembership, isGoldMember } = useAuth();
  const { fetchCart } = useCart();
  const [activeTab, setActiveTab] = useState(initialTab || 'orders'); // 'orders', 'addresses', 'favorites', 'notifications', 'settings'
  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [favoriteFoods, setFavoriteFoods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reorderingId, setReorderingId] = useState(null);
  const [retryingOrderId, setRetryingOrderId] = useState(null);
  const [checkingOrderId, setCheckingOrderId] = useState(null);
  const [paymentFeedback, setPaymentFeedback] = useState(null);

  useEffect(() => {
    if (initialTab && ['orders', 'addresses', 'favorites', 'notifications', 'settings'].includes(initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Edit profile form
  const [editName, setEditName] = useState(user?.name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [saveSuccess, setSaveSuccess] = useState('');

  // Add address form
  const [showAddAddr, setShowAddAddr] = useState(false);
  const [newAddr, setNewAddr] = useState({ label: 'Home', address_line: '', landmark: '', city: 'Bangalore', postal_code: '560038' });

  const loadData = async () => {
    try {
      setLoading(true);
      const [ordList, addrList, favList, favFoodList] = await Promise.all([
        api.getOrderHistory(),
        api.getAddresses(),
        api.getFavorites(),
        api.getFavoriteFoods().catch(() => [])
      ]);
      setOrders(ordList);
      setAddresses(addrList);
      setFavorites(favList);
      setFavoriteFoods(Array.isArray(favFoodList) ? favFoodList : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    try {
      await api.updateProfile({ name: editName, phone: editPhone });
      await refreshUser();
      setSaveSuccess('Profile updated successfully!');
      setTimeout(() => setSaveSuccess(''), 2500);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      const added = await api.addAddress(newAddr);
      setAddresses(prev => [added, ...prev]);
      setShowAddAddr(false);
      setNewAddr({ label: 'Home', address_line: '', landmark: '', city: 'Bangalore', postal_code: '560038' });
    } catch (err) {
      alert(err.message);
    }
  };

  const handleReorder = async (orderId) => {
    try {
      setReorderingId(orderId);
      await api.reorderOrder(orderId);
      await fetchCart();
      if (onGoToCart) onGoToCart();
    } catch (err) {
      alert(err.message || 'Unable to reorder these items.');
    } finally {
      setReorderingId(null);
    }
  };

  const handleDeleteAddress = async (id) => {
    try {
      await api.deleteAddress(id);
      setAddresses(prev => prev.filter(a => a.id !== id));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCheckPaymentStatus = async (orderId) => {
    try {
      setCheckingOrderId(orderId);
      setPaymentFeedback(null);
      const statusRes = await api.getPaymentStatus(orderId);
      await loadData();
      setPaymentFeedback({
        type: statusRes.order?.payment_status === 'paid' ? 'success' : 'info',
        message: `Order #${statusRes.order?.order_number}: payment is currently ${String(statusRes.order?.payment_status || 'pending').toUpperCase()}.`
      });
    } catch (err) {
      setPaymentFeedback({ type: 'error', message: err.message });
    } finally {
      setCheckingOrderId(null);
    }
  };

  const handleRetryPayment = async (ord) => {
    try {
      setRetryingOrderId(ord.id);
      setPaymentFeedback(null);
      const rzpLoaded = await loadRazorpayScript();
      if (!rzpLoaded || !window.Razorpay) {
        throw new Error('Failed to load Razorpay Checkout SDK.');
      }

      const orderRes = await api.createPaymentOrder({
        orderId: ord.id,
        paymentMethod: ord.payment_method
      });

      const rzpKey = orderRes.key_id || orderRes.razorpayOrder?.key_id || import.meta.env.VITE_RAZORPAY_KEY_ID;
      const options = {
        key: rzpKey,
        amount: orderRes.razorpayOrder?.amount || Math.round(ord.grand_total * 100),
        currency: 'INR',
        name: 'SNAKKY',
        description: `Order #${ord.order_number}`,
        order_id: orderRes.razorpay_order_id || orderRes.razorpayOrder?.id,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || ''
        },
        theme: { color: '#ea580c' },
        handler: async function (response) {
          try {
            await api.verifyPayment({
              orderId: ord.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            setPaymentFeedback({ type: 'success', message: `Payment verified for Order #${ord.order_number}!` });
            await loadData();
          } catch (verErr) {
            setPaymentFeedback({ type: 'error', message: `Verification failed: ${verErr.message}` });
            await loadData();
          } finally {
            setRetryingOrderId(null);
          }
        },
        modal: {
          ondismiss: function () {
            setRetryingOrderId(null);
            setPaymentFeedback({
              type: 'info',
              message: `Checkout closed for #${ord.order_number}. Transaction remains pending.`
            });
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async function (response) {
        try {
          await api.markPaymentFailed({
            orderId: ord.id,
            reason: response.error?.description || 'Transaction failed',
            razorpay_payment_id: response.error?.metadata?.payment_id || null
          });
        } catch (_) {}
        setRetryingOrderId(null);
        setPaymentFeedback({
          type: 'error',
          message: `Payment Failed for #${ord.order_number}: ${response.error?.description || 'Transaction declined'}`
        });
        await loadData();
      });
      rzp.open();
    } catch (err) {
      setRetryingOrderId(null);
      setPaymentFeedback({ type: 'error', message: err.message });
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-20 text-center">
        <div className="w-12 h-12 border-4 border-snakky-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-500 font-bold text-sm">Loading your profile...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50/50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        
        {/* User Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <img
              src={user?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
              alt={user?.name}
              className="w-20 h-20 rounded-2xl object-cover ring-4 ring-snakky-100 shadow-md"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">{user?.name}</h1>
                <span className="text-[10px] font-black uppercase tracking-wider bg-snakky-50 text-snakky-600 px-2.5 py-0.5 rounded-full">
                  {user?.role}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">{user?.email} • {user?.phone || 'No phone added'}</p>
              <div className="flex items-center flex-wrap gap-4 mt-2 text-xs font-bold text-gray-700">
                <span>{orders.length} Orders Placed</span>
                <span>•</span>
                <span>{favorites.length} Saved Kitchens</span>
                <span>•</span>
                <span>{favoriteFoods.length} Saved Dishes</span>
              </div>
            </div>
          </div>

          {onOpenGold && (
            <button
              onClick={onOpenGold}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black flex items-center gap-2 transition-all ${
                isGoldMember
                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                  : 'bg-gray-900 hover:bg-black text-amber-300 shadow-md'
              }`}
            >
              <Crown className="w-4 h-4 fill-amber-500 text-amber-500" />
              <span>
                {isGoldMember
                  ? `${activeMembership?.name} (Exp ${new Date(activeMembership.expiresAt).toLocaleDateString()})`
                  : 'Upgrade to Snakky Gold'}
              </span>
            </button>
          )}
        </div>

        {/* Navigation tabs */}
        <div className="flex border-b border-gray-200 gap-6 sm:gap-8 text-xs font-bold overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('orders')}
            className={`pb-3 border-b-2 flex items-center gap-1.5 transition-all ${
              activeTab === 'orders' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Order History ({orders.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('addresses')}
            className={`pb-3 border-b-2 flex items-center gap-1.5 transition-all ${
              activeTab === 'addresses' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Saved Addresses ({addresses.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('favorites')}
            className={`pb-3 border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-all ${
              activeTab === 'favorites' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Heart className="w-4 h-4" />
            <span>Favorites ({favorites.length + favoriteFoods.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('notifications')}
            className={`pb-3 border-b-2 flex items-center gap-1.5 whitespace-nowrap transition-all ${
              activeTab === 'notifications' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>Notifications ({notifications.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`pb-3 border-b-2 flex items-center gap-1.5 transition-all ${
              activeTab === 'settings' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <User className="w-4 h-4" />
            <span>Account Settings</span>
          </button>
        </div>

        {/* TAB 1: ORDER HISTORY */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {paymentFeedback && (
              <div className={`p-3.5 rounded-2xl text-xs font-semibold border flex items-center gap-2 ${
                paymentFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : paymentFeedback.type === 'error'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{paymentFeedback.message}</span>
              </div>
            )}

            {orders.length === 0 ? (
              <div className="bg-white rounded-3xl p-12 text-center border border-gray-100">
                <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <h3 className="font-bold text-gray-800 text-sm">No past orders found</h3>
                <p className="text-xs text-gray-400 mt-1">When you place an order, its real-time tracking and invoice history will appear here.</p>
              </div>
            ) : (
              orders.map(ord => {
                const badge = getPaymentBadgeMeta(ord.payment_method, ord.payment_status);
                const canRetryOnline = ord.payment_method !== 'COD' &&
                  ['pending', 'failed'].includes(ord.payment_status) &&
                  ord.status !== 'cancelled';
                const txnId = ord.gateway_payment_id || ord.razorpay_payment_id;

                return (
                <div key={ord.id} className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-3">
                      <img
                        src={ord.restaurant_logo || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=100&q=80'}
                        alt={ord.restaurant_name}
                        className="w-12 h-12 rounded-2xl object-cover border border-gray-100"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-black text-snakky-600 bg-snakky-50 px-2 py-0.5 rounded-md">
                            #{ord.order_number}
                          </span>
                          <h3 className="font-extrabold text-gray-900 text-sm">{ord.restaurant_name}</h3>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">{new Date(ord.created_at).toLocaleString()}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="text-right">
                        <div className="text-sm font-black text-gray-900">₹{ord.grand_total}</div>
                        <span className={`text-[10px] font-bold uppercase ${
                          ord.status === 'delivered' ? 'text-emerald-600' :
                          ord.status === 'cancelled' ? 'text-red-600' :
                          ord.status === 'pending_payment' ? 'text-orange-600' :
                          'text-amber-600'
                        }`}>
                          Order: {ord.status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      {canRetryOnline && (
                        <>
                          <button
                            onClick={() => handleCheckPaymentStatus(ord.id)}
                            disabled={checkingOrderId === ord.id}
                            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl flex items-center gap-1 transition-colors"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${checkingOrderId === ord.id ? 'animate-spin' : ''}`} />
                            <span>Check Status</span>
                          </button>
                          <button
                            onClick={() => handleRetryPayment(ord)}
                            disabled={retryingOrderId === ord.id}
                            className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-colors shadow-sm"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{retryingOrderId === ord.id ? 'Opening...' : 'Retry Payment'}</span>
                          </button>
                        </>
                      )}

                      <button
                        onClick={() => handleReorder(ord.id)}
                        disabled={reorderingId === ord.id}
                        className="px-3.5 py-2 bg-gray-900 hover:bg-black text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw className={`w-3.5 h-3.5 ${reorderingId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{reorderingId === ord.id ? 'Adding...' : 'Reorder'}</span>
                      </button>

                      <button
                        onClick={() => onTrackOrder(ord.id)}
                        className="px-4 py-2 bg-snakky-50 hover:bg-snakky-100 text-snakky-600 font-extrabold text-xs rounded-xl transition-colors"
                      >
                        Track Order ➔
                      </button>
                    </div>
                  </div>

                  {/* Payment & Transaction Telemetry Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50 rounded-2xl p-3 border border-gray-100 text-xs">
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Payment Method</span>
                      <span className="font-extrabold text-gray-800">{ord.payment_method}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Payment Status</span>
                      <span className={`inline-block mt-0.5 text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${badge.lightClass}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Amount</span>
                      <span className="font-black text-gray-900">₹{ord.grand_total}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Transaction ID</span>
                      <code className="font-mono text-[11px] text-gray-700 break-all">
                        {txnId || (ord.payment_method === 'COD' ? 'Collect on delivery' : 'Awaiting gateway confirmation')}
                      </code>
                    </div>
                  </div>

                  {/* Items list */}
                  <div className="text-xs text-gray-600 space-y-1">
                    {ord.items && ord.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between font-medium">
                        <span>{it.quantity}x {it.name}</span>
                        <span>₹{it.item_total}</span>
                      </div>
                    ))}
                  </div>
                </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: SAVED ADDRESSES */}
        {activeTab === 'addresses' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-gray-900 text-base">Saved Delivery Addresses</h3>
              <button
                onClick={() => setShowAddAddr(!showAddAddr)}
                className="flex items-center gap-1.5 px-4 py-2 bg-snakky-500 hover:bg-snakky-600 text-white font-bold text-xs rounded-xl shadow-sm transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Address</span>
              </button>
            </div>

            {showAddAddr && (
              <form onSubmit={handleAddAddress} className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {['Home', 'Work', 'Other'].map(lbl => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setNewAddr({ ...newAddr, label: lbl })}
                      className={`py-1.5 text-xs font-bold rounded-lg border text-center ${
                        newAddr.label === lbl ? 'bg-snakky-500 text-white border-snakky-500' : 'bg-gray-50 text-gray-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Address Line (House, Flat, Building, Street)"
                  value={newAddr.address_line}
                  onChange={e => setNewAddr({ ...newAddr, address_line: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Landmark"
                    value={newAddr.landmark}
                    onChange={e => setNewAddr({ ...newAddr, landmark: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Postal Code"
                    value={newAddr.postal_code}
                    onChange={e => setNewAddr({ ...newAddr, postal_code: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-gray-900 text-white font-bold text-xs rounded-xl"
                >
                  Save Address
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {addresses.map(a => (
                <div key={a.id} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex items-start justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase bg-gray-100 px-2 py-0.5 rounded text-gray-700">
                      {a.label}
                    </span>
                    <p className="text-xs font-bold text-gray-900 mt-1">{a.address_line}</p>
                    <p className="text-[11px] text-gray-500">{a.landmark ? `${a.landmark}, ` : ''}{a.city} - {a.postal_code}</p>
                  </div>

                  <button
                    onClick={() => handleDeleteAddress(a.id)}
                    className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: FAVORITES (Saved Kitchens & Saved Dishes) */}
        {activeTab === 'favorites' && (
          <div className="space-y-8">
            <div>
              <h3 className="font-extrabold text-gray-900 text-base mb-4">Saved Restaurants ({favorites.length})</h3>
              {favorites.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-gray-100">
                  <Heart className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <h4 className="font-bold text-gray-800 text-sm">No favorite kitchens saved yet</h4>
                  <p className="text-xs text-gray-400 mt-1">Tap the heart icon on any restaurant card to bookmark your favorites.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {favorites.map(rest => (
                    <div
                      key={rest.id}
                      onClick={() => onSelectRestaurant(rest.id)}
                      className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm hover:shadow-snakky cursor-pointer transition-all flex items-center gap-4"
                    >
                      <img
                        src={resolveAssetUrl(rest.logo_url || rest.banner_url)}
                        alt={rest.name}
                        className="w-16 h-16 rounded-2xl object-cover"
                      />
                      <div>
                        <h4 className="font-bold text-sm text-gray-900">{rest.name}</h4>
                        <p className="text-xs text-gray-500">{rest.address?.split(',')[0]}</p>
                        <span className="text-xs font-bold text-emerald-600 mt-1 block">⭐ {rest.rating}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-extrabold text-gray-900 text-base mb-4">Saved Dishes ({favoriteFoods.length})</h3>
              {favoriteFoods.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-gray-100">
                  <Heart className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <h4 className="font-bold text-gray-800 text-sm">No saved dishes yet</h4>
                  <p className="text-xs text-gray-400 mt-1">Tap the heart icon on any dish card to quickly revisit your favorites.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {favoriteFoods.map(food => (
                    <div
                      key={food.id}
                      onClick={() => onSelectRestaurant(food.restaurant_id)}
                      className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm hover:shadow-snakky cursor-pointer transition-all flex items-center gap-4"
                    >
                      <img
                        src={resolveAssetUrl(food.image_url)}
                        alt={food.name}
                        className="w-16 h-16 rounded-2xl object-cover"
                      />
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-gray-900 truncate">{food.name}</h4>
                        <p className="text-xs text-gray-500 truncate">{food.restaurant_name}</p>
                        <span className="text-xs font-black text-snakky-600 mt-1 block">₹{food.price}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-3">
            <h3 className="font-black text-gray-900 text-base">Live Notifications & Order Alerts</h3>
            {notifications.length === 0 ? (
              <div className="py-12 text-center text-xs text-gray-400">
                No notifications yet. Order updates and Gold promos will appear here in real time.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {notifications.map((n) => (
                  <div key={n.id || `${n.title}-${n.created_at}`} className="py-3.5 flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs text-gray-900">{n.title}</span>
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-snakky-500" />}
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5">{n.message}</p>
                      <span className="text-[10px] text-gray-400 mt-1 block">
                        {n.created_at ? new Date(n.created_at).toLocaleString() : 'Just now'}
                      </span>
                    </div>
                    {n.id && !n.is_read && (
                      <button
                        onClick={() => markNotificationRead(n.id)}
                        className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-[10px] font-bold text-gray-700 flex items-center gap-1 flex-shrink-0"
                      >
                        <Check className="w-3 h-3" /> Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SETTINGS */}
        {activeTab === 'settings' && (
          <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm max-w-lg mx-auto space-y-4">
            <h3 className="font-black text-gray-900 text-base">Edit Account Details</h3>

            {saveSuccess && (
              <div className="p-3 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200">
                {saveSuccess}
              </div>
            )}

            <form onSubmit={handleUpdateProfile} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={e => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Email Address</label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="w-full px-3 py-2 text-xs bg-gray-100 text-gray-500 border border-gray-200 rounded-xl cursor-not-allowed"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-snakky-500 hover:bg-snakky-600 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-md transition-all mt-4"
              >
                Save Changes
              </button>
            </form>
          </div>
        )}

      </div>
    </div>
  );
}
