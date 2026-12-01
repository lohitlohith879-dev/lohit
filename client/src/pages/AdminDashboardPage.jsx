import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { resolveAssetUrl } from '../services/config';
import { socket } from '../services/socket';
import { getPaymentBadgeMeta } from '../utils/paymentHelpers';
import {
  Shield, Users, Store, UtensilsCrossed, Layers, ShoppingBag,
  Bike, CreditCard, Tag, Globe, MessageSquare, Bell,
  FileBarChart, History, Settings, LogOut, Search, Plus,
  Trash2, Edit, Check, X, AlertTriangle, ArrowLeft, RefreshCw,
  Star, Download, TrendingUp, DollarSign, Clock, MapPin,
  Eye, CheckCircle2, ChevronRight, Filter, Phone, Mail,
  ChevronDown, Sparkles, KeyRound, UserCheck, UserX, AlertCircle, Smartphone, Crown
} from 'lucide-react';

export default function AdminDashboardPage({ onLogout, onBackToStore }) {
  // Navigation
  const [activeSection, setActiveSection] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [toastType, setToastType] = useState('success');

  // Core Data States (All from real MySQL)
  const [metrics, setMetrics] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [restaurants, setRestaurants] = useState([]);
  const [foodItems, setFoodItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [deliveryPartners, setDeliveryPartners] = useState([]);
  const [payments, setPayments] = useState([]);
  const [revenueData, setRevenueData] = useState(null);
  const [coupons, setCoupons] = useState([]);
  const [banners, setBanners] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [settings, setSettings] = useState({});
  const [membershipData, setMembershipData] = useState({ plans: [], subscriptions: [], stats: {} });
  const [newPlanForm, setNewPlanForm] = useState({
    code: '', name: '', description: '', price: 149, duration_days: 30, free_delivery_min_order: 99, extra_discount_percent: 10
  });

  // Filter / Search States
  const [paymentSubTab, setPaymentSubTab] = useState('transactions'); // 'transactions' | 'manual_queue' | 'upi_control' | 'audit_logs'
  const [paymentMetrics, setPaymentMetrics] = useState(null);
  const [manualSubmissions, setManualSubmissions] = useState([]);
  const [paymentAuditLogs, setPaymentAuditLogs] = useState([]);
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [selectedScreenshotModal, setSelectedScreenshotModal] = useState(null);
  const [rejectModalData, setRejectModalData] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [foodSearch, setFoodSearch] = useState('');
  const [foodRestFilter, setFoodRestFilter] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');

  // Modals
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);
  const [selectedCustomerDetails, setSelectedCustomerDetails] = useState(null);
  const [newRestModal, setNewRestModal] = useState(false);
  const [editRestModal, setEditRestModal] = useState(null);
  const [newFoodModal, setNewFoodModal] = useState(false);
  const [editFoodModal, setEditFoodModal] = useState(null);
  const [newCatModal, setNewCatModal] = useState(false);
  const [newCouponModal, setNewCouponModal] = useState(false);
  const [newBannerModal, setNewBannerModal] = useState(false);
  const [broadcastModal, setBroadcastModal] = useState(false);
  const [passwordModal, setPasswordModal] = useState(false);
  const [createAdminModal, setCreateAdminModal] = useState(false);
  const [complaintModal, setComplaintModal] = useState(null);

  // Form States
  const [newRestForm, setNewRestForm] = useState({
    name: '', owner_id: 1, address: '', city: 'Bangalore', phone: '+91 9876500000',
    email: '', cost_for_two: 400, commission_rate: 15.00, opening_time: '09:00', closing_time: '23:00',
    banner_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
    logo_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80',
    description: 'Fine dining & gourmet delivery', cuisines: ['North Indian', 'Biryani']
  });

  const [newFoodForm, setNewFoodForm] = useState({
    restaurant_id: '', category_id: '', name: '', description: '',
    price: '', original_price: '', image_url: '', is_veg: true,
    is_bestseller: false, is_featured: false, ingredients: '', preparation_time: 20
  });

  const [newCatForm, setNewCatForm] = useState({
    name: '', description: '', image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80', sort_order: 0
  });

  const [newCouponForm, setNewCouponForm] = useState({
    code: '', description: '', discount_type: 'PERCENTAGE', discount_value: 20, min_order_value: 199, max_discount: 100
  });

  const [newBannerForm, setNewBannerForm] = useState({
    title: '', subtitle: '', image_url: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80', badge_text: 'HOT OFFER', sort_order: 1
  });

  const [broadcastForm, setBroadcastForm] = useState({
    title: '', message: '', type: 'promo', target_role: 'all'
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '', newPassword: '', confirmPassword: ''
  });

  const [adminAccountForm, setAdminAccountForm] = useState({
    name: '', email: '', phone: '', password: ''
  });

  const [complaintForm, setComplaintForm] = useState({
    status: 'resolved', admin_response: ''
  });

  const showToast = (msg, type = 'success') => {
    setToastMsg(msg);
    setToastType(type);
    setTimeout(() => setToastMsg(''), 4000);
  };

  // -------------------------------------------------------------
  // Data Loaders
  // -------------------------------------------------------------
  const loadAllData = async () => {
    try {
      setLoading(true);
      const authCheck = await api.getAdminMetrics();
      const [
        ana, custs, rests, foods, cats, ords, partners,
        pays, revBreakdown, cps, bnrs, revs, cmps, notifs, logs, stts, mems
      ] = await Promise.all([
        api.getAdminAnalytics().catch(() => null),
        api.getAdminCustomers().catch(() => []),
        api.getAdminRestaurants().catch(() => []),
        api.getAdminFoodItems().catch(() => []),
        api.getAdminCategories().catch(() => []),
        api.getAdminOrders().catch(() => []),
        api.getAdminDeliveryPartners().catch(() => []),
        api.getAdminPayments().catch(() => []),
        api.getAdminRevenueReport().catch(() => null),
        api.getAdminCoupons().catch(() => []),
        api.getAdminBanners().catch(() => []),
        api.getAdminReviews().catch(() => []),
        api.getAdminComplaints().catch(() => []),
        api.getAdminNotifications().catch(() => []),
        api.getAdminActivityLogs().catch(() => []),
        api.getAdminSettings().catch(() => ({})),
        api.getAdminMemberships().catch(() => ({ plans: [], subscriptions: [], stats: {} }))
      ]);
      const met = authCheck || { metrics: {} };

      setMetrics(met.metrics || {});
      setAnalytics(ana);
      setCustomers(custs);
      setRestaurants(rests);
      setFoodItems(foods);
      setCategories(cats);
      setOrders(ords);
      setDeliveryPartners(partners);
      if (pays && pays.payments) {
        setPayments(pays.payments);
        setPaymentMetrics(pays.metrics || null);
        setManualSubmissions(pays.manualSubmissions || []);
        setPaymentAuditLogs(pays.auditLogs || []);
      } else {
        setPayments(Array.isArray(pays) ? pays : []);
      }
      setRevenueData(revBreakdown);
      setCoupons(cps);
      setBanners(bnrs);
      setReviews(revs);
      setComplaints(cmps);
      setNotifications(notifs);
      setActivityLogs(logs);
      setSettings(stts);
      setMembershipData(mems || { plans: [], subscriptions: [], stats: {} });

      if (rests.length > 0 && cats.length > 0) {
        setNewFoodForm(prev => ({
          ...prev,
          restaurant_id: prev.restaurant_id || rests[0].id,
          category_id: prev.category_id || cats[0].id
        }));
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
      showToast(err.message || 'Error syncing telemetry from MySQL backend', 'error');
      if (err?.status === 401 || err?.status === 403) {
        onLogout?.();
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();

    // Socket.IO Live Telemetry Sync
    const joinAdminRoom = () => socket.emit('join:admin');
    joinAdminRoom();

    const handleNewOrder = () => {
      showToast('⚡ Live Event: New customer order placed on platform!');
      loadAllData();
    };

    const handleOrderUpdated = () => {
      loadAllData();
    };

    socket.on('connect', joinAdminRoom);
    socket.on('admin:new_order', handleNewOrder);
    socket.on('admin:order_updated', handleOrderUpdated);

    return () => {
      socket.off('connect', joinAdminRoom);
      socket.off('admin:new_order', handleNewOrder);
      socket.off('admin:order_updated', handleOrderUpdated);
    };
  }, []);

  // -------------------------------------------------------------
  // Action Handlers
  // -------------------------------------------------------------

  // Customer Management
  const handleToggleCustomerStatus = async (userId, currentStatus) => {
    const nextStatus = currentStatus === 'blocked' ? 'active' : 'blocked';
    if (!confirm(`Are you sure you want to ${nextStatus === 'blocked' ? 'BLOCK' : 'UNBLOCK'} this customer?`)) return;
    try {
      await api.updateCustomerStatus(userId, nextStatus);
      showToast(`Customer account is now ${nextStatus}`);
      setCustomers(prev => prev.map(c => c.id === userId ? { ...c, status: nextStatus } : c));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleViewCustomer = async (userId) => {
    try {
      const res = await api.getAdminCustomerDetails(userId);
      setSelectedCustomerDetails(res);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Restaurant Management
  const handleToggleApproveRestaurant = async (id, currentApproved) => {
    try {
      await api.approveRestaurant(id, !currentApproved);
      showToast(`Restaurant ${!currentApproved ? 'approved' : 'suspended'}`);
      setRestaurants(prev => prev.map(r => r.id === id ? { ...r, is_approved: !currentApproved ? 1 : 0 } : r));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteRestaurant = async (id) => {
    if (!confirm('Permanently delete this restaurant and all associated menu items?')) return;
    try {
      await api.deleteAdminRestaurant(id);
      showToast('Restaurant deleted successfully');
      setRestaurants(prev => prev.filter(r => r.id !== id));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateRestaurant = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.createAdminRestaurant(newRestForm);
      showToast('Restaurant onboarded successfully');
      setNewRestModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateRestaurant = async (e) => {
    e.preventDefault();
    if (!editRestModal) return;
    try {
      setActionLoading(true);
      await api.updateAdminRestaurant(editRestModal.id, editRestModal);
      showToast('Restaurant details updated');
      setEditRestModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Food Management
  const handleToggleFoodAvailable = async (id, currentAvailable) => {
    try {
      await api.toggleFoodAvailability(id, !currentAvailable);
      setFoodItems(prev => prev.map(f => f.id === id ? { ...f, is_available: !currentAvailable ? 1 : 0 } : f));
      showToast('Food item availability updated');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteFood = async (id) => {
    if (!confirm('Permanently remove this food item from MySQL catalog?')) return;
    try {
      await api.deleteAdminFoodItem(id);
      showToast('Food item deleted from database');
      setFoodItems(prev => prev.filter(f => f.id !== id));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateFood = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.createAdminFoodItem(newFoodForm);
      showToast('New food dish added to catalog');
      setNewFoodModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateFood = async (e) => {
    e.preventDefault();
    if (!editFoodModal) return;
    try {
      setActionLoading(true);
      await api.updateAdminFoodItem(editFoodModal.id, editFoodModal);
      showToast('Food dish updated successfully');
      setEditFoodModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Category Management
  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.createAdminCategory(newCatForm);
      showToast('Category created');
      setNewCatModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteCategory = async (id) => {
    if (!confirm('Delete this category?')) return;
    try {
      await api.deleteAdminCategory(id);
      showToast('Category deleted');
      setCategories(prev => prev.filter(c => c.id !== id));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Order Management
  const handleUpdateOrderStatus = async (orderId, newStatus) => {
    try {
      await api.updateAdminOrderStatus(orderId, newStatus);
      showToast(`Order status updated to ${newStatus}`);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAssignRider = async (orderId, riderId) => {
    try {
      await api.assignDeliveryPartner(orderId, riderId);
      showToast('Delivery partner assigned to order');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelOrder = async (orderId) => {
    const reason = prompt('Please enter administrative cancellation reason:', 'Customer requested cancellation via support');
    if (!reason) return;
    try {
      await api.cancelAdminOrder(orderId, reason);
      showToast('Order cancelled');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRefundOrder = async (orderId) => {
    if (!confirm('Authorize and issue full refund for this order?')) return;
    try {
      await api.refundAdminOrder(orderId);
      showToast('Authorized refund processed successfully');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Coupons
  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.createAdminCoupon(newCouponForm);
      showToast('Coupon offer published');
      setNewCouponModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteCoupon = async (id) => {
    if (!confirm('Delete coupon?')) return;
    try {
      await api.deleteAdminCoupon(id);
      showToast('Coupon removed');
      setCoupons(prev => prev.filter(c => c.id !== id));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Banners & Website
  const handleCreateBanner = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.createAdminBanner(newBannerForm);
      showToast('Homepage carousel banner published');
      setNewBannerModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteBanner = async (id) => {
    if (!confirm('Remove banner from homepage?')) return;
    try {
      await api.deleteAdminBanner(id);
      showToast('Banner removed');
      setBanners(prev => prev.filter(b => b.id !== id));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Complaints
  const handleUpdateComplaint = async (e) => {
    e.preventDefault();
    if (!complaintModal) return;
    try {
      setActionLoading(true);
      await api.updateAdminComplaint(complaintModal.id, complaintForm);
      showToast('Customer complaint resolution updated');
      setComplaintModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Notifications Broadcast
  const handleBroadcastNotification = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.broadcastNotification(broadcastForm);
      showToast('Notification broadcast dispatched to users');
      setBroadcastModal(false);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Password & Sub-Admin
  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      return showToast('New passwords do not match', 'error');
    }
    try {
      setActionLoading(true);
      await api.adminChangePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword
      });
      showToast('Super Admin password updated successfully');
      setPasswordModal(false);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateAdminAccount = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.adminCreateSubAdmin(adminAccountForm);
      showToast(`Admin account ${adminAccountForm.email} created`);
      setCreateAdminModal(false);
      setAdminAccountForm({ name: '', email: '', phone: '', password: '' });
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Platform Settings Save
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      await api.updateAdminSettings(settings);
      showToast('Platform settings and policies saved to MySQL');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Payment Manual Approval / Rejection Handlers
  const handleApproveManualPayment = async (submissionId) => {
    try {
      setActionLoading(true);
      await api.approveManualPayment(submissionId);
      showToast('Manual payment verified and approved! Order marked as paid.');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectManualPayment = async () => {
    if (!rejectModalData || !rejectReason.trim()) {
      showToast('Please enter a rejection reason', 'error');
      return;
    }
    try {
      setActionLoading(true);
      await api.rejectManualPayment(rejectModalData.id, { reason: rejectReason.trim() });
      showToast('Manual payment rejected. Customer notified.');
      setRejectModalData(null);
      setRejectReason('');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleQrUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('qr_image', file);
    try {
      setActionLoading(true);
      const res = await api.uploadQrCode(formData);
      showToast('UPI QR code uploaded successfully!');
      setSettings(prev => ({ ...prev, upi_qr_image: res.qrUrl }));
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Download Reports
  const handleDownloadReport = async (type) => {
    try {
      const res = await api.getAdminReportData(type);
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(res.data, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `snakky_${type}_report_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      showToast(`Downloaded ${res.title}`);
    } catch (err) {
      showToast('Failed to export report: ' + err.message, 'error');
    }
  };

  // -------------------------------------------------------------
  // Sidebar Items Definition (All 16 sections)
  // -------------------------------------------------------------
  const sidebarNav = [
    { id: 'overview', label: 'Overview', icon: TrendingUp, badge: null },
    { id: 'customers', label: 'Customers', icon: Users, badge: customers.length },
    { id: 'restaurants', label: 'Restaurants', icon: Store, badge: restaurants.length },
    { id: 'foods', label: 'Food Management', icon: UtensilsCrossed, badge: foodItems.length },
    { id: 'categories', label: 'Categories', icon: Layers, badge: categories.length },
    { id: 'orders', label: 'Orders & Dispatch', icon: ShoppingBag, badge: orders.length },
    { id: 'partners', label: 'Delivery Fleet', icon: Bike, badge: deliveryPartners.length },
    { id: 'payments', label: 'Payments & Revenue', icon: CreditCard, badge: payments.length },
    { id: 'coupons', label: 'Coupons & Offers', icon: Tag, badge: coupons.length },
    { id: 'gold', label: 'Snakky Gold', icon: Crown, badge: membershipData?.stats?.activeSubscribers || 0 },
    { id: 'website', label: 'Website Management', icon: Globe, badge: banners.length },
    { id: 'reviews', label: 'Reviews & Complaints', icon: MessageSquare, badge: complaints.length },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: notifications.length },
    { id: 'reports', label: 'Reports & Analytics', icon: FileBarChart, badge: null },
    { id: 'activity', label: 'Activity Logs', icon: History, badge: activityLogs.length },
    { id: 'settings', label: 'Platform Settings', icon: Settings, badge: null }
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row font-sans selection:bg-purple-500 selection:text-white">

      {/* TOAST NOTIFICATION */}
      {toastMsg && (
        <div className={`fixed top-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-2.5 animate-in fade-in slide-in-from-top-4 duration-300 ${toastType === 'error' ? 'bg-red-950 border-red-500/50 text-red-200' : 'bg-emerald-950 border-emerald-500/50 text-emerald-200'
          }`}>
          {toastType === 'error' ? <AlertTriangle className="w-4 h-4 text-red-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* 1. SIDEBAR NAVIGATION */}
      {/* ----------------------------------------------------------------- */}
      <aside className="w-full md:w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between shrink-0 select-none">
        <div>
          {/* Logo Brand Header */}
          <div className="p-6 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-snakky-600 via-purple-600 to-amber-500 p-0.5 shadow-lg shadow-purple-600/25">
                <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center font-black text-xl text-purple-400">
                  S
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-lg tracking-tight bg-gradient-to-r from-purple-400 via-indigo-300 to-snakky-400 bg-clip-text text-transparent">
                    SNAKKY
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded">
                    SUPER
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 font-semibold tracking-tight">Enterprise Master Console</p>
              </div>
            </div>
          </div>

          {/* Nav List */}
          <nav className="p-3 space-y-1 max-h-[calc(100vh-190px)] overflow-y-auto no-scrollbar">
            {sidebarNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all ${isActive
                    ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/30 font-extrabold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== null && item.badge !== undefined && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${isActive ? 'bg-purple-800 text-purple-200' : 'bg-slate-800 text-slate-400'
                      }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer & Logout */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          {onBackToStore && (
            <button
              onClick={onBackToStore}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800/60 hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-slate-400" />
              <span>Back to Food Store</span>
            </button>
          )}

          <button
            onClick={onLogout}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-red-300 hover:text-red-100 bg-red-950/40 hover:bg-red-950/70 border border-red-900/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <LogOut className="w-4 h-4 text-red-400" />
              <span>Sign Out Admin</span>
            </div>
            <span className="text-[10px] text-red-400">Exit</span>
          </button>
        </div>
      </aside>

      {/* ----------------------------------------------------------------- */}
      {/* 2. MAIN ADMIN CONTENT WORKSPACE */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto max-h-screen">

        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-black capitalize tracking-tight flex items-center gap-2 text-white">
              {activeSection.replace('-', ' ')}
            </h1>
            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-500/40 text-emerald-400 text-[10px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              MySQL Live Sync
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={loadAllData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-purple-400' : ''}`} />
              <span>Refresh Telemetry</span>
            </button>

            <button
              onClick={() => setBroadcastModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/25 transition-all"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Broadcast Notice</span>
            </button>

            <button
              onClick={() => setCreateAdminModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-purple-400" />
              <span>+ Admin</span>
            </button>

            <button
              onClick={() => setPasswordModal(true)}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title="Change Admin Password"
            >
              <KeyRound className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Content Body */}
        <main className="p-6 space-y-8 flex-1">

          {/* ========================================================================= */}
          {/* SECTION 1: OVERVIEW TELEMETRY & ANALYTICS */}
          {/* ========================================================================= */}
          {activeSection === 'overview' && (
            <div className="space-y-8 animate-in fade-in duration-300">

              {/* TOP METRIC CARDS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                    <span>VERIFIED GROSS REVENUE</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-3xl font-black text-white mt-2">
                    â‚¹{metrics?.totalRevenue ? Number(metrics.totalRevenue).toLocaleString('en-IN') : 0}
                  </div>
                  <div className="text-[11px] text-emerald-400 font-semibold mt-1">Paid customer transactions</div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                    <span>TOTAL ORDERS</span>
                    <ShoppingBag className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="text-3xl font-black text-white mt-2">{metrics?.totalOrders || 0}</div>
                  <div className="text-[11px] text-slate-400 font-semibold mt-1">
                    Today: <strong className="text-white">{metrics?.todayOrders || 0}</strong> orders
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                    <span>ACTIVE RESTAURANTS</span>
                    <Store className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-3xl font-black text-white mt-2">{metrics?.totalRestaurants || 0}</div>
                  <div className="text-[11px] text-amber-400 font-semibold mt-1">
                    {metrics?.pendingApprovals || 0} pending approvals
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                    <span>REGISTERED CUSTOMERS</span>
                    <Users className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="text-3xl font-black text-white mt-2">{metrics?.totalCustomers || 0}</div>
                  <div className="text-[11px] text-blue-400 font-semibold mt-1">
                    Fleet: {metrics?.activeDeliveryPartners || 0} riders online
                  </div>
                </div>
              </div>

              {/* SECONDARY PIPELINE CARDS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
                  <div className="text-xs font-bold text-slate-400">Pending Kitchen Prep</div>
                  <div className="text-2xl font-black text-amber-400 mt-1">{metrics?.pendingOrders || 0}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
                  <div className="text-xs font-bold text-slate-400">Active On-Road Deliveries</div>
                  <div className="text-2xl font-black text-indigo-400 mt-1">{metrics?.activeDeliveries || 0}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
                  <div className="text-xs font-bold text-slate-400">Completed Orders</div>
                  <div className="text-2xl font-black text-emerald-400 mt-1">{metrics?.completedOrders || 0}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
                  <div className="text-xs font-bold text-slate-400">Cancelled / Refunded</div>
                  <div className="text-2xl font-black text-red-400 mt-1">{metrics?.cancelledOrders || 0}</div>
                </div>
              </div>

              {/* REVENUE CHARTS & STATUS BREAKDOWN */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* 7-Day Revenue Trajectory */}
                <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h3 className="text-base font-black text-white">Daily Revenue Trajectory (Last 7 Days)</h3>
                      <p className="text-xs text-slate-400 mt-0.5">Calculated from verified MySQL order payments</p>
                    </div>
                    <span className="text-xs font-bold bg-purple-500/10 text-purple-300 px-2.5 py-1 rounded-full border border-purple-500/30">
                      INR (â‚¹) Volume
                    </span>
                  </div>

                  <div className="h-64 flex items-end gap-3 pt-6 border-b border-slate-800">
                    {analytics?.dailyRevenue && analytics.dailyRevenue.length > 0 ? (
                      analytics.dailyRevenue.map((d, i) => {
                        const maxVal = Math.max(...analytics.dailyRevenue.map(x => Number(x.total_revenue) || 1));
                        const heightPct = Math.max(15, Math.round(((Number(d.total_revenue) || 0) / maxVal) * 100));
                        return (
                          <div key={i} className="flex-1 flex flex-col items-center gap-2 group">
                            <span className="text-[10px] font-bold text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                              â‚¹{Math.round(d.total_revenue)}
                            </span>
                            <div
                              style={{ height: `${heightPct}%` }}
                              className="w-full bg-gradient-to-t from-purple-700 to-indigo-500 rounded-t-xl group-hover:from-purple-500 group-hover:to-snakky-500 transition-all shadow-md shadow-purple-600/20"
                            />
                            <span className="text-[11px] font-bold text-slate-300 mt-2">{d.day || d.date.slice(5)}</span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs">
                        No revenue recorded in the last 7 days.
                      </div>
                    )}
                  </div>
                </div>

                {/* Top Performing Restaurants */}
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-black text-white mb-1">Top Restaurants</h3>
                    <p className="text-xs text-slate-400 mb-4">Ranked by verified sales GMV</p>

                    <div className="space-y-3">
                      {analytics?.topRestaurants && analytics.topRestaurants.map((r, idx) => (
                        <div key={r.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-800/50 border border-slate-800">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-black text-purple-400 w-4">{idx + 1}.</span>
                            <div>
                              <p className="text-xs font-bold text-white truncate max-w-[120px]">{r.name}</p>
                              <p className="text-[10px] text-slate-400">{r.total_orders || 0} orders â€¢ {r.city}</p>
                            </div>
                          </div>
                          <span className="text-xs font-black text-emerald-400">
                            â‚¹{Number(r.total_revenue || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveSection('restaurants')}
                    className="mt-4 w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-purple-300 transition-colors"
                  >
                    View All {restaurants.length} Restaurants â†’
                  </button>
                </div>

              </div>

              {/* RECENT PLATFORM ORDERS TABLE */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-black text-white">Live Platform Orders Feed</h3>
                  <button
                    onClick={() => setActiveSection('orders')}
                    className="text-xs font-bold text-purple-400 hover:text-purple-300"
                  >
                    Manage All Orders â†’
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                        <th className="pb-3">Order ID</th>
                        <th className="pb-3">Customer</th>
                        <th className="pb-3">Restaurant</th>
                        <th className="pb-3">Total</th>
                        <th className="pb-3">Payment</th>
                        <th className="pb-3">Status</th>
                        <th className="pb-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                      {orders.slice(0, 5).map(o => (
                        <tr key={o.id} className="hover:bg-slate-800/30">
                          <td className="py-3 font-mono font-bold text-purple-300">{o.order_number}</td>
                          <td className="py-3 font-bold text-white">{o.customer_name}</td>
                          <td className="py-3">{o.restaurant_name}</td>
                          <td className="py-3 font-bold text-emerald-400">â‚¹{o.grand_total}</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${o.payment_status === 'paid' ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30' : 'bg-amber-950 text-amber-400 border border-amber-500/30'
                              }`}>
                              {o.payment_status}
                            </span>
                          </td>
                          <td className="py-3">
                            <span className="capitalize px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                              {o.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <button
                              onClick={() => setSelectedOrderDetails(o)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-purple-300"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 2: CUSTOMERS MANAGEMENT */}
          {/* ========================================================================= */}
          {activeSection === 'customers' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Registered Customer Accounts</h2>
                  <p className="text-xs text-slate-400">Total {customers.length} registered customers stored in MySQL</p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search name, email, phone..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/90 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-6">Customer</th>
                      <th className="py-3.5 px-4">Contact Info</th>
                      <th className="py-3.5 px-4">Total Orders</th>
                      <th className="py-3.5 px-4">Lifetime Spend</th>
                      <th className="py-3.5 px-4">Joined Date</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                    {customers
                      .filter(c => !customerSearch || c.name.toLowerCase().includes(customerSearch.toLowerCase()) || c.email.toLowerCase().includes(customerSearch.toLowerCase()))
                      .map(c => (
                        <tr key={c.id} className="hover:bg-slate-800/30">
                          <td className="py-3.5 px-6">
                            <div className="flex items-center gap-3">
                              <img src={c.avatar || 'https://api.dicebear.com/7.x/initials/svg?seed=User'} alt={c.name} className="w-8 h-8 rounded-full object-cover" />
                              <div>
                                <span className="font-bold text-white block">{c.name}</span>
                                <span className="text-[10px] text-slate-400 font-mono">UID: #{c.id}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="text-[11px]">{c.email}</div>
                            <div className="text-[10px] text-slate-400">{c.phone || 'No phone'}</div>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-white">{c.order_count || 0}</td>
                          <td className="py-3.5 px-4 font-black text-emerald-400">â‚¹{c.total_spent || 0}</td>
                          <td className="py-3.5 px-4 text-slate-400 text-[11px]">{new Date(c.created_at).toLocaleDateString()}</td>
                          <td className="py-3.5 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${c.status === 'blocked' ? 'bg-red-950 text-red-400 border border-red-500/30' : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                              }`}>
                              {c.status || 'active'}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-right space-x-2">
                            <button
                              onClick={() => handleViewCustomer(c.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-purple-300"
                            >
                              Profile
                            </button>
                            <button
                              onClick={() => handleToggleCustomerStatus(c.id, c.status)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold ${c.status === 'blocked' ? 'bg-emerald-950 text-emerald-300 hover:bg-emerald-900' : 'bg-red-950 text-red-300 hover:bg-red-900'
                                }`}
                            >
                              {c.status === 'blocked' ? 'Unblock' : 'Block'}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 3: RESTAURANTS MANAGEMENT */}
          {/* ========================================================================= */}
          {activeSection === 'restaurants' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Restaurants Management</h2>
                  <p className="text-xs text-slate-400">Total {restaurants.length} registered food partners with full commission control</p>
                </div>
                <button
                  onClick={() => setNewRestModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-4 h-4" />
                  <span>Onboard New Restaurant</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {restaurants.map(r => (
                  <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden flex flex-col justify-between shadow-sm">
                    <div>
                      <div className="relative h-36">
                        <img src={r.banner_url} alt={r.name} className="w-full h-full object-cover" />
                        <div className="absolute top-3 left-3 bg-slate-950/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] font-bold text-white border border-slate-700">
                          {r.city}
                        </div>
                        <div className="absolute top-3 right-3 flex items-center gap-1 bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full text-xs font-black shadow-md">
                          <Star className="w-3 h-3 fill-slate-950" />
                          <span>{r.rating || 4.5}</span>
                        </div>
                      </div>

                      <div className="p-5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-black text-base text-white">{r.name}</h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">{r.address}</p>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${r.is_approved ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30' : 'bg-red-950 text-red-400 border border-red-500/30'
                            }`}>
                            {r.is_approved ? 'Active' : 'Suspended'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-800 text-xs">
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Commission</span>
                            <p className="font-black text-purple-400">{r.commission_rate || 15}%</p>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Menu Items</span>
                            <p className="font-bold text-white">{r.item_count || 0} dishes</p>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Lifetime GMV</span>
                            <p className="font-black text-emerald-400">â‚¹{r.total_revenue || 0}</p>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Owner</span>
                            <p className="font-medium text-slate-300 truncate">{r.owner_name}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between gap-2">
                      <button
                        onClick={() => handleToggleApproveRestaurant(r.id, r.is_approved)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-colors ${r.is_approved ? 'bg-amber-950/70 hover:bg-amber-900 text-amber-300' : 'bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300'
                          }`}
                      >
                        {r.is_approved ? 'Suspend Partner' : 'Approve Partner'}
                      </button>
                      <button
                        onClick={() => setEditRestModal(r)}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                        title="Edit Details"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteRestaurant(r.id)}
                        className="p-2 rounded-xl bg-red-950/50 hover:bg-red-900 text-red-300"
                        title="Delete Restaurant"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 4: FOOD MANAGEMENT */}
          {/* ========================================================================= */}
          {activeSection === 'foods' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Food Catalog Management</h2>
                  <p className="text-xs text-slate-400">Manage dishes, ingredients, pricing & availability across all kitchens</p>
                </div>
                <button
                  onClick={() => setNewFoodModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Food Item</span>
                </button>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={foodSearch}
                    onChange={(e) => setFoodSearch(e.target.value)}
                    placeholder="Search dish or ingredients..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <select
                  value={foodRestFilter}
                  onChange={(e) => setFoodRestFilter(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none"
                >
                  <option value="">All Restaurants</option>
                  {restaurants.map(r => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>

              {/* Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-6">Food Item</th>
                      <th className="py-3.5 px-4">Restaurant</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Price</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4">Availability</th>
                      <th className="py-3.5 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                    {foodItems
                      .filter(f => !foodSearch || f.name.toLowerCase().includes(foodSearch.toLowerCase()))
                      .filter(f => !foodRestFilter || String(f.restaurant_id) === String(foodRestFilter))
                      .map(f => (
                        <tr key={f.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-6">
                            <div className="flex items-center gap-3">
                              <img src={f.image_url} alt={f.name} className="w-10 h-10 rounded-xl object-cover shrink-0" />
                              <div>
                                <span className="font-bold text-white block">{f.name}</span>
                                <span className="text-[10px] text-slate-400 line-clamp-1">{f.description}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-300">{f.restaurant_name}</td>
                          <td className="py-3 px-4 text-slate-400">{f.category_name}</td>
                          <td className="py-3 px-4 font-black text-emerald-400">â‚¹{f.price}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${f.is_veg ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'
                              }`}>
                              {f.is_veg ? 'VEG' : 'NON-VEG'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              onClick={() => handleToggleFoodAvailable(f.id, f.is_available)}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase transition-colors ${f.is_available ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                                }`}
                            >
                              {f.is_available ? 'Available' : 'Sold Out'}
                            </button>
                          </td>
                          <td className="py-3 px-6 text-right space-x-2">
                            <button
                              onClick={() => setEditFoodModal(f)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteFood(f.id)}
                              className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 5: CATEGORIES */}
          {/* ========================================================================= */}
          {activeSection === 'categories' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Food Categories</h2>
                  <p className="text-xs text-slate-400">Manage cuisine categories, visual thumbnails & homepage taxonomy</p>
                </div>
                <button
                  onClick={() => setNewCatModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Category</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {categories.map(c => (
                  <div key={c.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-4 flex flex-col items-center text-center relative group">
                    <button
                      onClick={() => handleDeleteCategory(c.id)}
                      className="absolute top-3 right-3 p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <img src={c.image_url} alt={c.name} className="w-20 h-20 rounded-2xl object-cover mb-3 shadow-md" />
                    <h4 className="font-black text-sm text-white">{c.name}</h4>
                    <p className="text-[10px] text-slate-400 mt-1">{c.item_count || 0} active dishes</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 6: ORDERS MANAGEMENT & LIVE DISPATCH */}
          {/* ========================================================================= */}
          {activeSection === 'orders' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Orders & Live Dispatch Monitor</h2>
                  <p className="text-xs text-slate-400">Total {orders.length} real-time platform orders</p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending_payment">Pending Payment</option>
                    <option value="placed">Placed</option>
                    <option value="accepted">Accepted</option>
                    <option value="preparing">Preparing</option>
                    <option value="ready_for_pickup">Ready for Pickup</option>
                    <option value="delivery_partner_assigned">Rider Assigned</option>
                    <option value="out_for_delivery">Out for Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-6">Order ID</th>
                      <th className="py-3.5 px-4">Customer</th>
                      <th className="py-3.5 px-4">Restaurant</th>
                      <th className="py-3.5 px-4">Items Summary</th>
                      <th className="py-3.5 px-4">Grand Total</th>
                      <th className="py-3.5 px-4">Payment</th>
                      <th className="py-3.5 px-4">Rider</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                    {orders
                      .filter(o => orderStatusFilter === 'all' || o.status === orderStatusFilter)
                      .map(o => {
                        const payBadge = getPaymentBadgeMeta(o.payment_method, o.payment_status);
                        return (
                          <tr key={o.id} className="hover:bg-slate-800/30">
                            <td className="py-3.5 px-6 font-mono font-bold text-purple-300">#{o.order_number}</td>
                            <td className="py-3.5 px-4">
                              <span className="font-bold text-white block">{o.customer_name}</span>
                              <span className="text-[10px] text-slate-400">{o.customer_phone || o.customer_email}</span>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-200">{o.restaurant_name}</td>
                            <td className="py-3.5 px-4 max-w-xs truncate text-[11px] text-slate-400">
                              {o.items?.map(it => `${it.quantity}x ${it.name}`).join(', ') || 'Item snapshot'}
                            </td>
                            <td className="py-3.5 px-4 font-black text-emerald-400">â‚¹{o.grand_total}</td>
                            <td className="py-3.5 px-4">
                              <span className="text-[10px] font-bold text-slate-300 block mb-0.5">{o.payment_method}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${payBadge.darkClass}`}>
                                {payBadge.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {o.delivery_partner_name ? (
                                <span className="text-indigo-400 font-bold">{o.delivery_partner_name}</span>
                              ) : (
                                <select
                                  onChange={(e) => handleAssignRider(o.id, e.target.value)}
                                  defaultValue=""
                                  className="bg-slate-800 border border-slate-700 rounded-lg text-[10px] px-2 py-1 text-slate-300 focus:outline-none"
                                >
                                  <option value="" disabled>Assign Rider</option>
                                  {deliveryPartners.map(dp => (
                                    <option key={dp.id} value={dp.id}>{dp.name} ({dp.vehicle_type})</option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <select
                                value={o.status}
                                onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value)}
                                disabled={o.status === 'pending_payment'}
                                className="bg-slate-800 border border-slate-700 rounded-lg text-[10px] font-bold px-2 py-1 text-purple-300 focus:outline-none uppercase disabled:opacity-60"
                              >
                                {o.status === 'pending_payment' && <option value="pending_payment">Pending Payment</option>}
                                <option value="placed">Placed</option>
                                <option value="accepted">Accepted</option>
                                <option value="preparing">Preparing</option>
                                <option value="ready_for_pickup">Ready for Pickup</option>
                                <option value="delivery_partner_assigned">Rider Assigned</option>
                                <option value="out_for_delivery">Out for Delivery</option>
                                <option value="delivered">Delivered</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </td>
                            <td className="py-3.5 px-6 text-right space-x-2">
                              <button
                                onClick={() => setSelectedOrderDetails(o)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-purple-300 text-xs font-bold"
                              >
                                Inspect
                              </button>
                              {o.status !== 'cancelled' && (
                                <button
                                  onClick={() => handleCancelOrder(o.id)}
                                  className="px-2.5 py-1 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 text-xs font-bold"
                                >
                                  Cancel
                                </button>
                              )}
                              {o.payment_status === 'paid' && (
                                <button
                                  onClick={() => handleRefundOrder(o.id)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900 text-amber-300 text-xs font-bold"
                                >
                                  Refund
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 7: DELIVERY PARTNERS */}
          {/* ========================================================================= */}
          {activeSection === 'partners' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div>
                <h2 className="text-xl font-black text-white">Delivery Fleet Management</h2>
                <p className="text-xs text-slate-400">Total {deliveryPartners.length} registered riders with live status tracking</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {deliveryPartners.map(dp => (
                  <div key={dp.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <img src={dp.avatar || 'https://api.dicebear.com/7.x/initials/svg?seed=Rider'} alt={dp.name} className="w-12 h-12 rounded-2xl object-cover" />
                          <div>
                            <h4 className="font-bold text-white text-base">{dp.name}</h4>
                            <p className="text-xs text-slate-400">{dp.phone}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${dp.is_online ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                          }`}>
                          {dp.is_online ? 'Online' : 'Offline'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 mt-6 pt-4 border-t border-slate-800 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Vehicle</span>
                          <p className="font-bold text-white">{dp.vehicle_type} ({dp.vehicle_number || 'KA-01-XX'})</p>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Rating</span>
                          <p className="font-black text-amber-400 flex items-center gap-1">
                            <Star className="w-3 h-3 fill-amber-400" />
                            <span>{dp.rating || 4.8}</span>
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Deliveries</span>
                          <p className="font-black text-purple-400">{dp.total_deliveries || 0} completed</p>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Earnings</span>
                          <p className="font-black text-emerald-400">â‚¹{dp.total_earnings || 0}</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-800 flex gap-2">
                      <button
                        onClick={async () => {
                          await api.updateDeliveryPartnerStatus(dp.id, { is_online: !dp.is_online });
                          showToast(`Rider set to ${!dp.is_online ? 'Online' : 'Offline'}`);
                          loadAllData();
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold ${dp.is_online ? 'bg-amber-950/60 text-amber-300' : 'bg-emerald-950/60 text-emerald-300'
                          }`}
                      >
                        {dp.is_online ? 'Toggle Offline' : 'Set Online'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 8: PAYMENTS & REVENUE BREAKDOWN */}
          {/* ========================================================================= */}
          {activeSection === 'payments' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white flex items-center gap-2">
                    <CreditCard className="w-6 h-6 text-purple-400" />
                    <span>Payment Gateway & Revenue Management</span>
                  </h2>
                  <p className="text-xs text-slate-400">Live Razorpay verification, dynamic UPI settings, and customer manual payment queue</p>
                </div>

                {/* Sub Tab Switcher */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-2xl">
                  <button
                    onClick={() => setPaymentSubTab('transactions')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${paymentSubTab === 'transactions'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    Transactions & GMV
                  </button>

                  <button
                    onClick={() => setPaymentSubTab('manual_queue')}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${paymentSubTab === 'manual_queue'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    <span>Manual UPI Submissions</span>
                    {paymentMetrics?.pending_manual_submissions > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-slate-950 animate-pulse">
                        {paymentMetrics.pending_manual_submissions}
                      </span>
                    )}
                  </button>

                  <button
                    onClick={() => setPaymentSubTab('upi_control')}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${paymentSubTab === 'upi_control'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>UPI & Gateway Settings</span>
                  </button>

                  <button
                    onClick={() => setPaymentSubTab('audit_logs')}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${paymentSubTab === 'audit_logs'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    <span>Audit Logs</span>
                  </button>
                </div>
              </div>

              {/* VIEW 1: TRANSACTIONS & GMV BREAKDOWN */}
              {paymentSubTab === 'transactions' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  {/* Verified Metrics Cards from MySQL */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Verified Revenue</span>
                      <div className="text-2xl font-black text-emerald-400 mt-1">
                        â‚¹{(paymentMetrics?.total_revenue ?? (revenueData?.grossGmv || 0)).toLocaleString()}
                      </div>
                      <span className="text-[10px] text-emerald-500/80 font-medium">100% captured & verified</span>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Successful Online</span>
                      <div className="text-2xl font-black text-white mt-1">
                        {paymentMetrics?.online_paid_count ?? payments.filter(p => p.status === 'paid' && p.payment_method !== 'COD').length}
                      </div>
                      <span className="text-[10px] text-purple-400 font-medium">
                        {paymentMetrics?.paid_count ?? payments.filter(p => p.status === 'paid').length} total paid
                      </span>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Pending Payments</span>
                      <div className="text-2xl font-black text-amber-400 mt-1">
                        {paymentMetrics?.pending_count ?? payments.filter(p => p.status === 'pending' || p.status === 'pending_verification').length}
                      </div>
                      <span className="text-[10px] text-amber-400/80 font-medium">
                        â‚¹{(paymentMetrics?.pending_amount ?? 0).toLocaleString()} volume
                      </span>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Failed Payments</span>
                      <div className="text-2xl font-black text-red-400 mt-1">
                        {paymentMetrics?.failed_count ?? payments.filter(p => p.status === 'failed').length}
                      </div>
                      <span className="text-[10px] text-red-400/80 font-medium">Declined / Signature error</span>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">COD Orders</span>
                      <div className="text-2xl font-black text-orange-400 mt-1">
                        {paymentMetrics?.cod_count ?? payments.filter(p => p.payment_method === 'COD').length}
                      </div>
                      <span className="text-[10px] text-orange-400/80 font-medium">
                        {paymentMetrics?.cod_pending_count ?? 0} pending (â‚¹{(paymentMetrics?.cod_pending_amount ?? 0).toLocaleString()})
                      </span>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Refunded Payments</span>
                      <div className="text-2xl font-black text-slate-300 mt-1">
                        {paymentMetrics?.refunded_count ?? payments.filter(p => p.status === 'refunded').length}
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium">
                        â‚¹{(paymentMetrics?.refunded_amount ?? 0).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="relative w-full sm:w-80">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={paymentSearch}
                        onChange={(e) => setPaymentSearch(e.target.value)}
                        placeholder="Search by order #, customer, txn ID, phone..."
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                      />
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <select
                        value={paymentStatusFilter}
                        onChange={(e) => setPaymentStatusFilter(e.target.value)}
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500 font-medium"
                      >
                        <option value="all">All Statuses</option>
                        <option value="paid">Paid</option>
                        <option value="pending_verification">Pending Verification</option>
                        <option value="pending">Pending</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>

                      <select
                        value={paymentMethodFilter}
                        onChange={(e) => setPaymentMethodFilter(e.target.value)}
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500 font-medium"
                      >
                        <option value="all">All Methods</option>
                        <option value="RAZORPAY">Razorpay Gateway</option>
                        <option value="UPI">Direct UPI</option>
                        <option value="COD">Cash on Delivery</option>
                        <option value="CARD">Card</option>
                        <option value="NETBANKING">Netbanking</option>
                      </select>

                      <button
                        onClick={loadAllData}
                        className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors"
                        title="Refresh payment data"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Transaction Table */}
                  <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                            <th className="py-3.5 px-6">Payment ID</th>
                            <th className="py-3.5 px-4">Order #</th>
                            <th className="py-3.5 px-4">Customer</th>
                            <th className="py-3.5 px-4">Phone</th>
                            <th className="py-3.5 px-4">Method</th>
                            <th className="py-3.5 px-4">Amount</th>
                            <th className="py-3.5 px-4">Razorpay Order ID</th>
                            <th className="py-3.5 px-4">Transaction ID</th>
                            <th className="py-3.5 px-4">Verification</th>
                            <th className="py-3.5 px-4">Status</th>
                            <th className="py-3.5 px-4">Date & Time</th>
                            <th className="py-3.5 px-6 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                          {payments
                            .filter(p => {
                              if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;
                              if (paymentMethodFilter !== 'all' && p.payment_method?.toUpperCase() !== paymentMethodFilter) return false;
                              if (paymentSearch) {
                                const q = paymentSearch.toLowerCase();
                                const ord = (p.order_number || '').toLowerCase();
                                const cust = (p.customer_name || '').toLowerCase();
                                const phone = (p.customer_phone || '').toLowerCase();
                                const txn = (p.gateway_payment_id || p.razorpay_payment_id || p.gateway_order_id || p.razorpay_order_id || '').toLowerCase();
                                if (!ord.includes(q) && !cust.includes(q) && !phone.includes(q) && !txn.includes(q)) return false;
                              }
                              return true;
                            })
                            .map(p => {
                              const badge = getPaymentBadgeMeta(p.payment_method, p.status);
                              const gwOrdId = p.gateway_order_id || p.razorpay_order_id;
                              const gwPayId = p.gateway_payment_id || p.razorpay_payment_id;
                              return (
                                <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                                  <td className="py-3.5 px-6 font-mono text-[11px] text-slate-400">PAY#{p.id}</td>
                                  <td className="py-3.5 px-4 font-mono font-bold text-purple-300">{p.order_number}</td>
                                  <td className="py-3.5 px-4 font-bold text-white">{p.customer_name}</td>
                                  <td className="py-3.5 px-4 text-slate-300 font-mono text-[11px]">{p.customer_phone || 'â€”'}</td>
                                  <td className="py-3.5 px-4">
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-200">
                                      {p.payment_method}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 font-black text-emerald-400">â‚¹{p.amount}</td>
                                  <td className="py-3.5 px-4 font-mono text-[10px] text-slate-400 max-w-[130px] truncate" title={gwOrdId || 'N/A'}>
                                    {gwOrdId || 'â€”'}
                                  </td>
                                  <td className="py-3.5 px-4 font-mono text-[10px] text-purple-300 max-w-[130px] truncate" title={gwPayId || 'N/A'}>
                                    {gwPayId || 'â€”'}
                                  </td>
                                  <td className="py-3.5 px-4 text-[10px] font-mono text-slate-300">
                                    {p.verification_status || (p.payment_method === 'COD' ? 'cod_pending' : 'pending')}
                                    {p.signature_verified ? ' âœ“' : ''}
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${badge.darkClass}`}>
                                      {badge.label}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-400 text-[11px] whitespace-nowrap">
                                    {new Date(p.created_at).toLocaleString()}
                                  </td>
                                  <td className="py-3.5 px-6 text-right">
                                    <button
                                      onClick={() => setSelectedTransaction(p)}
                                      className="p-1.5 bg-slate-800 hover:bg-purple-600 text-slate-300 hover:text-white rounded-lg transition-colors"
                                      title="View full payment details"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW 2: MANUAL UPI SUBMISSIONS REVIEW QUEUE */}
              {paymentSubTab === 'manual_queue' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div>
                      <h3 className="text-base font-black text-white flex items-center gap-2">
                        <Smartphone className="w-5 h-5 text-amber-400" />
                        <span>Manual UPI Payment Submissions</span>
                      </h3>
                      <p className="text-xs text-slate-400">Review customer UTR references & uploaded payment screenshots. Approve or reject with audit trail.</p>
                    </div>
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-950 text-amber-300 border border-amber-500/30">
                      {manualSubmissions.filter(s => s.status === 'pending').length} Pending Review
                    </span>
                  </div>

                  {manualSubmissions.length === 0 ? (
                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-400">
                      <Smartphone className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                      <p className="text-sm font-bold text-white">No manual UPI submissions found</p>
                      <p className="text-xs text-slate-500 mt-1">Customer manual payments with screenshot uploads will appear here for verification.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {manualSubmissions.map(sub => (
                        <div key={sub.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 hover:border-slate-700 transition-all">
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-black text-purple-300 text-sm">#{sub.order_number}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${sub.status === 'approved'
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/20'
                                  : sub.status === 'rejected'
                                    ? 'bg-red-950 text-red-400 border border-red-500/20'
                                    : 'bg-amber-950 text-amber-300 border border-amber-500/30 animate-pulse'
                                  }`}>
                                  {sub.status}
                                </span>
                              </div>
                              <span className="text-xs font-bold text-white block mt-1">{sub.customer_name}</span>
                              <span className="text-[11px] text-slate-400 block">{sub.customer_phone} â€¢ {sub.customer_email}</span>
                            </div>

                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block font-medium">Claimed Amount</span>
                              <span className="text-lg font-black text-emerald-400">â‚¹{sub.amount}</span>
                            </div>
                          </div>

                          <div className="bg-slate-950 rounded-2xl p-3 border border-slate-850 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-400">UTR / Ref Number:</span>
                              <code className="font-mono font-bold text-purple-300 bg-purple-950/60 px-2 py-0.5 rounded border border-purple-500/20">
                                {sub.utr_reference}
                              </code>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-400">UPI ID Used:</span>
                              <span className="font-mono text-slate-300">{sub.upi_id_used || 'Default VPA'}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-400">Submitted At:</span>
                              <span className="text-slate-400">{new Date(sub.created_at).toLocaleString()}</span>
                            </div>
                            {sub.admin_notes && (
                              <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                                <span className="font-bold text-slate-300">Admin Notes: </span>
                                <span>{sub.admin_notes}</span>
                              </div>
                            )}
                          </div>

                          {/* Screenshot preview if uploaded */}
                          {sub.screenshot_url && (
                            <div className="flex items-center gap-3 bg-slate-950/60 p-2.5 rounded-2xl border border-slate-800">
                              <img
                                src={resolveAssetUrl(sub.screenshot_url)}
                                alt="Payment Screenshot"
                                className="w-16 h-16 object-cover rounded-xl border border-slate-700 cursor-pointer hover:opacity-80 transition-opacity"
                                onClick={() => setSelectedScreenshotModal(resolveAssetUrl(sub.screenshot_url))}
                              />
                              <div className="flex-1">
                                <span className="text-xs font-bold text-white block">Payment Screenshot Attached</span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedScreenshotModal(resolveAssetUrl(sub.screenshot_url))}
                                  className="text-[11px] text-purple-400 hover:text-purple-300 font-medium underline mt-0.5"
                                >
                                  View full screenshot ðŸ”
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Actions: Approve / Reject */}
                          {sub.status === 'pending' && (
                            <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleApproveManualPayment(sub.id)}
                                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                                <span>Approve Payment</span>
                              </button>

                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => {
                                  setRejectModalData(sub);
                                  setRejectReason('');
                                }}
                                className="py-2.5 px-4 rounded-xl bg-red-950/80 hover:bg-red-900 text-red-300 border border-red-500/20 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                                <span>Reject</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 3: UPI & PAYMENT GATEWAY CONTROLS */}
              {paymentSubTab === 'upi_control' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                    {/* Left Form: UPI VPA & Merchant Name */}
                    <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
                      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                        <div>
                          <h3 className="text-base font-black text-white flex items-center gap-2">
                            <Smartphone className="w-5 h-5 text-purple-400" />
                            <span>Platform UPI Configuration</span>
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">Control the exact UPI ID, Payee Name & QR Code shown to customers</p>
                        </div>
                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-950 text-purple-300 border border-purple-500/30 uppercase">
                          Dynamic VPA
                        </span>
                      </div>

                      <form onSubmit={handleSaveSettings} className="space-y-5">

                        {/* Primary UPI ID (VPA) */}
                        <div>
                          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
                            Platform Master UPI ID / VPA
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              required
                              value={settings.upi_id || '8123670980-2@ibl'}
                              onChange={(e) => setSettings({ ...settings, upi_id: e.target.value.trim() })}
                              placeholder="e.g. 8123670980-2@ibl / admin@upi"
                              className="w-full bg-slate-950 border border-slate-700 focus:border-purple-500 rounded-xl px-4 py-3 text-sm font-mono text-purple-300 font-bold focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all"
                            />
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">
                            Virtual Payment Address where customer payments are directed. Can be any valid bank UPI ID (HDFC, ICICI, SBI, Axis, Paytm).
                          </p>
                        </div>

                        {/* Payee / Merchant Display Name */}
                        <div>
                          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
                            Merchant / Payee Business Name
                          </label>
                          <input
                            type="text"
                            required
                            value={settings.upi_merchant_name || 'SNAKKY TECHNOLOGIES PVT LTD'}
                            onChange={(e) => setSettings({ ...settings, upi_merchant_name: e.target.value })}
                            placeholder="e.g. SNAKKY FOODS PRIVATE LIMITED"
                            className="w-full bg-slate-950 border border-slate-700 focus:border-purple-500 rounded-xl px-4 py-3 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all"
                          />
                          <p className="text-[11px] text-slate-400 mt-1">
                            Appears on the customer's UPI app screen (GPay, PhonePe, Paytm, BHIM) as the verified receiver.
                          </p>
                        </div>

                        {/* Payment Instructions for Checkout */}
                        <div>
                          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
                            Checkout Payment Instructions
                          </label>
                          <textarea
                            rows={3}
                            value={settings.payment_instructions || 'Scan the QR code or pay to the UPI ID. Once paid, enter your 12-digit UPI reference (UTR) for instant verification.'}
                            onChange={(e) => setSettings({ ...settings, payment_instructions: e.target.value })}
                            placeholder="Instructions displayed to customers during checkout..."
                            className="w-full bg-slate-950 border border-slate-700 focus:border-purple-500 rounded-xl p-3 text-xs text-slate-200 focus:outline-none"
                          />
                        </div>

                        {/* QR Code Upload / Replace */}
                        <div className="pt-2 border-t border-slate-800">
                          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
                            Upload or Replace UPI QR Code Image
                          </label>
                          <div className="flex items-center gap-3">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleQrUpload}
                              className="text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-purple-600 file:text-white hover:file:bg-purple-500 cursor-pointer"
                            />
                            {settings.upi_qr_image && (
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-emerald-400 font-bold">âœ“ Custom QR Active</span>
                                <button
                                  type="button"
                                  onClick={() => setSettings({ ...settings, upi_qr_image: '' })}
                                  className="text-[10px] text-red-400 hover:text-red-300 underline"
                                >
                                  Clear
                                </button>
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">Upload your official merchant QR code image from your bank or payment aggregator.</p>
                        </div>

                        {/* Razorpay Gateway API Credentials */}
                        <div className="pt-2 border-t border-slate-800 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                              <CreditCard className="w-4 h-4 text-purple-400" />
                              <span>Razorpay Gateway API Configuration</span>
                            </span>
                            <span className="text-[10px] font-mono bg-purple-950 text-purple-300 px-2 py-0.5 rounded border border-purple-500/30">
                              HMAC-SHA256
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-400 mb-1">Active RAZORPAY_KEY_ID (Public)</label>
                              <input
                                type="text"
                                readOnly
                                value={settings.razorpay_key_id || 'rzp_test_REPLACE_ME'}
                                className="w-full bg-slate-950/70 border border-slate-800 font-mono text-purple-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none"
                              />
                            </div>
                            <div className="flex flex-col justify-center p-3 rounded-xl bg-slate-950 border border-slate-800">
                              <span className="text-[11px] font-bold text-emerald-400">ðŸ”’ Secret Keys Server-Protected</span>
                              <span className="text-[10px] text-slate-400 mt-0.5">
                                RAZORPAY_KEY_SECRET & WEBHOOK_SECRET stay exclusively in backend <code>.env</code>.
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Toggles Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">

                          {/* Manual UPI Payments */}
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                            <div>
                              <span className="font-bold text-xs text-white block">Manual UPI Payments</span>
                              <span className="text-[10px] text-slate-400">Allow customer UTR + Screenshot</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSettings({
                                ...settings,
                                manual_upi_enabled: settings.manual_upi_enabled === 'false' ? 'true' : 'false'
                              })}
                              className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${settings.manual_upi_enabled !== 'false' ? 'bg-emerald-600 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                            >
                              <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                            </button>
                          </div>

                          {/* Razorpay Checkout Gateway */}
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                            <div>
                              <span className="font-bold text-xs text-white block">Razorpay Checkout</span>
                              <span className="text-[10px] text-slate-400">Standard instant card & UPI</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSettings({
                                ...settings,
                                razorpay_enabled: settings.razorpay_enabled === 'false' ? 'true' : 'false'
                              })}
                              className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${settings.razorpay_enabled !== 'false' ? 'bg-purple-600 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                            >
                              <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                            </button>
                          </div>

                          {/* Cash On Delivery Toggle */}
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                            <div>
                              <span className="font-bold text-xs text-white block">Cash on Delivery (COD)</span>
                              <span className="text-[10px] text-slate-400">Doorstep payment</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSettings({
                                ...settings,
                                cod_enabled: settings.cod_enabled === 'false' ? 'true' : 'false'
                              })}
                              className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${settings.cod_enabled !== 'false' ? 'bg-emerald-600 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                            >
                              <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                            </button>
                          </div>

                          {/* Cards & Netbanking Toggle */}
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                            <div>
                              <span className="font-bold text-xs text-white block">Cards & Net Banking</span>
                              <span className="text-[10px] text-slate-400">Direct debit & netbanking</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSettings({
                                ...settings,
                                card_enabled: settings.card_enabled === 'false' ? 'true' : 'false',
                                netbanking_enabled: settings.netbanking_enabled === 'false' ? 'true' : 'false'
                              })}
                              className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${settings.card_enabled !== 'false' ? 'bg-emerald-600 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                            >
                              <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                            </button>
                          </div>

                        </div>

                        {/* Submit Button */}
                        <div className="pt-2">
                          <button
                            type="submit"
                            disabled={actionLoading}
                            className="py-3 px-6 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-xs text-white shadow-lg shadow-purple-600/30 flex items-center gap-2 transition-all cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>Save UPI & Payment Gateway Settings</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Right Card: Live Interactive QR Code Preview */}
                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-between text-center relative overflow-hidden">
                      <div className="w-full">
                        <div className="flex items-center justify-center gap-2 mb-2">
                          <span className="text-[10px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2.5 py-0.5 rounded-full">
                            Live Customer Preview
                          </span>
                        </div>
                        <h4 className="text-sm font-black text-white">Interactive QR Code</h4>
                        <p className="text-[11px] text-slate-400 mt-1 max-w-xs mx-auto">
                          Generated in real-time from your configured UPI ID and merchant name
                        </p>

                        {/* Scannable QR Code */}
                        <div className="mt-5 p-4 bg-white rounded-3xl shadow-xl inline-block border-4 border-purple-500/20">
                          {settings.upi_qr_image ? (
                            <img
                              src={resolveAssetUrl(settings.upi_qr_image)}
                              alt="Uploaded Merchant QR Code"
                              className="w-40 h-40 object-contain rounded-xl"
                            />
                          ) : (
                            <img
                              src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${encodeURIComponent(
                                `upi://pay?pa=${settings.upi_id || '8123670980-2@ibl'}&pn=${encodeURIComponent(settings.upi_merchant_name || 'SNAKKY TECHNOLOGIES')}&am=499&cu=INR&tn=SnakkyAdminTest`
                              )}`}
                              alt="Admin UPI QR Code"
                              className="w-40 h-40 object-contain rounded-xl"
                            />
                          )}
                        </div>

                        <div className="mt-4 space-y-1">
                          <div className="text-xs font-mono font-bold text-purple-300 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 inline-block">
                            {settings.upi_id || '8123670980-2@ibl'}
                          </div>
                          <div className="text-[11px] font-bold text-slate-300">
                            {settings.upi_merchant_name || 'SNAKKY TECHNOLOGIES PVT LTD'}
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 p-3 rounded-2xl bg-purple-950/40 border border-purple-500/20 text-[10px] text-purple-200 w-full text-left">
                        <span className="font-bold block mb-0.5">ðŸ“± Mobile Scan Verification:</span>
                        <span>Open Google Pay, PhonePe, or Paytm camera on your phone to scan and test this live QR code.</span>
                      </div>
                    </div>

                  </div>
                </div>
              )}

              {/* VIEW 4: PAYMENT AUDIT LOGS */}
              {paymentSubTab === 'audit_logs' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div>
                      <h3 className="text-base font-black text-white">Payment Audit Logs</h3>
                      <p className="text-xs text-slate-400">Cryptographic signatures, webhook payloads, and transaction lifecycle logs</p>
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                            <th className="py-3.5 px-6">Timestamp</th>
                            <th className="py-3.5 px-4">Order #</th>
                            <th className="py-3.5 px-4">Action</th>
                            <th className="py-3.5 px-4">Actor</th>
                            <th className="py-3.5 px-4">IP Address</th>
                            <th className="py-3.5 px-6">Event Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                          {paymentAuditLogs.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-slate-500">No payment audit logs recorded yet.</td>
                            </tr>
                          ) : (
                            paymentAuditLogs.map(log => (
                              <tr key={log.id} className="hover:bg-slate-800/30">
                                <td className="py-3 px-6 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                                  {new Date(log.created_at).toLocaleString()}
                                </td>
                                <td className="py-3 px-4 font-mono font-bold text-purple-300">
                                  {log.order_number || `#${log.order_id}`}
                                </td>
                                <td className="py-3 px-4">
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-950/80 text-purple-300 border border-purple-500/20 font-mono">
                                    {log.action}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-slate-300 text-[11px]">
                                  {log.performed_by} {log.user_name ? `(${log.user_name})` : ''}
                                </td>
                                <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{log.ip_address || '127.0.0.1'}</td>
                                <td className="py-3 px-6 font-mono text-[10px] text-slate-400 max-w-xs truncate" title={typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}>
                                  {typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 9: COUPONS & OFFERS */}
          {/* ========================================================================= */}
          {activeSection === 'coupons' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Coupons & Promotional Offers</h2>
                  <p className="text-xs text-slate-400">Manage promo codes, maximum discount caps & minimum carts</p>
                </div>
                <button
                  onClick={() => setNewCouponModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Coupon</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {coupons.map(cp => (
                  <div key={cp.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-black text-lg text-purple-400 tracking-wider">
                          {cp.code}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${cp.is_active ? 'bg-emerald-950 text-emerald-400' : 'bg-slate-800 text-slate-500'
                          }`}>
                          {cp.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-2">{cp.description}</p>

                      <div className="mt-4 pt-4 border-t border-slate-800 space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Discount Value:</span>
                          <span className="font-bold text-white">{cp.discount_type === 'PERCENTAGE' ? `${cp.discount_value}%` : `â‚¹${cp.discount_value}`}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Min Order:</span>
                          <span className="font-bold text-white">â‚¹{cp.min_order_value}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Max Cap:</span>
                          <span className="font-bold text-white">â‚¹{cp.max_discount}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDeleteCoupon(cp.id)}
                      className="mt-6 w-full py-1.5 rounded-xl bg-red-950/60 hover:bg-red-900 text-red-300 text-xs font-bold transition-colors"
                    >
                      Delete Coupon
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 10: WEBSITE MANAGEMENT & BANNERS */}
          {/* ========================================================================= */}
          {activeSection === 'website' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Homepage & Website Content</h2>
                  <p className="text-xs text-slate-400">Manage promotional carousel banners shown on customer store</p>
                </div>
                <button
                  onClick={() => setNewBannerModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Homepage Banner</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {banners.map(b => (
                  <div key={b.id} className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="relative h-40">
                        <img src={b.image_url} alt={b.title} className="w-full h-full object-cover" />
                        <span className="absolute top-3 left-3 bg-snakky-500 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase shadow">
                          {b.badge_text}
                        </span>
                      </div>
                      <div className="p-5">
                        <h4 className="font-bold text-white text-base">{b.title}</h4>
                        <p className="text-xs text-slate-400 mt-1">{b.subtitle}</p>
                      </div>
                    </div>

                    <div className="p-4 border-t border-slate-800 flex justify-between items-center">
                      <span className="text-[10px] text-slate-400">Order: {b.sort_order}</span>
                      <button
                        onClick={() => handleDeleteBanner(b.id)}
                        className="px-3 py-1 rounded-xl bg-red-950/60 hover:bg-red-900 text-red-300 text-xs font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 11: REVIEWS & COMPLAINTS */}
          {/* ========================================================================= */}
          {activeSection === 'reviews' && (
            <div className="space-y-8 animate-in fade-in duration-300">

              {/* Customer Complaints Section */}
              <div className="space-y-4">
                <h3 className="text-lg font-black text-white">Customer Support & Dispute Tickets</h3>
                <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                        <th className="py-3.5 px-6">Ticket ID</th>
                        <th className="py-3.5 px-4">Customer</th>
                        <th className="py-3.5 px-4">Subject</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Admin Response</th>
                        <th className="py-3.5 px-6 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                      {complaints.map(cmp => (
                        <tr key={cmp.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-6 font-mono text-purple-300">#TK-{cmp.id}</td>
                          <td className="py-3 px-4 font-bold text-white">{cmp.user_name}</td>
                          <td className="py-3 px-4">
                            <span className="block font-semibold text-white">{cmp.subject}</span>
                            <span className="text-[10px] text-slate-400">{cmp.message}</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${cmp.status === 'resolved' ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-400'
                              }`}>
                              {cmp.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-400 text-[11px] max-w-xs truncate">
                            {cmp.admin_response || 'Pending investigation'}
                          </td>
                          <td className="py-3 px-6 text-right">
                            <button
                              onClick={() => {
                                setComplaintModal(cmp);
                                setComplaintForm({ status: cmp.status, admin_response: cmp.admin_response || '' });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs"
                            >
                              Respond
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Reviews Moderation */}
              <div className="space-y-4">
                <h3 className="text-lg font-black text-white">Customer Reviews Moderation</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {reviews.length > 0 ? (
                    reviews.map(r => (
                      <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white text-xs">{r.user_name}</span>
                            <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                              <Star className="w-3.5 h-3.5 fill-amber-400" />
                              <span>{r.rating}/5</span>
                            </div>
                          </div>
                          <p className="text-xs text-slate-300 mt-2 italic">"{r.review_text}"</p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[10px] text-purple-400 font-semibold">{r.restaurant_name}</span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${r.is_approved === 0 ? 'bg-red-950 text-red-300' : 'bg-emerald-950 text-emerald-300'
                              }`}>
                              {r.is_approved === 0 ? 'Hidden' : 'Approved'}
                            </span>
                          </div>
                          {Array.isArray(r.photos) && r.photos.length > 0 && (
                            <div className="flex gap-1.5 mt-2">
                              {r.photos.map((p, idx) => (
                                <img key={idx} src={resolveAssetUrl(p)} alt="Review" className="w-10 h-10 rounded-lg object-cover border border-slate-700" />
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                          <button
                            onClick={async () => {
                              const nextApproved = r.is_approved === 0;
                              await api.moderateAdminReview(r.id, { is_approved: nextApproved });
                              showToast(nextApproved ? 'Review approved & visible' : 'Review hidden from public page');
                              setReviews(prev => prev.map(x => x.id === r.id ? { ...x, is_approved: nextApproved ? 1 : 0 } : x));
                            }}
                            className="text-xs font-bold text-amber-400 hover:text-amber-300"
                          >
                            {r.is_approved === 0 ? 'Approve Review' : 'Hide Review'}
                          </button>
                          <button
                            onClick={async () => {
                              if (!confirm('Moderate and delete this review?')) return;
                              await api.deleteAdminReview(r.id);
                              showToast('Review removed from platform');
                              setReviews(prev => prev.filter(x => x.id !== r.id));
                            }}
                            className="text-xs font-bold text-red-400 hover:text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="col-span-3 bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center text-slate-500 text-xs">
                      No moderated complaints or flagged reviews pending.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 16: SNAKKY GOLD MEMBERSHIP MANAGEMENT */}
          {/* ========================================================================= */}
          {activeSection === 'gold' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-black text-white flex items-center gap-2">
                    <Crown className="w-6 h-6 text-amber-400" />
                    <span>Snakky Gold Membership Suite</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">Manage Gold subscription plans, free-delivery thresholds, and active subscribers</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Active Subscribers</span>
                  <div className="text-2xl font-black text-amber-400 mt-1">{membershipData?.stats?.activeSubscribers || 0}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Total Subscriptions</span>
                  <div className="text-2xl font-black text-white mt-1">{membershipData?.stats?.totalSubscriptions || 0}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Membership Revenue</span>
                  <div className="text-2xl font-black text-emerald-400 mt-1">₹{membershipData?.stats?.membershipRevenue || 0}</div>
                </div>
              </div>

              {/* Create New Gold Plan */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.createAdminMembershipPlan(newPlanForm);
                    showToast('Snakky Gold plan created');
                    setNewPlanForm({ code: '', name: '', description: '', price: 149, duration_days: 30, free_delivery_min_order: 99, extra_discount_percent: 10 });
                    loadAllData();
                  } catch (err) {
                    showToast(err.message, 'error');
                  }
                }}
                className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4"
              >
                <h3 className="text-sm font-black text-white">Add New Gold Plan</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Code (e.g. GOLD_VIP)"
                    value={newPlanForm.code}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, code: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Plan Name"
                    value={newPlanForm.name}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, name: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Price (₹)"
                    value={newPlanForm.price}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, price: parseFloat(e.target.value) })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Duration (days)"
                    value={newPlanForm.duration_days}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, duration_days: parseInt(e.target.value, 10) })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="number"
                    placeholder="Free Delivery Min Order (₹)"
                    value={newPlanForm.free_delivery_min_order}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, free_delivery_min_order: parseFloat(e.target.value) })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="number"
                    placeholder="Extra Gold Discount (%)"
                    value={newPlanForm.extra_discount_percent}
                    onChange={(e) => setNewPlanForm({ ...newPlanForm, extra_discount_percent: parseInt(e.target.value, 10) })}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs"
                  >
                    + Create Gold Plan
                  </button>
                </div>
              </form>

              {/* Plans List */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(membershipData.plans || []).map((plan) => (
                  <div key={plan.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono text-amber-400 font-bold">{plan.code}</span>
                      <button
                        onClick={async () => {
                          await api.updateAdminMembershipPlan(plan.id, { is_active: !plan.is_active });
                          showToast('Plan visibility updated');
                          loadAllData();
                        }}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${plan.is_active ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'
                          }`}
                      >
                        {plan.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </div>
                    <h4 className="font-bold text-white text-sm">{plan.name}</h4>
                    <div className="text-xl font-black text-amber-400">₹{plan.price} / {plan.duration_days}d</div>
                    <p className="text-[11px] text-slate-400">
                      Free delivery above ₹{plan.free_delivery_min_order} • {plan.extra_discount_percent}% extra off
                    </p>
                  </div>
                ))}
              </div>

              {/* Subscribers Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Subscriber</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4">Paid</th>
                      <th className="py-3 px-4">Expires</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {(membershipData.subscriptions || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">No Gold subscriptions recorded yet.</td>
                      </tr>
                    ) : (
                      membershipData.subscriptions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4">
                            <div className="font-bold text-white">{sub.user_name}</div>
                            <div className="text-[10px] text-slate-400">{sub.user_email}</div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-amber-300">{sub.plan_name}</td>
                          <td className="py-3 px-4 font-bold">₹{sub.amount_paid}</td>
                          <td className="py-3 px-4 text-slate-400">
                            {sub.expires_at ? new Date(sub.expires_at).toLocaleDateString() : '-'}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${sub.status === 'active' ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'
                              }`}>
                              {sub.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            <button
                              onClick={async () => {
                                await api.updateAdminUserMembership(sub.id, { extend_days: 30 });
                                showToast('Extended membership by 30 days');
                                loadAllData();
                              }}
                              className="text-amber-400 hover:text-amber-300 font-bold"
                            >
                              +30d
                            </button>
                            <button
                              onClick={async () => {
                                await api.updateAdminUserMembership(sub.id, { status: sub.status === 'active' ? 'cancelled' : 'active' });
                                showToast('Membership status updated');
                                loadAllData();
                              }}
                              className="text-red-400 hover:text-red-300 font-bold"
                            >
                              {sub.status === 'active' ? 'Revoke' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 12: NOTIFICATIONS */}
          {/* ========================================================================= */}
          {activeSection === 'notifications' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">Notification Broadcasts</h2>
                  <p className="text-xs text-slate-400">Push live announcements and promo alerts to user inboxes</p>
                </div>
                <button
                  onClick={() => setBroadcastModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30"
                >
                  <Bell className="w-4 h-4" />
                  <span>Send Broadcast Notification</span>
                </button>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-6">Recipient</th>
                      <th className="py-3.5 px-4">Title</th>
                      <th className="py-3.5 px-4">Message</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-6">Sent At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                    {notifications.map(n => (
                      <tr key={n.id} className="hover:bg-slate-800/30">
                        <td className="py-3.5 px-6 font-bold text-white">{n.recipient_name}</td>
                        <td className="py-3.5 px-4 font-semibold text-purple-300">{n.title}</td>
                        <td className="py-3.5 px-4 text-slate-400 max-w-sm truncate">{n.message}</td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-800 text-slate-300">
                            {n.type}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-slate-500 text-[11px]">{new Date(n.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 13: REPORTS & ANALYTICS DOWNLOAD */}
          {/* ========================================================================= */}
          {activeSection === 'reports' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div>
                <h2 className="text-xl font-black text-white">Reports & Financial Exports</h2>
                <p className="text-xs text-slate-400">Export audited data snapshots directly from MySQL tables</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { type: 'sales', title: 'Daily Sales & Orders', desc: 'Full order transactions, payment methods & items count' },
                  { type: 'restaurants', title: 'Restaurant Commissions', desc: 'Volume, payouts & platform commission accrued per vendor' },
                  { type: 'customers', title: 'Customer Lifetime Spend', desc: 'User order frequency, total spend & account standing' },
                  { type: 'riders', title: 'Rider Fleet Performance', desc: 'Deliveries fulfilled, customer ratings & rider earnings' }
                ].map(rpt => (
                  <div key={rpt.type} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
                    <div>
                      <FileBarChart className="w-8 h-8 text-purple-400 mb-3" />
                      <h4 className="font-black text-white text-base">{rpt.title}</h4>
                      <p className="text-xs text-slate-400 mt-1">{rpt.desc}</p>
                    </div>

                    <button
                      onClick={() => handleDownloadReport(rpt.type)}
                      className="mt-6 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white shadow-md shadow-purple-600/30 transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download JSON / CSV</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 14: ACTIVITY AUDIT LOGS */}
          {/* ========================================================================= */}
          {activeSection === 'activity' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div>
                <h2 className="text-xl font-black text-white">Administrative Security Audit Trail</h2>
                <p className="text-xs text-slate-400">Cryptographically immutable record of actions taken by Super Administrators</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-6">Timestamp</th>
                      <th className="py-3.5 px-4">Admin Name</th>
                      <th className="py-3.5 px-4">Action</th>
                      <th className="py-3.5 px-4">Target</th>
                      <th className="py-3.5 px-4">Audit Details</th>
                      <th className="py-3.5 px-6">IP Address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium text-slate-300">
                    {activityLogs.map(l => (
                      <tr key={l.id} className="hover:bg-slate-800/30">
                        <td className="py-3 px-6 text-slate-400 text-[11px] font-mono">{new Date(l.created_at).toLocaleString()}</td>
                        <td className="py-3 px-4 font-bold text-purple-300">{l.admin_name}</td>
                        <td className="py-3 px-4 font-mono font-bold text-white text-[11px]">{l.action}</td>
                        <td className="py-3 px-4 text-slate-400 capitalize">{l.target_type} #{l.target_id}</td>
                        <td className="py-3 px-4 text-slate-300">{l.details}</td>
                        <td className="py-3 px-6 font-mono text-[10px] text-slate-500">{l.ip_address}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 15: PLATFORM SETTINGS */}
          {/* ========================================================================= */}
          {activeSection === 'settings' && (
            <div className="max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-8 space-y-6 animate-in fade-in duration-300">
              <div>
                <h2 className="text-xl font-black text-white">Platform Settings & Operational Policy</h2>
                <p className="text-xs text-slate-400">Manage platform fees, statutory GST, commissions and policies</p>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Delivery Fee (â‚¹)</label>
                    <input
                      type="number"
                      value={settings.delivery_fee || 35}
                      onChange={(e) => setSettings({ ...settings, delivery_fee: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Platform Convenience Fee (â‚¹)</label>
                    <input
                      type="number"
                      value={settings.platform_fee || 5}
                      onChange={(e) => setSettings({ ...settings, platform_fee: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Default Restaurant Commission (%)</label>
                    <input
                      type="number"
                      value={settings.default_commission || 15}
                      onChange={(e) => setSettings({ ...settings, default_commission: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">GST / Statutory Tax (%)</label>
                    <input
                      type="number"
                      value={settings.gst_rate || 5}
                      onChange={(e) => setSettings({ ...settings, gst_rate: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                    />
                  </div>
                </div>

                {/* UPI & Payment Settings in General Settings */}
                <div className="pt-4 border-t border-slate-800 space-y-4">
                  <h4 className="text-xs font-black text-purple-300 uppercase tracking-wider flex items-center gap-2">
                    <Smartphone className="w-4 h-4" />
                    <span>UPI & Online Gateway Controls</span>
                  </h4>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Primary Platform UPI ID (VPA)</label>
                      <input
                        type="text"
                        value={settings.upi_id || '8123670980-2@ibl'}
                        onChange={(e) => setSettings({ ...settings, upi_id: e.target.value.trim() })}
                        className="w-full bg-slate-950 border border-slate-700 font-mono text-purple-300 font-bold rounded-xl px-4 py-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Payee / Merchant Name</label>
                      <input
                        type="text"
                        value={settings.upi_merchant_name || 'SNAKKY TECHNOLOGIES PVT LTD'}
                        onChange={(e) => setSettings({ ...settings, upi_merchant_name: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <label className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.upi_enabled !== 'false'}
                        onChange={(e) => setSettings({ ...settings, upi_enabled: e.target.checked ? 'true' : 'false' })}
                        className="rounded text-purple-600"
                      />
                      <span className="text-xs font-bold text-slate-200">UPI Active</span>
                    </label>

                    <label className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.upi_qr_enabled !== 'false'}
                        onChange={(e) => setSettings({ ...settings, upi_qr_enabled: e.target.checked ? 'true' : 'false' })}
                        className="rounded text-purple-600"
                      />
                      <span className="text-xs font-bold text-slate-200">Checkout QR</span>
                    </label>

                    <label className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.cod_enabled !== 'false'}
                        onChange={(e) => setSettings({ ...settings, cod_enabled: e.target.checked ? 'true' : 'false' })}
                        className="rounded text-purple-600"
                      />
                      <span className="text-xs font-bold text-slate-200">COD Active</span>
                    </label>
                  </div>
                </div>

                <div className="pt-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Customer Support Email</label>
                  <input
                    type="email"
                    value={settings.support_email || 'support@snakky.com'}
                    onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase">Order Cancellation Policy Notice</label>
                  <textarea
                    rows={2}
                    value={settings.cancellation_policy || 'Orders can be cancelled free of charge within 60 seconds of restaurant acceptance.'}
                    onChange={(e) => setSettings({ ...settings, cancellation_policy: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={actionLoading}
                  className="py-3 px-6 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-xs text-white shadow-lg shadow-purple-600/30 transition-all"
                >
                  Save Platform Settings
                </button>
              </form>
            </div>
          )}

        </main>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* 3. MODALS (CREATE/EDIT RESTAURANT, FOOD, CATEGORY, ORDER INSPECT, ETC.) */}
      {/* ----------------------------------------------------------------- */}

      {/* TRANSACTION DETAILS MODAL */}
      {selectedTransaction && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-black text-base text-white">Payment #{selectedTransaction.id}</h3>
                <p className="text-[11px] font-mono text-purple-300">Order #{selectedTransaction.order_number}</p>
              </div>
              <button
                onClick={() => setSelectedTransaction(null)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 bg-slate-950 p-4 rounded-2xl border border-slate-850">
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Customer Name:</span>
                <span className="font-bold text-white">{selectedTransaction.customer_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Customer Phone:</span>
                <span className="font-mono text-white">{selectedTransaction.customer_phone || 'â€”'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Customer Email:</span>
                <span className="text-slate-300">{selectedTransaction.customer_email || 'â€”'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Total Amount:</span>
                <span className="font-black text-emerald-400 text-sm">â‚¹{selectedTransaction.amount} {selectedTransaction.currency || 'INR'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Payment Method:</span>
                <span className="font-bold text-purple-300">{selectedTransaction.payment_method}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Payment Status:</span>
                <span className={`font-bold uppercase ${selectedTransaction.status === 'paid' ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {selectedTransaction.status}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Razorpay Order ID:</span>
                <code className="font-mono text-purple-300">{selectedTransaction.razorpay_order_id || 'â€”'}</code>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Razorpay Payment ID:</span>
                <code className="font-mono text-emerald-400">{selectedTransaction.razorpay_payment_id || 'â€”'}</code>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Cryptographic Signature:</span>
                <span className="font-mono text-[10px] text-slate-500 truncate max-w-[200px]" title={selectedTransaction.razorpay_signature}>
                  {selectedTransaction.razorpay_signature || 'â€”'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Captured At:</span>
                <span className="text-slate-300">{selectedTransaction.captured_at ? new Date(selectedTransaction.captured_at).toLocaleString() : 'â€”'}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Initiated At:</span>
                <span className="text-slate-300">{new Date(selectedTransaction.created_at).toLocaleString()}</span>
              </div>
            </div>

            <button
              onClick={() => setSelectedTransaction(null)}
              className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl transition-colors"
            >
              Close Details
            </button>
          </div>
        </div>
      )}

      {/* SCREENSHOT FULL PREVIEW MODAL */}
      {selectedScreenshotModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="font-bold text-xs text-white">Payment Screenshot Verification</span>
              <button
                onClick={() => setSelectedScreenshotModal(null)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto rounded-2xl flex items-center justify-center bg-black">
              <img
                src={selectedScreenshotModal}
                alt="Enlarged Payment Screenshot"
                className="w-full h-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* MANUAL PAYMENT REJECTION MODAL */}
      {rejectModalData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400" />
                <span>Reject Manual Payment</span>
              </h3>
              <button
                onClick={() => setRejectModalData(null)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-slate-400">
              You are rejecting the payment for order <strong className="text-white">#{rejectModalData.order_number}</strong> with UTR <code className="text-purple-300">{rejectModalData.utr_reference}</code>. Please provide a clear reason for the customer:
            </p>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1.5 uppercase">Rejection Reason *</label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. UTR number not found in bank statement, amount mismatch, screenshot unreadable..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalData(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading || !rejectReason.trim()}
                onClick={handleRejectManualPayment}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
              >
                {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INSPECT ORDER DETAILS MODAL */}
      {selectedOrderDetails && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div>
                <h3 className="font-black text-base text-white">Order #{selectedOrderDetails.order_number}</h3>
                <p className="text-[10px] text-slate-400">{new Date(selectedOrderDetails.created_at).toLocaleString()}</p>
              </div>
              <button onClick={() => setSelectedOrderDetails(null)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-950">
                <div>
                  <span className="text-slate-400">Customer:</span>
                  <p className="font-bold text-white">{selectedOrderDetails.customer_name}</p>
                  <p className="text-slate-400 text-[10px]">{selectedOrderDetails.customer_phone}</p>
                </div>
                <div>
                  <span className="text-slate-400">Restaurant:</span>
                  <p className="font-bold text-white">{selectedOrderDetails.restaurant_name}</p>
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-bold">Delivery Address:</span>
                <p className="text-slate-200 mt-1">{selectedOrderDetails.delivery_address}</p>
              </div>

              <div>
                <span className="text-slate-400 font-bold mb-2 block">Order Items:</span>
                <div className="space-y-1.5">
                  {selectedOrderDetails.items?.map(it => (
                    <div key={it.id} className="flex justify-between py-1 border-b border-slate-800/40">
                      <span>{it.quantity}x {it.name}</span>
                      <span className="font-bold text-white">â‚¹{it.item_total}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-purple-950/40 border border-purple-500/30 flex justify-between font-black text-sm text-purple-200">
                <span>Grand Total Paid:</span>
                <span className="text-emerald-400">â‚¹{selectedOrderDetails.grand_total}</span>
              </div>
            </div>

            <button
              onClick={() => setSelectedOrderDetails(null)}
              className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-200 font-bold text-xs"
            >
              Close Snapshot
            </button>
          </div>
        </div>
      )}

      {/* INSPECT CUSTOMER PROFILE MODAL */}
      {selectedCustomerDetails && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <img src={selectedCustomerDetails.customer.avatar || 'https://api.dicebear.com/7.x/initials/svg?seed=User'} alt="Avatar" className="w-10 h-10 rounded-full" />
                <div>
                  <h3 className="font-black text-base text-white">{selectedCustomerDetails.customer.name}</h3>
                  <p className="text-slate-400 text-[10px]">{selectedCustomerDetails.customer.email}</p>
                </div>
              </div>
              <button onClick={() => setSelectedCustomerDetails(null)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              <div>
                <h4 className="font-bold text-white mb-2">Saved Delivery Addresses ({selectedCustomerDetails.addresses.length})</h4>
                <div className="space-y-2">
                  {selectedCustomerDetails.addresses.map(a => (
                    <div key={a.id} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px]">
                      <span className="font-bold text-purple-300 uppercase">{a.label}: </span>
                      <span>{a.address_line}, {a.city}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-white mb-2">Past Orders ({selectedCustomerDetails.orders.length})</h4>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {selectedCustomerDetails.orders.map(o => (
                    <div key={o.id} className="flex justify-between p-2 rounded-xl bg-slate-950">
                      <span>#{o.order_number} ({o.restaurant_name})</span>
                      <span className="font-bold text-emerald-400">â‚¹{o.grand_total}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={() => setSelectedCustomerDetails(null)}
              className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-200 font-bold text-xs"
            >
              Close Profile
            </button>
          </div>
        </div>
      )}

      {/* NEW RESTAURANT MODAL */}
      {newRestModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="font-black text-base text-white">Onboard New Restaurant</h3>
              <button onClick={() => setNewRestModal(false)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRestaurant} className="py-4 space-y-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Restaurant Name</label>
                <input
                  type="text"
                  required
                  value={newRestForm.name}
                  onChange={(e) => setNewRestForm({ ...newRestForm, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="e.g. Royal Nawabi Biryani"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">City</label>
                  <input
                    type="text"
                    required
                    value={newRestForm.city}
                    onChange={(e) => setNewRestForm({ ...newRestForm, city: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Commission (%)</label>
                  <input
                    type="number"
                    required
                    value={newRestForm.commission_rate}
                    onChange={(e) => setNewRestForm({ ...newRestForm, commission_rate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Full Street Address</label>
                <input
                  type="text"
                  required
                  value={newRestForm.address}
                  onChange={(e) => setNewRestForm({ ...newRestForm, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={newRestForm.phone}
                    onChange={(e) => setNewRestForm({ ...newRestForm, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Cost for Two (â‚¹)</label>
                  <input
                    type="number"
                    value={newRestForm.cost_for_two}
                    onChange={(e) => setNewRestForm({ ...newRestForm, cost_for_two: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-white text-xs shadow-lg shadow-purple-600/30"
              >
                Publish Restaurant to MySQL
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NEW FOOD ITEM MODAL */}
      {newFoodModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="font-black text-base text-white">Add New Food Dish</h3>
              <button onClick={() => setNewFoodModal(false)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateFood} className="py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Restaurant</label>
                  <select
                    required
                    value={newFoodForm.restaurant_id}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, restaurant_id: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {restaurants.map(r => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Category</label>
                  <select
                    required
                    value={newFoodForm.category_id}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, category_id: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Dish Name</label>
                <input
                  type="text"
                  required
                  value={newFoodForm.name}
                  onChange={(e) => setNewFoodForm({ ...newFoodForm, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="e.g. Artisanal Burrata Margherita"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Price (â‚¹)</label>
                  <input
                    type="number"
                    required
                    value={newFoodForm.price}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, price: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Original Price (â‚¹)</label>
                  <input
                    type="number"
                    value={newFoodForm.original_price}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, original_price: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Photo Image URL</label>
                <input
                  type="url"
                  value={newFoodForm.image_url}
                  onChange={(e) => setNewFoodForm({ ...newFoodForm, image_url: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="https://..."
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Description & Ingredients</label>
                <textarea
                  rows={2}
                  value={newFoodForm.description}
                  onChange={(e) => setNewFoodForm({ ...newFoodForm, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFoodForm.is_veg}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, is_veg: e.target.checked })}
                    className="rounded text-purple-600"
                  />
                  <span>Is Pure Veg</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFoodForm.is_bestseller}
                    onChange={(e) => setNewFoodForm({ ...newFoodForm, is_bestseller: e.target.checked })}
                    className="rounded text-purple-600"
                  />
                  <span>Bestseller</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-white text-xs shadow-lg shadow-purple-600/30"
              >
                Add Dish to Menu
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT FOOD ITEM MODAL */}
      {editFoodModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="font-black text-base text-white">Edit Food Dish</h3>
              <button onClick={() => setEditFoodModal(null)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateFood} className="py-4 space-y-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Category</label>
                <select
                  required
                  value={editFoodModal.category_id || ''}
                  onChange={(e) => setEditFoodModal({ ...editFoodModal, category_id: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Dish Name</label>
                <input
                  type="text"
                  required
                  value={editFoodModal.name || ''}
                  onChange={(e) => setEditFoodModal({ ...editFoodModal, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={editFoodModal.price ?? ''}
                    onChange={(e) => setEditFoodModal({ ...editFoodModal, price: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Original Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editFoodModal.original_price ?? ''}
                    onChange={(e) => setEditFoodModal({ ...editFoodModal, original_price: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Photo Image URL</label>
                <input
                  type="url"
                  value={editFoodModal.image_url || ''}
                  onChange={(e) => setEditFoodModal({ ...editFoodModal, image_url: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="https://..."
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editFoodModal.description || ''}
                  onChange={(e) => setEditFoodModal({ ...editFoodModal, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editFoodModal.is_veg)}
                    onChange={(e) => setEditFoodModal({ ...editFoodModal, is_veg: e.target.checked })}
                    className="rounded text-purple-600"
                  />
                  <span>Pure Veg</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editFoodModal.is_bestseller)}
                    onChange={(e) => setEditFoodModal({ ...editFoodModal, is_bestseller: e.target.checked })}
                    className="rounded text-purple-600"
                  />
                  <span>Bestseller</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editFoodModal.is_available)}
                    onChange={(e) => setEditFoodModal({ ...editFoodModal, is_available: e.target.checked })}
                    className="rounded text-purple-600"
                  />
                  <span>Available</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-white text-xs shadow-lg shadow-purple-600/30"
              >
                Save Food Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NEW CATEGORY MODAL */}
      {newCatModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-black text-white">Create Category</h3>
              <button onClick={() => setNewCatModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateCategory} className="py-4 space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={newCatForm.name}
                  onChange={(e) => setNewCatForm({ ...newCatForm, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">Image Thumbnail URL</label>
                <input
                  type="url"
                  value={newCatForm.image_url}
                  onChange={(e) => setNewCatForm({ ...newCatForm, image_url: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 font-bold text-white text-xs">
                Save Category
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BROADCAST NOTIFICATION MODAL */}
      {broadcastModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 text-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="font-black text-base text-white">Broadcast Platform Announcement</h3>
              <button onClick={() => setBroadcastModal(false)} className="p-1 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBroadcastNotification} className="py-4 space-y-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Target Audience</label>
                <select
                  value={broadcastForm.target_role}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, target_role: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="all">All Platform Users</option>
                  <option value="customer">Customers Only</option>
                  <option value="restaurant">Restaurant Owners</option>
                  <option value="delivery">Delivery Riders</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Notice Title</label>
                <input
                  type="text"
                  required
                  value={broadcastForm.title}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="e.g. Flash Weekend 50% Off Festival"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Message Content</label>
                <textarea
                  rows={3}
                  required
                  value={broadcastForm.message}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, message: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="Details delivered straight to inboxes and real-time Socket notifications..."
                />
              </div>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-white text-xs shadow-lg shadow-purple-600/30"
              >
                Send Broadcast to Inboxes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CREATE SUB-ADMIN ACCOUNT MODAL */}
      {createAdminModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-black text-white">Create Administrator Account</h3>
              <button onClick={() => setCreateAdminModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateAdminAccount} className="py-4 space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={adminAccountForm.name}
                  onChange={(e) => setAdminAccountForm({ ...adminAccountForm, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={adminAccountForm.email}
                  onChange={(e) => setAdminAccountForm({ ...adminAccountForm, email: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">Temporary Password</label>
                <input
                  type="password"
                  required
                  value={adminAccountForm.password}
                  onChange={(e) => setAdminAccountForm({ ...adminAccountForm, password: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 font-bold text-white text-xs">
                Authorize & Create Admin
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CHANGE PASSWORD MODAL */}
      {passwordModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-black text-white">Change Super Admin Password</h3>
              <button onClick={() => setPasswordModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleChangePassword} className="py-4 space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={passwordForm.currentPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">New Passphrase</label>
                <input
                  type="password"
                  required
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">Confirm New Passphrase</label>
                <input
                  type="password"
                  required
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 font-bold text-white text-xs">
                Update Master Passphrase
              </button>
            </form>
          </div>
        </div>
      )}

      {/* RESOLVE COMPLAINT MODAL */}
      {complaintModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-black text-white">Respond to Ticket #TK-{complaintModal.id}</h3>
              <button onClick={() => setComplaintModal(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleUpdateComplaint} className="py-4 space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Ticket Resolution Status</label>
                <select
                  value={complaintForm.status}
                  onChange={(e) => setComplaintForm({ ...complaintForm, status: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="open">Open</option>
                  <option value="investigating">Investigating</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">Official Administrative Response</label>
                <textarea
                  rows={3}
                  required
                  value={complaintForm.admin_response}
                  onChange={(e) => setComplaintForm({ ...complaintForm, admin_response: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="Explanation, customer compensation, or corrective measures taken..."
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-600 font-bold text-white text-xs">
                Save & Update Ticket
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

