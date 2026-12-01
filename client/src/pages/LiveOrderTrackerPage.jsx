import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { 
  CheckCircle, Clock, MapPin, Phone, MessageSquare, Download, 
  AlertCircle, Star, ArrowLeft, Bike, Store, ShieldCheck, Sparkles, X
} from 'lucide-react';
import jsPDF from 'jspdf';

const STAGES = [
  { id: 'placed', label: 'Order Placed', desc: 'We have received your order' },
  { id: 'accepted', label: 'Order Accepted', desc: 'Restaurant confirmed your craving' },
  { id: 'preparing', label: 'Preparing Food', desc: 'Chef is preparing your fresh meal' },
  { id: 'ready_for_pickup', label: 'Ready for Pickup', desc: 'Food is packed hot and fresh' },
  { id: 'delivery_partner_assigned', label: 'Partner Assigned', desc: 'Delivery champion assigned to order' },
  { id: 'picked_up', label: 'Food Picked Up', desc: 'Rider is leaving the kitchen' },
  { id: 'out_for_delivery', label: 'Out for Delivery', desc: 'Rider heading to your doorstep' },
  { id: 'delivered', label: 'Delivered', desc: 'Enjoy your delicious feast!' }
];

export default function LiveOrderTrackerPage({ orderId, onBack }) {
  const [orderDetails, setOrderDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Rider coordinates (live)
  const [riderCoords, setRiderCoords] = useState({ lat: 12.9740, lng: 77.6200 });
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('Change of plans');
  const [cancelling, setCancelling] = useState(false);

  // Review modal
  const [showReview, setShowReview] = useState(false);
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewPhotos, setReviewPhotos] = useState([]);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  // Contact simulation modal
  const [contactModal, setContactModal] = useState(null); // { name, phone, role }

  // Fetch initial order details
  const fetchOrder = async () => {
    try {
      setLoading(true);
      const data = await api.getOrderDetails(orderId);
      setOrderDetails(data);
      if (data.deliveryPartner && data.deliveryPartner.current_lat) {
        setRiderCoords({
          lat: data.deliveryPartner.current_lat,
          lng: data.deliveryPartner.current_lng
        });
      }
    } catch (err) {
      setError(err.message || 'Failed to load order');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();

    // Join Socket Room for this specific order (and rejoin on reconnect)
    const joinOrderRoom = () => socket.emit('join:order', orderId);
    joinOrderRoom();

    const handleStatusUpdate = (data) => {
      if (data.orderId === orderId) {
        setOrderDetails(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            order: {
              ...prev.order,
              status: data.status
            }
          };
        });
      }
    };

    const handleLocationUpdate = (data) => {
      if (data.latitude && data.longitude) {
        setRiderCoords({ lat: data.latitude, lng: data.longitude });
      }
    };

    socket.on('connect', joinOrderRoom);
    socket.on('order:status_update', handleStatusUpdate);
    socket.on('delivery:location_update', handleLocationUpdate);

    return () => {
      socket.off('connect', joinOrderRoom);
      socket.off('order:status_update', handleStatusUpdate);
      socket.off('delivery:location_update', handleLocationUpdate);
    };
  }, [orderId]);

  // Automated gentle rider movement simulation while out for delivery
  useEffect(() => {
    if (orderDetails?.order?.status === 'out_for_delivery') {
      const interval = setInterval(() => {
        setRiderCoords(prev => ({
          lat: prev.lat + (Math.random() - 0.48) * 0.0005,
          lng: prev.lng + (Math.random() - 0.48) * 0.0005
        }));
      }, 4000);
      return () => clearInterval(interval);
    }
  }, [orderDetails?.order?.status]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="w-12 h-12 border-4 border-snakky-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-500 font-bold text-sm">Connecting to live kitchen feed & GPS...</p>
      </div>
    );
  }

  if (error || !orderDetails) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-900">{error || 'Order Not Found'}</h2>
        <button onClick={onBack} className="mt-4 px-6 py-2.5 bg-snakky-500 text-white font-bold text-xs rounded-xl">
          Back to Home
        </button>
      </div>
    );
  }

  const { order, items = [], deliveryPartner, review } = orderDetails;

  const currentStageIndex = STAGES.findIndex(s => s.id === order.status);
  const isCancelled = order.status === 'cancelled';
  const isDelivered = order.status === 'delivered';

  // Handle Order Cancellation
  const handleCancelOrder = async () => {
    try {
      setCancelling(true);
      await api.cancelOrder(order.id, cancelReason);
      setCancelModalOpen(false);
      fetchOrder();
    } catch (err) {
      alert(err.message);
    } finally {
      setCancelling(false);
    }
  };

  // Submit Verified Review (with optional food photos)
  const handleSubmitReview = async () => {
    try {
      const formData = new FormData();
      formData.append('rating', String(rating));
      formData.append('foodRating', String(rating));
      formData.append('deliveryRating', String(rating));
      formData.append('reviewText', reviewText || '');
      reviewPhotos.slice(0, 3).forEach((file) => {
        formData.append('photos', file);
      });

      await api.submitReview(order.id, formData);
      setReviewSubmitted(true);
      setShowReview(false);
      setReviewPhotos([]);
      fetchOrder();
    } catch (err) {
      alert(err.message);
    }
  };

  // Download Invoice PDF
  const handleDownloadInvoice = () => {
    const doc = new jsPDF();

    doc.setFillColor(255, 75, 43);
    doc.rect(0, 0, 210, 35, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text('SNAKKY FOOD ORDER INVOICE', 14, 20);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('Cravings Delivered to Your Doorstep • GSTIN: 29ABCDE1234F1Z5', 14, 28);

    doc.setTextColor(40, 40, 40);
    doc.setFontSize(11);
    doc.text(`Order ID: ${order.id}`, 14, 48);
    doc.text(`Date: ${new Date(order.created_at).toLocaleString()}`, 14, 55);
    doc.text(`Customer: ${order.customer_name} (${order.customer_phone || ''})`, 14, 62);
    doc.text(`Restaurant: ${order.restaurant_name}`, 14, 69);
    doc.text(`Delivery Address: ${order.delivery_address}`, 14, 76);

    doc.setDrawColor(220, 220, 220);
    doc.line(14, 82, 196, 82);

    // Table Header
    doc.setFont('helvetica', 'bold');
    doc.text('Item Description', 14, 90);
    doc.text('Qty', 120, 90);
    doc.text('Unit Price', 145, 90);
    doc.text('Total (INR)', 175, 90);

    doc.line(14, 93, 196, 93);
    doc.setFont('helvetica', 'normal');

    let y = 100;
    items.forEach(it => {
      doc.text(it.name.substring(0, 45), 14, y);
      doc.text(String(it.quantity), 125, y);
      doc.text(`Rs. ${it.price}`, 145, y);
      doc.text(`Rs. ${it.item_total}`, 175, y);
      y += 8;
    });

    doc.line(14, y + 2, 196, y + 2);
    y += 10;

    doc.text(`Subtotal: Rs. ${order.subtotal}`, 130, y); y += 6;
    doc.text(`Delivery Fee: Rs. ${order.delivery_fee}`, 130, y); y += 6;
    doc.text(`Taxes (5% GST): Rs. ${order.tax}`, 130, y); y += 6;
    doc.text(`Platform Fee: Rs. ${order.platform_fee}`, 130, y); y += 6;
    if (order.discount > 0) {
      doc.text(`Discount (${order.coupon_code || 'Promo'}): -Rs. ${order.discount}`, 130, y); y += 6;
    }
    doc.setFont('helvetica', 'bold');
    doc.text(`Grand Total: Rs. ${order.grand_total}`, 130, y); y += 6;
    doc.text(`Payment Status: ${order.payment_status.toUpperCase()} (${order.payment_method})`, 130, y);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.text('Thank you for ordering with SNAKKY! For support: support@snakky.com', 14, 280);

    doc.save(`Snakky_Invoice_${order.id}.pdf`);
  };

  return (
    <div className="min-h-screen bg-gray-50/50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Top Navbar */}
        <div className="flex items-center justify-between">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-snakky-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadInvoice}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-gray-200 hover:border-gray-300 text-gray-700 text-xs font-bold rounded-xl shadow-sm transition-all"
            >
              <Download className="w-3.5 h-3.5 text-snakky-500" />
              <span>Download Invoice</span>
            </button>

            {!isDelivered && !isCancelled && currentStageIndex < 6 && (
              <button
                onClick={() => setCancelModalOpen(true)}
                className="px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
              >
                Cancel Order
              </button>
            )}
          </div>
        </div>

        {/* Order Headline Card */}
        <div className="bg-gradient-to-r from-snakky-600 via-snakky-500 to-amber-500 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-black tracking-widest uppercase bg-white/20 px-3 py-0.5 rounded-full">
                  Live Order Tracker
                </span>
                <span className="text-xs text-white/80">Order #{order.id}</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black">
                {isCancelled && 'Order Cancelled ❌'}
                {isDelivered && 'Craving Delivered! 🎉'}
                {!isCancelled && !isDelivered && (
                  STAGES[currentStageIndex]?.label || 'Tracking Order...'
                )}
              </h1>

              <p className="text-xs text-white/90 mt-1 max-w-md">
                {isCancelled && (order.cancel_reason || 'Order was cancelled')}
                {isDelivered && 'We hope you enjoyed your feast! Please leave a review for the kitchen.'}
                {!isCancelled && !isDelivered && (
                  STAGES[currentStageIndex]?.desc || 'Live updates synced via Socket.IO'
                )}
              </p>
            </div>

            {/* Estimated time box */}
            {!isCancelled && !isDelivered && (
              <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/20 text-center sm:text-right min-w-[150px]">
                <div className="text-[11px] text-white/80 font-bold uppercase tracking-wider">Estimated Time</div>
                <div className="text-2xl font-black text-yellow-300 mt-0.5">
                  {order.estimated_delivery_time || '25-35 mins'}
                </div>
                <div className="text-[10px] text-white/70 mt-1 flex items-center justify-center sm:justify-end gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Live GPS tracking active
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Grid: Stepper & Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Column: 8-Stage Progress Stepper (5 Cols) */}
          <div className="lg:col-span-5 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
            <h3 className="font-extrabold text-gray-900 text-sm pb-2 border-b border-gray-100">
              Delivery Milestones
            </h3>

            {isCancelled ? (
              <div className="p-4 bg-red-50 rounded-2xl text-red-700 text-xs font-semibold">
                This order was cancelled. {order.payment_status === 'refunded' ? 'Full refund has been issued to your original payment method.' : ''}
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                {STAGES.map((stg, idx) => {
                  const isDone = currentStageIndex > idx || isDelivered;
                  const isCurrent = currentStageIndex === idx && !isDelivered;

                  return (
                    <div key={stg.id} className="flex items-start gap-3 relative">
                      {/* Vertical line connecting nodes */}
                      {idx !== STAGES.length - 1 && (
                        <div 
                          className={`absolute left-3.5 top-7 bottom-0 w-0.5 -mb-2 ${
                            isDone ? 'bg-emerald-500' : 'bg-gray-200'
                          }`}
                        />
                      )}

                      {/* Icon Node */}
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold z-10 flex-shrink-0 transition-all ${
                        isDone 
                          ? 'bg-emerald-500 text-white shadow-sm'
                          : isCurrent
                          ? 'bg-snakky-500 text-white ring-4 ring-snakky-100 animate-pulse'
                          : 'bg-gray-100 text-gray-400'
                      }`}>
                        {isDone ? (
                          <CheckCircle className="w-4 h-4" />
                        ) : (
                          <span>{idx + 1}</span>
                        )}
                      </div>

                      {/* Texts */}
                      <div className="flex-1 pb-1">
                        <div className={`text-xs font-bold leading-none ${
                          isCurrent ? 'text-snakky-600 font-extrabold' : isDone ? 'text-gray-900' : 'text-gray-400'
                        }`}>
                          {stg.label}
                        </div>
                        <div className="text-[11px] text-gray-500 mt-1">
                          {stg.desc}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Live Map & Delivery Partner Card (7 Cols) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Live Visual Map Box */}
            <div className="bg-white rounded-3xl overflow-hidden border border-gray-100 shadow-sm flex flex-col">
              <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
                  <span className="text-xs font-extrabold text-gray-800 uppercase tracking-wide">
                    Live GPS Radar
                  </span>
                </div>
                <span className="text-[11px] text-gray-400 font-mono">
                  {riderCoords.lat.toFixed(4)}, {riderCoords.lng.toFixed(4)}
                </span>
              </div>

              {/* Styled Interactive SVG Radar Map */}
              <div className="relative h-72 sm:h-80 w-full bg-[#1e232a] overflow-hidden flex items-center justify-center">
                {/* Map Grid Background Pattern */}
                <svg className="absolute inset-0 w-full h-full opacity-20" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#ffffff" strokeWidth="1"/>
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#grid)" />
                </svg>

                {/* Road Network Lines Simulation */}
                <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
                  {/* Road Path from Restaurant (Left) to Customer (Right) */}
                  <path
                    d="M 60 210 Q 180 120, 260 170 T 480 90"
                    fill="none"
                    stroke="#475569"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 60 210 Q 180 120, 260 170 T 480 90"
                    fill="none"
                    stroke="#ff4b2b"
                    strokeWidth="4"
                    strokeDasharray="6,6"
                    className="animate-pulse"
                  />
                </svg>

                {/* Point 1: Restaurant Pin */}
                <div className="absolute left-8 bottom-12 flex flex-col items-center">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-lg border-2 border-white">
                    <Store className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold text-white bg-black/80 px-2 py-0.5 rounded-full mt-1.5 shadow">
                    {order.restaurant_name}
                  </span>
                </div>

                {/* Point 2: Delivery Rider Pin (Pulsing and Animated) */}
                <div 
                  className="absolute flex flex-col items-center transition-all duration-1000 z-20"
                  style={{
                    left: `${Math.min(75, Math.max(25, 20 + ((currentStageIndex || 1) * 8)))}%`,
                    top: `${Math.min(65, Math.max(30, 60 - ((currentStageIndex || 1) * 4)))}%`
                  }}
                >
                  <div className="w-11 h-11 rounded-full bg-snakky-500 text-white flex items-center justify-center shadow-xl border-2 border-white delivery-pulse">
                    <Bike className="w-6 h-6 animate-bounce" />
                  </div>
                  <span className="text-[10px] font-black text-white bg-snakky-600 px-2 py-0.5 rounded-full mt-1 shadow-lg">
                    {deliveryPartner?.partner_name || 'Rider En Route'}
                  </span>
                </div>

                {/* Point 3: Customer Destination Pin */}
                <div className="absolute right-8 top-10 flex flex-col items-center">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg border-2 border-white">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold text-white bg-black/80 px-2 py-0.5 rounded-full mt-1.5 shadow">
                    Your Doorstep
                  </span>
                </div>

                {/* Map Overlay Controls */}
                <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-md text-white text-[10px] px-3 py-1.5 rounded-xl border border-white/10 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                  <span>{order.delivery_address?.split(',')[0]}</span>
                </div>
              </div>

              {/* Delivery Partner Details Card */}
              {deliveryPartner && (
                <div className="p-5 border-t border-gray-100 flex items-center justify-between bg-white">
                  <div className="flex items-center gap-3">
                    <img
                      src={deliveryPartner.partner_avatar || 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=150&q=80'}
                      alt={deliveryPartner.partner_name}
                      className="w-12 h-12 rounded-2xl object-cover ring-2 ring-snakky-100"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-extrabold text-sm text-gray-900">{deliveryPartner.partner_name}</h4>
                        <span className="flex items-center gap-0.5 text-[10px] font-bold bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {deliveryPartner.rating || 4.9}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 font-medium">
                        {deliveryPartner.vehicle_type} • {deliveryPartner.vehicle_number}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setContactModal({ name: deliveryPartner.partner_name, phone: deliveryPartner.partner_phone, role: 'Delivery Partner' })}
                      className="w-10 h-10 rounded-xl bg-gray-50 hover:bg-snakky-50 text-gray-700 hover:text-snakky-600 border border-gray-200 flex items-center justify-center transition-colors shadow-sm"
                      title="Call Rider"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setContactModal({ name: deliveryPartner.partner_name, phone: deliveryPartner.partner_phone, role: 'Delivery Partner' })}
                      className="w-10 h-10 rounded-xl bg-gray-50 hover:bg-snakky-50 text-gray-700 hover:text-snakky-600 border border-gray-200 flex items-center justify-center transition-colors shadow-sm"
                      title="Message Rider"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Review CTA when delivered */}
            {isDelivered && (
              <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-amber-500 mx-auto" />
                <h3 className="font-black text-gray-900 text-base">How was your craving experience?</h3>
                <p className="text-xs text-gray-600 max-w-sm mx-auto">
                  Help {order.restaurant_name} and our delivery champions improve by sharing your thoughts.
                </p>
                {review || reviewSubmitted ? (
                  <div className="p-3 bg-white rounded-2xl border border-amber-200 text-xs font-bold text-emerald-700">
                    ⭐ Thank you! Your review has been recorded.
                  </div>
                ) : (
                  <button
                    onClick={() => setShowReview(true)}
                    className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
                  >
                    Rate & Review Order
                  </button>
                )}
              </div>
            )}

            {/* Order Items summary card */}
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-3">
              <h4 className="font-extrabold text-gray-900 text-sm pb-2 border-b border-gray-100">
                Order Summary ({items.length} items)
              </h4>
              <div className="divide-y divide-gray-100">
                {items.map(it => (
                  <div key={it.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-gray-800">
                      {it.quantity}x {it.name}
                    </span>
                    <span className="font-bold text-gray-900">₹{it.item_total}</span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-extrabold text-gray-900">
                <span>Grand Total ({order.payment_method})</span>
                <span className="text-sm text-snakky-600">₹{order.grand_total}</span>
              </div>
            </div>

          </div>

        </div>

      </div>

      {/* Review Modal */}
      {showReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-gray-900 text-base">Rate {order.restaurant_name}</h3>
              <button onClick={() => setShowReview(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 py-3">
              {[1, 2, 3, 4, 5].map(st => (
                <button
                  key={st}
                  onClick={() => setRating(st)}
                  className="p-1 hover:scale-110 transition-transform"
                >
                  <Star className={`w-8 h-8 ${st <= rating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              placeholder="What made this order special? Taste, packaging, delivery speed..."
              value={reviewText}
              onChange={e => setReviewText(e.target.value)}
              className="w-full p-3 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-snakky-500"
            />

            <div>
              <label className="text-[11px] font-bold text-gray-600 block mb-1">
                Upload Food Photos (optional, max 3)
              </label>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => setReviewPhotos(Array.from(e.target.files || []).slice(0, 3))}
                className="w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-snakky-50 file:text-snakky-600 hover:file:bg-snakky-100"
              />
            </div>

            <button
              onClick={handleSubmitReview}
              className="w-full py-3 bg-snakky-500 hover:bg-snakky-600 text-white font-extrabold text-xs rounded-xl shadow-md transition-colors"
            >
              Submit Verified Review
            </button>
          </div>
        </div>
      )}

      {/* Contact modal simulation */}
      {contactModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-snakky-50 text-snakky-500 flex items-center justify-center mx-auto">
              <Phone className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-extrabold text-gray-900 text-base">{contactModal.name}</h3>
              <p className="text-xs text-gray-500">{contactModal.role}</p>
              <div className="mt-3 p-3 bg-gray-50 rounded-xl font-mono text-sm font-bold text-gray-800">
                {contactModal.phone || '+91 9911223344'}
              </div>
            </div>
            <button
              onClick={() => setContactModal(null)}
              className="w-full py-2.5 bg-gray-900 text-white font-bold text-xs rounded-xl"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Cancel Order Modal */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-gray-900 text-base">Cancel Order?</h3>
              <button onClick={() => setCancelModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              Are you sure you want to cancel order #{order.id}? Once cancelled, if you paid online, a full refund of ₹{order.grand_total} will be initiated immediately.
            </p>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">Reason for cancellation</label>
              <select
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                className="w-full p-2.5 text-xs bg-gray-50 border border-gray-200 rounded-xl font-medium"
              >
                <option value="Change of plans">Change of plans</option>
                <option value="Ordered by mistake">Ordered by mistake</option>
                <option value="Delivery time too long">Delivery time too long</option>
                <option value="Want to change delivery address">Want to change delivery address</option>
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setCancelModalOpen(false)}
                className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl"
              >
                Keep Order
              </button>
              <button
                onClick={handleCancelOrder}
                disabled={cancelling}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
