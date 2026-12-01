import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { 
  Bike, Power, MapPin, Phone, CheckCircle, Navigation, 
  DollarSign, Package, Clock, ShieldCheck, Star, Sparkles, AlertCircle 
} from 'lucide-react';

export default function DeliveryPartnerDashboardPage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [availableJobs, setAvailableJobs] = useState([]);
  const [history, setHistory] = useState([]);
  const [summary, setSummary] = useState(null);
  const [activeTab, setActiveTab] = useState('active'); // 'active', 'jobs', 'history'
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      setLoading(true);
      const [profData, jobs, histData] = await Promise.all([
        api.getDeliveryProfile(),
        api.getAvailableJobs(),
        api.getDeliveryHistory()
      ]);
      setProfile(profData.partner);
      setActiveOrder(profData.activeOrder);
      setAvailableJobs(jobs);
      setHistory(histData.trips || []);
      setSummary(histData.summary);

      if (profData.partner) {
        socket.emit('join:delivery', profData.partner.id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const handleReconnect = () => {
      if (profile?.id) {
        socket.emit('join:delivery', profile.id);
      }
    };
    const handleNewJob = () => loadData();

    socket.on('connect', handleReconnect);
    socket.on('delivery:new_job_available', handleNewJob);

    return () => {
      socket.off('connect', handleReconnect);
      socket.off('delivery:new_job_available', handleNewJob);
    };
  }, [profile?.id]);

  const handleToggleOnline = async () => {
    if (!profile) return;
    try {
      const next = !profile.is_online;
      await api.updateDeliveryStatus(next);
      setProfile(prev => ({ ...prev, is_online: next ? 1 : 0 }));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAcceptJob = async (orderId) => {
    try {
      await api.acceptDeliveryJob(orderId);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const [gpsStatus, setGpsStatus] = useState('');

  const handleUpdateStatus = async (newStatus) => {
    if (!activeOrder) return;
    try {
      await api.updateDeliveryOrderStatus(activeOrder.id, newStatus);
      // Emit GPS coordinate jump to order_number room
      if (newStatus === 'picked_up' || newStatus === 'out_for_delivery') {
        const lat = 12.9750 + (Math.random() - 0.5) * 0.005;
        const lng = 77.6300 + (Math.random() - 0.5) * 0.005;
        await api.updateDeliveryLocation({
          latitude: lat,
          longitude: lng,
          orderId: activeOrder.order_number || activeOrder.id
        }).catch(() => {});
      }
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleShareLiveGps = () => {
    if (!activeOrder) return;
    const sendCoords = async (latitude, longitude) => {
      try {
        await api.updateDeliveryLocation({
          latitude,
          longitude,
          orderId: activeOrder.order_number || activeOrder.id
        });
        setGpsStatus(`Live GPS synced (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
        setTimeout(() => setGpsStatus(''), 3500);
      } catch (err) {
        alert(err.message);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude),
        () => sendCoords(12.9742 + (Math.random() - 0.5) * 0.01, 77.6315 + (Math.random() - 0.5) * 0.01)
      );
    } else {
      sendCoords(12.9742, 77.6315);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="w-12 h-12 border-4 border-snakky-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-500 font-bold text-sm">Connecting to Snakky Rider Fleet GPS...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50/50 pb-20">
      
      {/* Top Banner with Rider Profile & Duty Switch */}
      <div className="bg-gray-900 text-white border-b border-gray-800 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-snakky-500 p-0.5 shadow-md">
                <img
                  src={profile?.avatar || 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=150&q=80'}
                  alt={profile?.name}
                  className="w-full h-full object-cover rounded-2xl"
                />
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-black tracking-tight">{profile?.name || user?.name}</h1>
                  <span className="flex items-center gap-1 text-[10px] font-bold bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/30">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {profile?.rating || 4.9} Rating
                  </span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-2">
                  <Bike className="w-3.5 h-3.5 text-snakky-500" />
                  <span>{profile?.vehicle_type} ({profile?.vehicle_number || 'KA-01-EQ-4491'})</span>
                </p>
              </div>
            </div>

            {/* Online / Offline Switch */}
            <button
              onClick={handleToggleOnline}
              className={`flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg transition-all ${
                profile?.is_online
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/25 ring-2 ring-emerald-400'
                  : 'bg-gray-800 hover:bg-gray-700 text-gray-400 border border-gray-700'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>{profile?.is_online ? 'ON DUTY (ONLINE)' : 'OFF DUTY (OFFLINE)'}</span>
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b border-gray-800 mt-6 gap-8 text-xs font-bold">
            <button
              onClick={() => setActiveTab('active')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'active' ? 'border-snakky-500 text-snakky-500 font-black' : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <span>Current Delivery</span>
              {activeOrder && (
                <span className="bg-emerald-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-pulse">
                  1 ACTIVE
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('jobs')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'jobs' ? 'border-snakky-500 text-snakky-500 font-black' : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <span>Available Jobs ({availableJobs.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'history' ? 'border-snakky-500 text-snakky-500 font-black' : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Earnings & Trips</span>
            </button>
          </div>

        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 mt-8">
        
        {/* Earnings Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Total Earnings</div>
            <div className="text-2xl font-black text-gray-900 mt-1">₹{profile?.total_earnings || summary?.totalEarnings || 0}</div>
            <div className="text-[10px] text-emerald-600 font-bold mt-1">Direct deposit ready</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Trips Completed</div>
            <div className="text-2xl font-black text-snakky-600 mt-1">{profile?.total_deliveries || 0}</div>
            <div className="text-[10px] text-gray-400 font-bold mt-1">100% on-time record</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Per Delivery Pay</div>
            <div className="text-2xl font-black text-amber-500 mt-1">₹50 + Tips</div>
            <div className="text-[10px] text-amber-600 font-bold mt-1">Instant credit on dropoff</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Fleet Standing</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">Top Tier</div>
            <div className="text-[10px] text-emerald-700 font-bold mt-1">Priority dispatch enabled</div>
          </div>
        </div>

        {/* TAB 1: ACTIVE ORDER VIEW */}
        {activeTab === 'active' && (
          <div>
            {!activeOrder ? (
              <div className="bg-white rounded-3xl p-12 text-center border border-gray-100 shadow-sm max-w-xl mx-auto">
                <Bike className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-black text-gray-900">No Active Delivery</h3>
                <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                  You are currently available for deliveries. Check the "Available Jobs" tab to pick up waiting orders from Indiranagar kitchens!
                </p>
                <button
                  onClick={() => setActiveTab('jobs')}
                  className="mt-6 px-6 py-2.5 bg-snakky-500 text-white font-extrabold text-xs rounded-xl shadow-md"
                >
                  View Available Orders
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm space-y-6 max-w-3xl mx-auto">
                <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-snakky-600 bg-snakky-50 px-2.5 py-1 rounded-full">
                      Active Delivery Job
                    </span>
                    <h2 className="text-2xl font-black text-gray-900 mt-1">Order #{activeOrder.id}</h2>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-gray-400 block">Collect from Customer</span>
                    <span className="text-xl font-black text-gray-900">
                      {activeOrder.payment_method === 'COD' ? `₹${activeOrder.grand_total} (CASH)` : 'PAID ONLINE'}
                    </span>
                  </div>
                </div>

                {/* Pickup vs Dropoff Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Step A: Pickup */}
                  <div className="p-5 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-800 uppercase flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-amber-600" />
                        1. Kitchen Pickup
                      </span>
                    </div>
                    <h4 className="font-extrabold text-gray-900 text-sm">{activeOrder.restaurant_name}</h4>
                    <p className="text-xs text-gray-600">{activeOrder.restaurant_address}</p>
                    <div className="pt-2">
                      <a
                        href={`tel:${activeOrder.restaurant_phone || '+918041152233'}`}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-amber-900 shadow-sm"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Call Kitchen</span>
                      </a>
                    </div>
                  </div>

                  {/* Step B: Dropoff */}
                  <div className="p-5 bg-emerald-50/60 rounded-2xl border border-emerald-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-800 uppercase flex items-center gap-1">
                        <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                        2. Customer Delivery
                      </span>
                    </div>
                    <h4 className="font-extrabold text-gray-900 text-sm">{activeOrder.customer_name}</h4>
                    <p className="text-xs text-gray-600">{activeOrder.delivery_address}</p>
                    <div className="pt-2">
                      <a
                        href={`tel:${activeOrder.customer_phone || '+919711223344'}`}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-emerald-300 rounded-lg text-xs font-bold text-emerald-900 shadow-sm"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Call Customer</span>
                      </a>
                    </div>
                  </div>
                </div>

                {/* Items to deliver */}
                <div className="p-4 bg-gray-50 rounded-2xl space-y-1.5 text-xs">
                  <span className="font-bold text-gray-400 uppercase text-[10px]">Package Contents:</span>
                  {activeOrder.items && activeOrder.items.map(it => (
                    <div key={it.id} className="flex justify-between font-semibold text-gray-800">
                      <span>{it.quantity}x {it.name}</span>
                      <span>₹{it.item_total}</span>
                    </div>
                  ))}
                </div>

                {/* Status Changer Actions */}
                <div className="pt-4 border-t border-gray-100 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-700">Update Delivery Progress:</span>
                    <button
                      type="button"
                      onClick={handleShareLiveGps}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-extrabold border border-blue-200 transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Broadcast Live GPS</span>
                    </button>
                  </div>
                  {gpsStatus && (
                    <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                      📡 {gpsStatus}
                    </div>
                  )}
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      onClick={() => handleUpdateStatus('picked_up')}
                      disabled={activeOrder.status === 'picked_up' || activeOrder.status === 'out_for_delivery'}
                      className={`py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                        activeOrder.status === 'delivery_partner_assigned'
                          ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-md'
                          : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      ✓ 1. Food Picked Up
                    </button>

                    <button
                      onClick={() => handleUpdateStatus('out_for_delivery')}
                      disabled={activeOrder.status === 'out_for_delivery'}
                      className={`py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                        activeOrder.status === 'picked_up'
                          ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md'
                          : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      🛵 2. Out For Delivery
                    </button>

                    <button
                      onClick={() => handleUpdateStatus('delivered')}
                      className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shadow-md transition-all"
                    >
                      🎉 3. Mark Delivered (+₹50)
                    </button>
                  </div>
                </div>

              </div>
            )}
          </div>
        )}

        {/* TAB 2: AVAILABLE DELIVERY JOBS */}
        {activeTab === 'jobs' && (
          <div className="space-y-4 max-w-3xl mx-auto">
            <h3 className="font-extrabold text-gray-900 text-lg">Available Delivery Requests</h3>
            {availableJobs.length === 0 ? (
              <div className="bg-white rounded-3xl p-12 text-center border border-gray-100 shadow-sm">
                <Clock className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <h4 className="font-bold text-gray-800 text-sm">No pending pickup requests</h4>
                <p className="text-xs text-gray-400 mt-1">Orders ready for pickup will appear here with instant accept options.</p>
              </div>
            ) : (
              availableJobs.map(job => (
                <div key={job.id} className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-gray-900 text-base">#{job.id}</span>
                      <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                        Ready for Pickup
                      </span>
                    </div>
                    <p className="text-xs font-bold text-snakky-600">{job.restaurant_name}</p>
                    <p className="text-xs text-gray-500">{job.delivery_address}</p>
                    <div className="text-[11px] text-gray-400 pt-1">
                      {job.item_count} items • Order value ₹{job.grand_total} • Trip payout ₹50
                    </div>
                  </div>

                  <button
                    onClick={() => handleAcceptJob(job.id)}
                    className="px-6 py-3 bg-snakky-500 hover:bg-snakky-600 text-white font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition-all flex-shrink-0"
                  >
                    Accept Trip ✓
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: EARNINGS & TRIP HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-6 max-w-4xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
                <div className="text-[11px] font-bold text-gray-400 uppercase">Today's Earnings</div>
                <div className="text-2xl font-black text-emerald-600 mt-1">₹{summary?.todayEarnings || 0}</div>
                <div className="text-[10px] text-gray-400 font-bold mt-1">{summary?.todayTrips || 0} trips today</div>
              </div>
              <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
                <div className="text-[11px] font-bold text-gray-400 uppercase">Last 7 Days Earnings</div>
                <div className="text-2xl font-black text-snakky-600 mt-1">₹{summary?.weeklyEarnings || 0}</div>
                <div className="text-[10px] text-gray-400 font-bold mt-1">{summary?.weeklyTrips || 0} trips this week</div>
              </div>
              <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
                <div className="text-[11px] font-bold text-gray-400 uppercase">Lifetime Earnings</div>
                <div className="text-2xl font-black text-gray-900 mt-1">₹{summary?.totalEarnings || profile?.total_earnings || 0}</div>
                <div className="text-[10px] text-gray-400 font-bold mt-1">{summary?.totalDeliveries || profile?.total_deliveries || 0} total trips</div>
              </div>
            </div>

            {Array.isArray(summary?.dailyBreakdown) && summary.dailyBreakdown.length > 0 && (
              <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
                <h4 className="font-extrabold text-gray-900 text-sm mb-3">Daily Earnings Breakdown</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {summary.dailyBreakdown.map((d) => (
                    <div key={d.date} className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                      <div className="text-[10px] font-bold text-gray-400">{d.date}</div>
                      <div className="text-base font-black text-emerald-600 mt-0.5">₹{d.earnings}</div>
                      <div className="text-[10px] text-gray-500 font-semibold">{d.trips} trip(s)</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm space-y-6">
              <h3 className="font-black text-gray-900 text-lg">Completed Delivery Trips & Payouts</h3>

              <div className="divide-y divide-gray-100">
                {history.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">No completed trips yet.</p>
                ) : (
                  history.map((trip, idx) => (
                    <div key={idx} className="py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-extrabold text-gray-900 text-sm">#{trip.order_number || trip.id}</div>
                        <div className="text-xs text-gray-500">{trip.restaurant_name} ➔ {trip.delivery_address?.split(',')[0]}</div>
                        <div className="text-[10px] text-gray-400 mt-0.5">{new Date(trip.updated_at).toLocaleString()}</div>
                      </div>

                      <div className="text-right">
                        <div className="text-emerald-600 font-black text-base">+₹50.00</div>
                        <span className="text-[10px] font-bold text-gray-400">Credited to Balance</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
