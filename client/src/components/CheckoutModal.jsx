import React, { useState, useEffect } from 'react';
import {
  X, MapPin, Plus, CreditCard, Smartphone, Banknote,
  ShieldCheck, Check, Sparkles, QrCode, Copy, CheckCheck,
  RefreshCw, AlertCircle
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { resolveAssetUrl } from '../services/config';
import { loadRazorpayScript } from '../utils/paymentHelpers';
import confetti from 'canvas-confetti';

export default function CheckoutModal({ isOpen, onClose, onOrderPlaced }) {
  const { cart, fetchCart } = useCart();
  const { user } = useAuth();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [deliveryScheduleMode, setDeliveryScheduleMode] = useState('now'); // 'now' | 'later'
  const [scheduledFor, setScheduledFor] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI'); // 'UPI', 'CARD', 'NETBANKING', 'COD'

  // Platform Payment Settings from Admin
  const [platformSettings, setPlatformSettings] = useState({
    upi_enabled: 'true',
    manual_upi_enabled: 'true',
    razorpay_enabled: 'true',
    upi_id: '8123670980-2@ibl',
    upi_merchant_name: 'SNAKKY TECHNOLOGIES PVT LTD',
    upi_qr_image: '/uploads/qr/snakky_upi_qr.jpg',
    upi_qr_enabled: 'true',
    cod_enabled: 'true',
    card_enabled: 'true',
    netbanking_enabled: 'true'
  });

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [customerUpiId, setCustomerUpiId] = useState('');
  const [upiVerified, setUpiVerified] = useState(false);
  const [upiPaymentType, setUpiPaymentType] = useState('manual'); // 'gateway' | 'manual'
  const [manualUtr, setManualUtr] = useState('');
  const [manualScreenshotFile, setManualScreenshotFile] = useState(null);

  // New address inline form
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [newAddr, setNewAddr] = useState({ label: 'Home', address_line: '', landmark: '', city: 'Bangalore', postal_code: '560038' });

  const [loading, setLoading] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [pendingOrder, setPendingOrder] = useState(null);

  useEffect(() => {
    if (isOpen) {
      if (user) loadAddresses();
      loadPlatformSettings();
    } else {
      setPendingOrder(null);
      setError('');
      setStatusNotice('');
      setPaymentProcessing(false);
      setLoading(false);
      setDeliveryScheduleMode('now');
      setScheduledFor('');
    }
  }, [isOpen, user]);

  const loadPlatformSettings = async () => {
    try {
      const st = await api.getPublicSettings();
      if (st) {
        setPlatformSettings(prev => ({ ...prev, ...st }));
        if (st.upi_enabled === 'false' && paymentMethod === 'UPI') {
          setPaymentMethod(st.cod_enabled !== 'false' ? 'COD' : 'CARD');
        }
        if (st.manual_upi_enabled === 'false' && st.razorpay_enabled !== 'false') {
          setUpiPaymentType('gateway');
        } else if (st.razorpay_enabled === 'false' && st.manual_upi_enabled !== 'false') {
          setUpiPaymentType('manual');
        } else if (!st.razorpay_key_id || String(st.razorpay_key_id).includes('REPLACE_ME')) {
          setUpiPaymentType(st.manual_upi_enabled !== 'false' ? 'manual' : 'gateway');
        } else {
          setUpiPaymentType('gateway');
        }
      }
    } catch (err) {
      console.error('Failed to load payment settings:', err);
    }
  };

  const loadAddresses = async () => {
    try {
      const list = await api.getAddresses();
      setAddresses(list);
      if (list.length > 0) {
        const def = list.find(a => a.is_default) || list[0];
        setSelectedAddressId(def.id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddNewAddress = async (e) => {
    e.preventDefault();
    if (!newAddr.address_line) return;
    try {
      const added = await api.addAddress(newAddr);
      setAddresses(prev => [added, ...prev]);
      setSelectedAddressId(added.id);
      setShowAddAddress(false);
      setNewAddr({ label: 'Home', address_line: '', landmark: '', city: 'Bangalore', postal_code: '560038' });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCheckPendingStatus = async () => {
    if (!pendingOrder) return;
    try {
      setCheckingStatus(true);
      setError('');
      const st = await api.getPaymentStatus(pendingOrder.id);
      if (st.order?.payment_status === 'paid') {
        await fetchCart();
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
        const confirmedId = pendingOrder.id;
        setPendingOrder(null);
        onClose();
        onOrderPlaced(confirmedId);
      } else {
        setStatusNotice(
          `Order #${pendingOrder.order_number} payment status is ${String(st.order?.payment_status || 'pending').toUpperCase()}. Cart items remain preserved.`
        );
      }
    } catch (err) {
      setError(err.message || 'Unable to check payment status');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (loading || paymentProcessing) return;

    if (!selectedAddressId && addresses.length > 0) {
      setError('Please select a delivery address');
      return;
    }

    setError('');
    setStatusNotice('');

    if (deliveryScheduleMode === 'later' && !scheduledFor) {
      setError('Please pick a date and time for your scheduled delivery.');
      return;
    }

    setLoading(true);

    try {
      // 1. Handle Manual Direct PhonePe/UPI QR Submission Flow (creates order as pending_verification)
      if (paymentMethod === 'UPI' && upiPaymentType === 'manual') {
        if (!manualUtr.trim()) {
          setError('Please enter your 12-digit UPI Transaction Reference (UTR) from your payment app.');
          setLoading(false);
          return;
        }

        const formData = new FormData();
        if (pendingOrder?.id) formData.append('orderId', pendingOrder.id);
        formData.append('addressId', selectedAddressId || '');
        formData.append('deliveryInstructions', deliveryInstructions || '');
        if (deliveryScheduleMode === 'later' && scheduledFor) {
          formData.append('scheduledFor', new Date(scheduledFor).toISOString());
        }
        formData.append('utrReference', manualUtr.trim());
        formData.append('upiIdUsed', platformSettings.upi_id || '8123670980-2@ibl');
        if (manualScreenshotFile) {
          formData.append('screenshot', manualScreenshotFile);
        }

        const subRes = await api.submitManualPayment(formData);
        await fetchCart();
        setPendingOrder(null);

        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        setLoading(false);
        onClose();
        onOrderPlaced(subRes.orderId);
        return;
      }

      // 2. Cash on Delivery (Independent COD workflow - does NOT call Razorpay)
      if (paymentMethod === 'COD') {
        const res = await api.createOrder({
          addressId: selectedAddressId,
          deliveryInstructions,
          paymentMethod: 'COD',
          scheduledFor: deliveryScheduleMode === 'later' && scheduledFor ? new Date(scheduledFor).toISOString() : undefined
        });

        await fetchCart();
        setPendingOrder(null);
        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        setLoading(false);
        onClose();
        onOrderPlaced(res.order.id);
        return;
      }

      // 3. Genuine Online Payment via Razorpay Standard Checkout (UPI Gateway / Card / Net Banking)
      // Reuses existing pendingOrder.id on retry so NO duplicate orders are created and cart stays preserved!
      setPaymentProcessing(true);

      const res = await api.createPaymentOrder({
        pendingOrderId: pendingOrder?.id || undefined,
        addressId: selectedAddressId,
        deliveryInstructions,
        paymentMethod,
        scheduledFor: deliveryScheduleMode === 'later' && scheduledFor ? new Date(scheduledFor).toISOString() : undefined
      });

      const order = res.order;
      setPendingOrder(order);

      const rzpLoaded = await loadRazorpayScript();
      const rzpKey = res.key_id || res.razorpayOrder?.key_id || platformSettings.razorpay_key_id || import.meta.env.VITE_RAZORPAY_KEY_ID;

      if (!rzpLoaded || !window.Razorpay || !rzpKey || rzpKey.includes('REPLACE_ME')) {
        setPaymentProcessing(false);
        setLoading(false);
        setError(
          'Razorpay Standard Checkout could not initialize (missing script or valid Test/Live Key ID). Your cart was NOT cleared and Order #' +
          order.order_number +
          ' was NOT confirmed.'
        );
        return;
      }

      const options = {
        key: rzpKey,
        amount: res.razorpayOrder?.amount || Math.round(order.grand_total * 100),
        currency: 'INR',
        name: 'SNAKKY',
        description: `Order #${order.order_number}`,
        image: 'https://api.dicebear.com/7.x/initials/svg?seed=Snakky',
        order_id: res.razorpay_order_id || res.razorpayOrder?.id,
        prefill: {
          name: user?.name || order.customer_name || 'Customer',
          email: user?.email || order.customer_email || '',
          contact: user?.phone || order.customer_phone || ''
        },
        theme: { color: '#ea580c' },
        handler: async function (response) {
          try {
            setStatusNotice('Confirming cryptographic payment capture with server...');
            await api.verifyPayment({
              orderId: order.id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature
            });

            await fetchCart();
            setPendingOrder(null);
            confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            setPaymentProcessing(false);
            setLoading(false);
            onClose();
            onOrderPlaced(order.id);
          } catch (verErr) {
            setError('Payment verification failed: ' + verErr.message + '. Cart items are preserved.');
            setPaymentProcessing(false);
            setLoading(false);
          }
        },
        modal: {
          ondismiss: function () {
            setPaymentProcessing(false);
            setLoading(false);
            setStatusNotice(
              `Razorpay Checkout closed before completion. Order #${order.order_number} remains Pending Payment and your cart items are preserved.`
            );
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async function (response) {
        try {
          await api.markPaymentFailed({
            orderId: order.id,
            reason: response.error?.description || 'Transaction failed',
            razorpay_payment_id: response.error?.metadata?.payment_id || null
          });
        } catch (_) { }
        setError(
          `Payment Failed: ${response.error?.description || 'Transaction declined'}. Your cart items are preserved â€” click Retry Payment to try again.`
        );
        setPaymentProcessing(false);
        setLoading(false);
      });
      rzp.open();
    } catch (err) {
      setError(err.message || 'Failed to initialize payment');
      setPaymentProcessing(false);
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <div>
            <h2 className="font-extrabold text-gray-900 text-lg">Checkout & Payment</h2>
            <p className="text-xs text-gray-500">Confirm address & select secure payment method</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-200/60 hover:bg-gray-200 text-gray-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-600 text-xs font-semibold border border-red-100 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusNotice && (
            <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{statusNotice}</span>
            </div>
          )}

          {pendingOrder && paymentMethod !== 'COD' && !(paymentMethod === 'UPI' && upiPaymentType === 'manual') && (
            <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <span className="font-black text-purple-900 block">
                  Pending Payment Order #{pendingOrder.order_number}
                </span>
                <span className="text-[11px] text-purple-700">
                  Cart preserved. Retry payment on this same order or check gateway status.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCheckPendingStatus}
                  disabled={checkingStatus}
                  className="px-3 py-1.5 rounded-lg bg-white border border-purple-200 hover:bg-purple-100 text-purple-700 text-[11px] font-bold flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`} />
                  <span>Check Status</span>
                </button>
                <button
                  type="button"
                  onClick={handlePlaceOrder}
                  disabled={loading || paymentProcessing}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold"
                >
                  Retry Payment
                </button>
              </div>
            </div>
          )}

          {/* 1. Address Selection */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                <MapPin className="w-4 h-4 text-snakky-500" />
                Select Delivery Address
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAddress(!showAddAddress)}
                className="text-xs font-bold text-snakky-600 hover:text-snakky-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New Address
              </button>
            </div>

            {showAddAddress ? (
              <form onSubmit={handleAddNewAddress} className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3 mb-3">
                <div className="grid grid-cols-3 gap-2">
                  {['Home', 'Work', 'Other'].map(lbl => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setNewAddr({ ...newAddr, label: lbl })}
                      className={`py-1.5 text-xs font-bold rounded-lg border text-center ${newAddr.label === lbl ? 'bg-snakky-500 text-white border-snakky-500' : 'bg-white text-gray-700 border-gray-200'
                        }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Complete flat, floor, building & street name"
                  value={newAddr.address_line}
                  onChange={e => setNewAddr({ ...newAddr, address_line: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Landmark (Optional)"
                    value={newAddr.landmark}
                    onChange={e => setNewAddr({ ...newAddr, landmark: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Postal Code"
                    value={newAddr.postal_code}
                    onChange={e => setNewAddr({ ...newAddr, postal_code: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-xl"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddAddress(false)}
                    className="px-3 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-bold bg-snakky-500 text-white rounded-lg shadow-sm"
                  >
                    Save Address
                  </button>
                </div>
              </form>
            ) : null}

            <div className="space-y-2">
              {addresses.map(addr => {
                const isSelected = selectedAddressId === addr.id;
                return (
                  <div
                    key={addr.id}
                    onClick={() => setSelectedAddressId(addr.id)}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-start justify-between ${isSelected
                      ? 'border-snakky-500 bg-snakky-50/40 ring-1 ring-snakky-500'
                      : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center ${isSelected ? 'border-snakky-500 bg-snakky-500 text-white' : 'border-gray-300'
                        }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div>
                        <span className="text-xs font-extrabold text-gray-900 bg-gray-100 px-2 py-0.5 rounded mr-2">
                          {addr.label}
                        </span>
                        <p className="text-xs text-gray-700 font-medium mt-1">
                          {addr.address_line}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {addr.landmark ? `${addr.landmark}, ` : ''}{addr.city} - {addr.postal_code}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Delivery Schedule & Instructions */}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-gray-900 block mb-1.5">
                Delivery Timing
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDeliveryScheduleMode('now')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    deliveryScheduleMode === 'now'
                      ? 'border-snakky-500 bg-snakky-50 text-snakky-700'
                      : 'border-gray-200 bg-white text-gray-600'
                  }`}
                >
                  ⚡ Deliver Now (25-35m)
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryScheduleMode('later')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    deliveryScheduleMode === 'later'
                      ? 'border-snakky-500 bg-snakky-50 text-snakky-700'
                      : 'border-gray-200 bg-white text-gray-600'
                  }`}
                >
                  ⏰ Schedule for Later
                </button>
              </div>
              {deliveryScheduleMode === 'later' && (
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  min={new Date(Date.now() + 25 * 60 * 1000).toISOString().slice(0, 16)}
                  max={new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)}
                  onChange={e => setScheduledFor(e.target.value)}
                  className="mt-2 w-full px-3.5 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-snakky-500"
                />
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-gray-900 block mb-1">
                Delivery Instructions (Optional)
              </label>
              <input
                type="text"
                value={deliveryInstructions}
                onChange={e => setDeliveryInstructions(e.target.value)}
                placeholder="e.g. Leave package with guard / Ring bell and leave at door"
                className="w-full px-3.5 py-2.5 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500"
              />
            </div>
          </div>

          {/* 3. Payment Method */}
          <div>
            <h3 className="font-bold text-gray-900 text-sm mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Choose Payment Method
              </span>
              <span className="text-[11px] text-gray-500 font-normal">Controlled via Admin Gateway</span>
            </h3>

            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  id: 'UPI',
                  label: 'UPI / QR Code',
                  sub: platformSettings.upi_enabled !== 'false' ? 'GPay, PhonePe, Paytm' : 'Disabled by Admin',
                  icon: Smartphone,
                  enabled: platformSettings.upi_enabled !== 'false'
                },
                {
                  id: 'CARD',
                  label: 'Credit / Debit Card',
                  sub: platformSettings.card_enabled !== 'false' ? 'Visa, Mastercard, RuPay' : 'Disabled by Admin',
                  icon: CreditCard,
                  enabled: platformSettings.card_enabled !== 'false'
                },
                {
                  id: 'NETBANKING',
                  label: 'Net Banking',
                  sub: platformSettings.netbanking_enabled !== 'false' ? 'All Indian Banks' : 'Disabled by Admin',
                  icon: ShieldCheck,
                  enabled: platformSettings.netbanking_enabled !== 'false'
                },
                {
                  id: 'COD',
                  label: 'Cash on Delivery',
                  sub: platformSettings.cod_enabled !== 'false' ? 'Pay cash or UPI at door' : 'Disabled by Admin',
                  icon: Banknote,
                  enabled: platformSettings.cod_enabled !== 'false'
                }
              ].map(pm => {
                const Icon = pm.icon;
                const isSelected = paymentMethod === pm.id;
                const isDisabled = !pm.enabled;

                return (
                  <div
                    key={pm.id}
                    onClick={() => {
                      if (!isDisabled) setPaymentMethod(pm.id);
                    }}
                    className={`p-3.5 rounded-2xl border transition-all ${isDisabled
                      ? 'opacity-40 cursor-not-allowed border-gray-200 bg-gray-50'
                      : isSelected
                        ? 'border-snakky-500 bg-snakky-50/50 ring-1 ring-snakky-500 shadow-sm cursor-pointer'
                        : 'border-gray-200 hover:border-gray-300 bg-white cursor-pointer'
                      }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${isDisabled
                        ? 'bg-gray-200 text-gray-400'
                        : isSelected
                          ? 'bg-snakky-500 text-white'
                          : 'bg-gray-100 text-gray-600'
                        }`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                          <span>{pm.label}</span>
                          {isDisabled && (
                            <span className="text-[9px] bg-red-100 text-red-600 px-1 py-0.2 rounded font-bold">Off</span>
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400">{pm.sub}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* DYNAMIC UPI DETAILS & SCANNER (Configured by Admin) */}
            {paymentMethod === 'UPI' && platformSettings.upi_enabled !== 'false' && (
              <div className="mt-4 p-4 rounded-2xl bg-gradient-to-br from-purple-50 via-indigo-50/40 to-snakky-50/30 border border-purple-200/70 animate-in fade-in zoom-in-95 duration-200 space-y-4">

                {/* Mode Selector: Instant Gateway vs Manual Verification */}
                <div className="flex items-center gap-2 bg-white/80 p-1 rounded-xl border border-purple-200">
                  {platformSettings.razorpay_enabled !== 'false' && (
                    <button
                      type="button"
                      onClick={() => setUpiPaymentType('gateway')}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${upiPaymentType === 'gateway'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                      âš¡ Instant Razorpay Gateway
                    </button>
                  )}
                  {platformSettings.manual_upi_enabled !== 'false' && (
                    <button
                      type="button"
                      onClick={() => setUpiPaymentType('manual')}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${upiPaymentType === 'manual'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                      ðŸ“² Scan & Pay UPI / QR
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">

                  {/* Left: UPI Information & Payee */}
                  <div className="space-y-2.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="bg-purple-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                        Official Merchant UPI
                      </span>
                      <span className="text-[11px] text-gray-500 font-medium">
                        {upiPaymentType === 'gateway' ? 'Instant Online Gateway' : 'Scan QR & Submit UTR'}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Merchant Name</span>
                      <span className="font-extrabold text-gray-900 text-sm">
                        {platformSettings.upi_merchant_name || 'SNAKKY TECHNOLOGIES PVT LTD'}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Platform UPI ID (VPA)</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <code className="text-xs font-black text-purple-700 bg-white px-2.5 py-1 rounded-lg border border-purple-200">
                          {platformSettings.upi_id || '8123670980-2@ibl'}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(platformSettings.upi_id || '8123670980-2@ibl');
                            setCopiedUpi(true);
                            setTimeout(() => setCopiedUpi(false), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-purple-200 hover:bg-purple-100 text-purple-700 text-[11px] font-bold flex items-center gap-1 transition-colors shadow-sm"
                        >
                          {copiedUpi ? (
                            <>
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-600">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy VPA</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Supported Apps Badges */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {['PhonePe', 'Google Pay', 'Paytm', 'BHIM'].map(app => (
                        <span key={app} className="text-[9px] font-bold bg-white/80 border border-gray-200 text-gray-600 px-2 py-0.5 rounded-md shadow-2xs">
                          {app}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Right: Dynamic Interactive QR Code */}
                  {platformSettings.upi_qr_enabled !== 'false' && (
                    <div className="bg-white p-3 rounded-2xl border border-purple-200 shadow-sm flex flex-col items-center shrink-0 text-center">
                      <div className="w-36 h-36 bg-white flex items-center justify-center rounded-xl overflow-hidden">
                        {platformSettings.upi_qr_image ? (
                          <img
                            src={resolveAssetUrl(platformSettings.upi_qr_image)}
                            alt="Merchant UPI QR Code"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <img
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${encodeURIComponent(
                              `upi://pay?pa=${platformSettings.upi_id || '8123670980-2@ibl'}&pn=${encodeURIComponent(platformSettings.upi_merchant_name || 'SNAKKY TECHNOLOGIES')}&am=${cart.grand_total}&cu=INR&tn=SnakkyOrder`
                            )}`}
                            alt="Scan to Pay via UPI"
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-black text-gray-800 mt-1.5 flex items-center gap-1">
                        <QrCode className="w-3 h-3 text-purple-600" />
                        <span>Scan & Pay â‚¹{cart.grand_total}</span>
                      </span>
                    </div>
                  )}

                </div>

                {/* Manual UPI UTR & Screenshot Form */}
                {upiPaymentType === 'manual' && (
                  <div className="mt-3 pt-3 border-t border-purple-200/80 space-y-3 bg-white/70 p-3.5 rounded-xl border border-purple-100">
                    <div>
                      <span className="text-[11px] font-bold text-gray-800 block">
                        Admin Payment Instructions:
                      </span>
                      <p className="text-[10px] text-gray-600 mt-0.5">
                        {platformSettings.payment_instructions || 'Scan the QR code or pay to the UPI ID. Once paid, enter your 12-digit UPI reference (UTR) for verification.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                          12-Digit UTR / Ref Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={manualUtr}
                          onChange={(e) => setManualUtr(e.target.value.trim())}
                          placeholder="e.g. 423456789012"
                          className="w-full bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-mono text-purple-800 font-bold focus:outline-none focus:border-purple-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                          Payment Screenshot (Optional)
                        </label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setManualScreenshotFile(e.target.files?.[0] || null)}
                          className="w-full text-[10px] text-gray-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-purple-100 file:text-purple-700 hover:file:bg-purple-200 cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="p-2 bg-amber-50 rounded-lg border border-amber-200 text-[10px] text-amber-800">
                      â„¹ï¸ <strong>Manual Review:</strong> Your order will be placed with status <strong>Pending Verification</strong> until our team confirms your UTR transaction in our bank portal.
                    </div>
                  </div>
                )}

              </div>
            )}
          </div>

          {/* Razorpay Assurance */}
          <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100 flex items-center gap-2.5 text-xs text-emerald-800 font-medium">
            <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <span>Online payments are verified server-side via Razorpay HMAC-SHA256 signatures and capture confirmation.</span>
          </div>
        </div>

        {/* Footer Bill & Place Order CTA */}
        <div className="p-5 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
          <div>
            <span className="text-[11px] text-gray-400 block font-medium">Final Amount Payable</span>
            <span className="text-2xl font-black text-gray-900">â‚¹{cart.grand_total}</span>
          </div>

          <button
            onClick={handlePlaceOrder}
            disabled={loading || paymentProcessing}
            className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-snakky-600 via-snakky-500 to-amber-500 hover:from-snakky-700 hover:to-snakky-600 text-white font-extrabold text-sm shadow-xl shadow-snakky-500/25 flex items-center gap-2 transition-all disabled:opacity-50"
          >
            {paymentProcessing ? (
              <span>Verifying Payment... ðŸ’³</span>
            ) : loading ? (
              <span>Placing Order...</span>
            ) : pendingOrder && paymentMethod !== 'COD' && !(paymentMethod === 'UPI' && upiPaymentType === 'manual') ? (
              <>
                <span>Retry Payment</span>
                <RefreshCw className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>{paymentMethod === 'COD' ? 'Place COD Order' : 'Place Order & Pay'}</span>
                <Sparkles className="w-4 h-4 text-yellow-300" />
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}

