import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { 
  Store, Power, Clock, CheckCircle2, XCircle, Plus, 
  Edit, Trash2, TrendingUp, DollarSign, PackageCheck, AlertCircle, 
  Sparkles, ChevronRight, X
} from 'lucide-react';

export default function RestaurantDashboardPage() {
  const { user } = useAuth();
  const [restaurant, setRestaurant] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [orders, setOrders] = useState([]);
  const [selectedStatusTab, setSelectedStatusTab] = useState('all');
  const [menuItems, setMenuItems] = useState([]);
  const [categories, setCategories] = useState([]);
  
  const [activeTab, setActiveTab] = useState('orders'); // 'orders', 'menu', 'analytics'
  const [loading, setLoading] = useState(true);

  // New item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    category_id: '',
    price: '',
    original_price: '',
    description: '',
    image_url: '',
    is_veg: true,
    is_bestseller: false,
    preparation_time: 15,
    calories: 350
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [rest, ords, menuRes, analyticsRes] = await Promise.all([
        api.getMyRestaurant(),
        api.getRestaurantOrders(),
        api.getRestaurantMenu(),
        api.getRestaurantAnalytics()
      ]);
      setRestaurant(rest);
      setOrders(ords);
      setMenuItems(menuRes.items || []);
      setCategories(menuRes.categories || []);
      setAnalytics(analyticsRes);

      // Join restaurant socket room
      if (rest) {
        socket.emit('join:restaurant', rest.id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Listen for new orders in real time
    socket.on('restaurant:new_order', (data) => {
      // Play audio notification or reload orders
      loadData();
    });

    socket.on('restaurant:order_cancelled', () => {
      loadData();
    });

    return () => {
      socket.off('restaurant:new_order');
      socket.off('restaurant:order_cancelled');
    };
  }, []);

  const handleToggleOnline = async () => {
    if (!restaurant) return;
    try {
      const next = !restaurant.is_active;
      await api.updateRestaurantStatus(next);
      setRestaurant(prev => ({ ...prev, is_active: next ? 1 : 0 }));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleUpdateOrderStatus = async (orderId, newStatus, cancelReason) => {
    try {
      await api.updateRestaurantOrderStatus(orderId, { status: newStatus, cancelReason });
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleToggleItemAvailability = async (item) => {
    try {
      const next = item.is_available ? 0 : 1;
      await api.updateRestaurantMenuItem(item.id, { is_available: next });
      setMenuItems(prev => prev.map(it => it.id === item.id ? { ...it, is_available: next } : it));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteItem = async (itemId) => {
    if (!confirm('Are you sure you want to delete this menu dish?')) return;
    try {
      await api.deleteRestaurantMenuItem(itemId);
      setMenuItems(prev => prev.filter(it => it.id !== itemId));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    try {
      if (editingItem) {
        await api.updateRestaurantMenuItem(editingItem.id, formData);
      } else {
        await api.addRestaurantMenuItem(formData);
      }
      setItemModalOpen(false);
      setEditingItem(null);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="w-12 h-12 border-4 border-snakky-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-500 font-bold text-sm">Loading restaurant kitchen console...</p>
      </div>
    );
  }

  const filteredOrders = orders.filter(ord => {
    if (selectedStatusTab === 'all') return true;
    if (selectedStatusTab === 'pending') return ord.status === 'placed';
    if (selectedStatusTab === 'preparing') return ['accepted', 'preparing'].includes(ord.status);
    if (selectedStatusTab === 'ready') return ['ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery'].includes(ord.status);
    if (selectedStatusTab === 'completed') return ord.status === 'delivered';
    if (selectedStatusTab === 'cancelled') return ord.status === 'cancelled';
    return true;
  });

  return (
    <div className="min-h-screen bg-gray-50/50 pb-20">
      
      {/* Top Banner with Restaurant Switch / Duty Toggle */}
      <div className="bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={restaurant?.logo_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=150&q=80'}
                alt={restaurant?.name}
                className="w-16 h-16 rounded-2xl object-cover border border-gray-100 shadow-sm"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                    {restaurant?.name || 'Restaurant Console'}
                  </h1>
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full uppercase">
                    Partner Kitchen
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{restaurant?.address}</p>
              </div>
            </div>

            {/* Online / Offline Status Button */}
            <div className="flex items-center gap-3">
              <button
                onClick={handleToggleOnline}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-sm transition-all ${
                  restaurant?.is_active
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-emerald-500/20'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                <Power className="w-4 h-4" />
                <span>{restaurant?.is_active ? 'Accepting Orders (Online)' : 'Kitchen Closed (Offline)'}</span>
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b border-gray-100 mt-6 gap-8 text-xs font-bold">
            <button
              onClick={() => setActiveTab('orders')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'orders' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              <span>Live Orders Queue</span>
              {orders.filter(o => o.status === 'placed').length > 0 && (
                <span className="bg-snakky-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-bounce">
                  {orders.filter(o => o.status === 'placed').length} NEW
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('menu')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'menu' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              <span>Menu Management</span>
              <span className="bg-gray-100 text-gray-600 text-[10px] px-2 py-0.5 rounded-full">
                {menuItems.length} Dishes
              </span>
            </button>

            <button
              onClick={() => setActiveTab('analytics')}
              className={`pb-3 border-b-2 flex items-center gap-2 transition-all ${
                activeTab === 'analytics' ? 'border-snakky-500 text-snakky-600 font-black' : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Sales & Reports</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 mt-8">
        
        {/* STATS OVERVIEW ROW */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Today's Revenue</div>
            <div className="text-2xl font-black text-gray-900 mt-1">₹{analytics?.stats?.todayRevenue || 0}</div>
            <div className="text-[10px] text-emerald-600 font-bold mt-1">From verified paid orders</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Total Orders</div>
            <div className="text-2xl font-black text-snakky-600 mt-1">{analytics?.stats?.totalOrders || orders.length}</div>
            <div className="text-[10px] text-gray-400 font-bold mt-1">All-time transactions</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Active In Kitchen</div>
            <div className="text-2xl font-black text-amber-500 mt-1">
              {orders.filter(o => ['placed', 'accepted', 'preparing'].includes(o.status)).length}
            </div>
            <div className="text-[10px] text-amber-600 font-bold mt-1">Orders requiring action</div>
          </div>

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
            <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Kitchen Rating</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">⭐ {restaurant?.rating || 4.8}</div>
            <div className="text-[10px] text-emerald-700 font-bold mt-1">{restaurant?.total_ratings || 100}+ customer reviews</div>
          </div>
        </div>

        {/* TAB 1: ORDERS QUEUE */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            
            {/* Filter pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              {[
                { id: 'all', label: 'All Orders' },
                { id: 'pending', label: 'New Orders' },
                { id: 'preparing', label: 'In Kitchen' },
                { id: 'ready', label: 'Out for Pickup/Delivery' },
                { id: 'completed', label: 'Completed' },
                { id: 'cancelled', label: 'Cancelled' }
              ].map(st => (
                <button
                  key={st.id}
                  onClick={() => setSelectedStatusTab(st.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                    selectedStatusTab === st.id
                      ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Orders Feed */}
            <div className="space-y-4">
              {filteredOrders.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-gray-100">
                  <PackageCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <h3 className="font-bold text-gray-800 text-sm">No orders in this category</h3>
                  <p className="text-xs text-gray-400 mt-1">New incoming cravings will show up here instantly in real time.</p>
                </div>
              ) : (
                filteredOrders.map(ord => (
                  <div key={ord.id} className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-gray-900 text-base">#{ord.id}</span>
                          <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                            ord.status === 'placed' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                            ord.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                            ord.status === 'cancelled' ? 'bg-red-100 text-red-800' :
                            'bg-snakky-100 text-snakky-800'
                          }`}>
                            {ord.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 mt-0.5">
                          Ordered by <strong className="text-gray-700">{ord.customer_name}</strong> ({ord.customer_phone || 'Customer'}) • {new Date(ord.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>

                      <div className="text-right">
                        <div className="text-lg font-black text-gray-900">₹{ord.grand_total}</div>
                        <span className={`text-[10px] font-bold uppercase ${ord.payment_status === 'paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {ord.payment_status} ({ord.payment_method})
                        </span>
                      </div>
                    </div>

                    {/* Order items */}
                    <div className="bg-gray-50 rounded-2xl p-4 space-y-2">
                      {ord.items && ord.items.map((it, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-gray-800">
                            <strong className="text-snakky-600">{it.quantity}x</strong> {it.name}
                          </span>
                          <span className="font-bold text-gray-900">₹{it.item_total}</span>
                        </div>
                      ))}
                      {ord.delivery_instructions && (
                        <div className="pt-2 border-t border-gray-200 text-[11px] text-gray-500 italic">
                          Instructions: "{ord.delivery_instructions}"
                        </div>
                      )}
                    </div>

                    {/* Action buttons depending on status */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {ord.status === 'placed' && (
                        <>
                          <button
                            onClick={() => handleUpdateOrderStatus(ord.id, 'cancelled', 'Kitchen busy')}
                            className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs rounded-xl transition-colors"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleUpdateOrderStatus(ord.id, 'accepted')}
                            className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
                          >
                            Accept Order ✓
                          </button>
                        </>
                      )}

                      {ord.status === 'accepted' && (
                        <button
                          onClick={() => handleUpdateOrderStatus(ord.id, 'preparing')}
                          className="px-6 py-2 bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
                        >
                          Start Food Prep 🍳
                        </button>
                      )}

                      {ord.status === 'preparing' && (
                        <button
                          onClick={() => handleUpdateOrderStatus(ord.id, 'ready_for_pickup')}
                          className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
                        >
                          Mark Ready for Pickup 📦
                        </button>
                      )}

                      {['ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery'].includes(ord.status) && (
                        <span className="text-xs font-bold text-gray-400">
                          Handed to delivery partner • Tracking in progress
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MENU MANAGEMENT */}
        {activeTab === 'menu' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-gray-900 text-lg">Menu & Dishes</h3>
                <p className="text-xs text-gray-500">Add new culinary items, set prices, and control availability</p>
              </div>

              <button
                onClick={() => {
                  setEditingItem(null);
                  setFormData({
                    name: '',
                    category_id: categories[0]?.id || 'cat-biryani',
                    price: '',
                    original_price: '',
                    description: '',
                    image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
                    is_veg: true,
                    is_bestseller: false,
                    preparation_time: 15,
                    calories: 350
                  });
                  setItemModalOpen(true);
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-snakky-500 hover:bg-snakky-600 text-white font-extrabold text-xs rounded-2xl shadow-md transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Food Item</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {menuItems.map(item => (
                <div key={item.id} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="h-40 rounded-2xl overflow-hidden bg-gray-100 mb-3 relative">
                      <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                      <span className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-black text-white ${item.is_veg ? 'bg-emerald-600' : 'bg-red-600'}`}>
                        {item.is_veg ? 'VEG' : 'NON-VEG'}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-extrabold text-gray-900 text-sm">{item.name}</h4>
                      <span className="font-black text-gray-900 text-sm">₹{item.price}</span>
                    </div>

                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.description}</p>
                    <span className="text-[10px] font-bold text-snakky-600 bg-snakky-50 px-2 py-0.5 rounded mt-2 inline-block">
                      {item.category_name}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                    <button
                      onClick={() => handleToggleItemAvailability(item)}
                      className={`text-xs font-bold px-3 py-1 rounded-xl transition-colors ${
                        item.is_available ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {item.is_available ? '✓ In Stock' : '✕ Out of Stock'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          setEditingItem(item);
                          setFormData({
                            name: item.name,
                            category_id: item.category_id,
                            price: item.price,
                            original_price: item.original_price || item.price,
                            description: item.description,
                            image_url: item.image_url,
                            is_veg: Boolean(item.is_veg),
                            is_bestseller: Boolean(item.is_bestseller),
                            preparation_time: item.preparation_time || 15,
                            calories: item.calories || 350
                          });
                          setItemModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-snakky-600 hover:bg-gray-100"
                      >
                        <Edit className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: SALES & REPORTS */}
        {activeTab === 'analytics' && (
          <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm space-y-6">
            <h3 className="font-black text-gray-900 text-lg">Sales Performance & Order Metrics</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 bg-gradient-to-br from-snakky-500 to-amber-500 text-white rounded-3xl shadow-sm">
                <span className="text-xs font-bold text-white/80">Net Sales Volume</span>
                <div className="text-3xl font-black mt-2">₹{analytics?.stats?.todayRevenue || 0}</div>
                <p className="text-xs text-white/80 mt-1">Calculated directly from confirmed orders</p>
              </div>

              <div className="p-6 bg-gray-50 rounded-3xl border border-gray-200">
                <span className="text-xs font-bold text-gray-400">Order Fulfillment Rate</span>
                <div className="text-3xl font-black text-emerald-600 mt-2">98.4%</div>
                <p className="text-xs text-gray-500 mt-1">Excellence in quick dispatch</p>
              </div>

              <div className="p-6 bg-gray-50 rounded-3xl border border-gray-200">
                <span className="text-xs font-bold text-gray-400">Average Preparation Time</span>
                <div className="text-3xl font-black text-gray-900 mt-2">14 mins</div>
                <p className="text-xs text-gray-500 mt-1">Faster than 90% of kitchens</p>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Add / Edit Menu Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h3 className="font-extrabold text-gray-900 text-base">
                {editingItem ? 'Edit Dish' : 'Add New Food Item'}
              </h3>
              <button onClick={() => setItemModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Artisanal Garlic Butter Naan"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-gray-700 block mb-1">Category</label>
                  <select
                    value={formData.category_id}
                    onChange={e => setFormData({ ...formData, category_id: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-700 block mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={formData.price}
                    onChange={e => setFormData({ ...formData, price: parseFloat(e.target.value) })}
                    className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Food Photography Image URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://images.unsplash.com/..."
                  value={formData.image_url}
                  onChange={e => setFormData({ ...formData, image_url: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Appetizing description of ingredients and flavors..."
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="flex items-center gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700">
                  <input
                    type="checkbox"
                    checked={formData.is_veg}
                    onChange={e => setFormData({ ...formData, is_veg: e.target.checked })}
                    className="rounded text-emerald-600"
                  />
                  <span>🌱 Pure Vegetarian</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700">
                  <input
                    type="checkbox"
                    checked={formData.is_bestseller}
                    onChange={e => setFormData({ ...formData, is_bestseller: e.target.checked })}
                    className="rounded text-amber-500"
                  />
                  <span>🔥 Mark as Bestseller</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-snakky-500 hover:bg-snakky-600 text-white font-extrabold text-xs rounded-xl shadow-md"
                >
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
