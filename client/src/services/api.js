import { API_URL } from './config';

async function request(endpoint, options = {}) {
  const token = localStorage.getItem('snakky_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  if (!API_URL) {
    throw new Error('Backend API URL (VITE_API_URL) is not configured.');
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }

  if (!contentType.includes('application/json')) {
    const err = new Error('Unexpected non-JSON response from backend API.');
    err.status = response.status;
    throw err;
  }

  return data;
}

export const api = {
  // Auth
  register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  demoLogin: (role) => request('/auth/demo-login', { method: 'POST', body: JSON.stringify({ role }) }),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  verifyOtp: (payload) => request('/auth/verify-otp', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: () => request('/auth/me'),
  updateProfile: (payload) => request('/auth/profile', { method: 'PUT', body: JSON.stringify(payload) }),
  getAddresses: () => request('/auth/addresses'),
  addAddress: (payload) => request('/auth/addresses', { method: 'POST', body: JSON.stringify(payload) }),
  deleteAddress: (id) => request(`/auth/addresses/${id}`, { method: 'DELETE' }),
  getNotifications: () => request('/auth/notifications'),
  markNotificationRead: (id) => request(`/auth/notifications/${id}/read`, { method: 'PUT' }),

  // Public Platform Config
  getPublicSettings: () => request('/platform/settings'),

  // Restaurants & Discovery
  getDiscovery: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/discovery${query ? `?${query}` : ''}`);
  },
  getCategories: () => request('/categories'),
  getRestaurants: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/restaurants${query ? `?${query}` : ''}`);
  },
  getRestaurantDetails: (id) => request(`/restaurants/${id}`),
  recordRestaurantView: (id) => request(`/restaurants/${id}/view`, { method: 'POST' }),
  getRecentlyViewedRestaurants: () => request('/restaurants/recently-viewed'),
  getFoodItems: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/food${query ? `?${query}` : ''}`);
  },
  getRecommendedDishes: () => request('/food/recommended'),
  toggleFavorite: (restaurantId) => request('/favorites/toggle', { method: 'POST', body: JSON.stringify({ restaurantId }) }),
  getFavorites: () => request('/favorites'),
  toggleFavoriteFood: (foodItemId) => request('/favorites/foods/toggle', { method: 'POST', body: JSON.stringify({ foodItemId }) }),
  getFavoriteFoods: () => request('/favorites/foods'),

  // Snakky Gold Membership
  getMembershipPlans: () => request('/membership/plans'),
  getMyMembership: () => request('/membership/my'),
  createMembershipOrder: (planId) => request('/membership/create-order', { method: 'POST', body: JSON.stringify({ planId }) }),
  verifyMembershipPayment: (payload) => request('/membership/verify', { method: 'POST', body: JSON.stringify(payload) }),
  cancelMembership: () => request('/membership/cancel', { method: 'POST' }),

  // Cart & Coupons
  getCart: () => request('/cart'),
  addToCart: (payload) => request('/cart/add', { method: 'POST', body: JSON.stringify(payload) }),
  updateCartItem: (payload) => request('/cart/update-item', { method: 'POST', body: JSON.stringify(payload) }),
  clearCart: () => request('/cart/clear', { method: 'POST' }),
  applyCoupon: (code) => request('/cart/apply-coupon', { method: 'POST', body: JSON.stringify({ code }) }),
  removeCoupon: () => request('/cart/remove-coupon', { method: 'POST' }),
  getAvailableCoupons: () => request('/cart/coupons/list'),

  // Orders & Payments
  createOrder: (payload) => request('/orders/create', { method: 'POST', body: JSON.stringify(payload) }),
  verifyPayment: (payload) => request('/payments/verify', { method: 'POST', body: JSON.stringify(payload) }),
  createPaymentOrder: (payload) => request('/payments/create-order', { method: 'POST', body: JSON.stringify(payload) }),
  markPaymentFailed: (payload) => request('/payments/mark-failed', { method: 'POST', body: JSON.stringify(payload) }),
  getPaymentStatus: (orderId) => request(`/payments/status/${orderId}`),
  submitManualPayment: (formData) => request('/payments/manual-submit', { method: 'POST', body: formData }),
  getPublicPaymentSettings: () => request('/payments/public-settings'),
  getOrderHistory: () => request('/orders'),
  getOrderDetails: (id) => request(`/orders/${id}`),
  reorderOrder: (id) => request(`/orders/${id}/reorder`, { method: 'POST' }),
  cancelOrder: (id, reason) => request(`/orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  submitReview: (id, payload) => request(`/orders/${id}/review`, {
    method: 'POST',
    body: payload instanceof FormData ? payload : JSON.stringify(payload)
  }),
  getOrderInvoice: (id) => request(`/orders/${id}/invoice`),

  // Restaurant Portal
  getMyRestaurant: () => request('/restaurant-portal/my-restaurant'),
  updateRestaurantStatus: (is_active) => request('/restaurant-portal/status', { method: 'PUT', body: JSON.stringify({ is_active }) }),
  getRestaurantOrders: (status) => request(`/restaurant-portal/orders${status ? `?status=${status}` : ''}`),
  updateRestaurantOrderStatus: (id, payload) => request(`/restaurant-portal/orders/${id}/status`, { method: 'PUT', body: JSON.stringify(payload) }),
  getRestaurantMenu: () => request('/restaurant-portal/menu'),
  addRestaurantMenuItem: (payload) => request('/restaurant-portal/menu/item', {
    method: 'POST',
    body: payload instanceof FormData ? payload : JSON.stringify(payload)
  }),
  updateRestaurantMenuItem: (id, payload) => request(`/restaurant-portal/menu/item/${id}`, {
    method: 'PUT',
    body: payload instanceof FormData ? payload : JSON.stringify(payload)
  }),
  deleteRestaurantMenuItem: (id) => request(`/restaurant-portal/menu/item/${id}`, { method: 'DELETE' }),
  getRestaurantAnalytics: () => request('/restaurant-portal/analytics'),
  getRestaurantReviews: () => request('/restaurant-portal/reviews'),
  replyToRestaurantReview: (id, reply) => request(`/restaurant-portal/reviews/${id}/reply`, { method: 'PUT', body: JSON.stringify({ reply }) }),

  // Delivery Portal
  getDeliveryProfile: () => request('/delivery-portal/profile'),
  updateDeliveryStatus: (is_online) => request('/delivery-portal/status', { method: 'PUT', body: JSON.stringify({ is_online }) }),
  getAvailableJobs: () => request('/delivery-portal/available-jobs'),
  acceptDeliveryJob: (orderId) => request(`/delivery-portal/accept-job/${orderId}`, { method: 'POST' }),
  updateDeliveryOrderStatus: (id, status) => request(`/delivery-portal/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
  updateDeliveryLocation: (payload) => request('/delivery-portal/location', { method: 'PUT', body: JSON.stringify(payload) }),
  getDeliveryHistory: () => request('/delivery-portal/history'),

  // Super Admin Master Suite
  adminLogin: (payload) => request('/admin/login', { method: 'POST', body: JSON.stringify(payload) }),
  adminChangePassword: (payload) => request('/admin/change-password', { method: 'PUT', body: JSON.stringify(payload) }),
  adminCreateSubAdmin: (payload) => request('/admin/create-admin', { method: 'POST', body: JSON.stringify(payload) }),
  getAdminMetrics: () => request('/admin/metrics'),
  getAdminAnalytics: () => request('/admin/analytics'),

  // Customers
  getAdminCustomers: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/customers${q ? `?${q}` : ''}`);
  },
  getAdminCustomerDetails: (id) => request(`/admin/customers/${id}`),
  updateCustomerStatus: (id, status) => request(`/admin/customers/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
  getAdminUsers: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/customers${q ? `?${q}` : ''}`);
  },

  // Restaurants
  getAdminRestaurants: () => request('/admin/restaurants'),
  createAdminRestaurant: (payload) => request('/admin/restaurants', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminRestaurant: (id, payload) => request(`/admin/restaurants/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  approveRestaurant: (id, is_approved) => request(`/admin/restaurants/${id}/approve`, { method: 'PUT', body: JSON.stringify({ is_approved }) }),
  deleteAdminRestaurant: (id) => request(`/admin/restaurants/${id}`, { method: 'DELETE' }),

  // Food Items
  getAdminFoodItems: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/food-items${q ? `?${q}` : ''}`);
  },
  createAdminFoodItem: (payload) => request('/admin/food-items', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminFoodItem: (id, payload) => request(`/admin/food-items/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAdminFoodItem: (id) => request(`/admin/food-items/${id}`, { method: 'DELETE' }),
  toggleFoodAvailability: (id, is_available) => request(`/admin/food-items/${id}/availability`, { method: 'PUT', body: JSON.stringify({ is_available }) }),

  // Categories
  getAdminCategories: () => request('/admin/categories'),
  createAdminCategory: (payload) => request('/admin/categories', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminCategory: (id, payload) => request(`/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAdminCategory: (id) => request(`/admin/categories/${id}`, { method: 'DELETE' }),

  // Orders
  getAdminOrders: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/orders${q ? `?${q}` : ''}`);
  },
  updateAdminOrderStatus: (id, status) => request(`/admin/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
  assignDeliveryPartner: (id, delivery_partner_id) => request(`/admin/orders/${id}/assign-delivery`, { method: 'PUT', body: JSON.stringify({ delivery_partner_id }) }),
  cancelAdminOrder: (id, reason) => request(`/admin/orders/${id}/cancel`, { method: 'PUT', body: JSON.stringify({ reason }) }),
  refundAdminOrder: (id) => request(`/admin/orders/${id}/refund`, { method: 'POST' }),

  // Delivery Fleet
  getAdminDeliveryPartners: () => request('/admin/delivery-partners'),
  updateDeliveryPartnerStatus: (id, payload) => request(`/admin/delivery-partners/${id}/status`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Payments & Revenue
  getAdminPayments: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/payments${q ? `?${q}` : ''}`);
  },
  getAdminRevenueReport: () => request('/admin/revenue-breakdown'),
  approveManualPayment: (id, payload) => request(`/admin/payments/manual/${id}/approve`, { method: 'POST', body: JSON.stringify(payload || {}) }),
  rejectManualPayment: (id, payload) => request(`/admin/payments/manual/${id}/reject`, { method: 'POST', body: JSON.stringify(payload) }),
  getAdminPaymentSettings: () => request('/admin/payments/settings'),
  updateAdminPaymentSettings: (payload) => request('/admin/payments/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  uploadQrCode: (formData) => request('/admin/payments/upload-qr', { method: 'POST', body: formData }),

  // Coupons
  getAdminCoupons: () => request('/admin/coupons'),
  createAdminCoupon: (payload) => request('/admin/coupons', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminCoupon: (id, payload) => request(`/admin/coupons/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAdminCoupon: (id) => request(`/admin/coupons/${id}`, { method: 'DELETE' }),

  // Website & Banners
  getAdminBanners: () => request('/admin/banners'),
  createAdminBanner: (payload) => request('/admin/banners', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminBanner: (id, payload) => request(`/admin/banners/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAdminBanner: (id) => request(`/admin/banners/${id}`, { method: 'DELETE' }),

  // Reviews & Complaints
  getAdminReviews: () => request('/admin/reviews'),
  moderateAdminReview: (id, payload) => request(`/admin/reviews/${id}/moderate`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAdminReview: (id) => request(`/admin/reviews/${id}`, { method: 'DELETE' }),
  getAdminComplaints: () => request('/admin/complaints'),
  updateAdminComplaint: (id, payload) => request(`/admin/complaints/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Memberships
  getAdminMemberships: () => request('/admin/memberships'),
  createAdminMembershipPlan: (payload) => request('/admin/memberships/plans', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminMembershipPlan: (id, payload) => request(`/admin/memberships/plans/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateAdminUserMembership: (id, payload) => request(`/admin/memberships/users/${id}/status`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Notifications
  getAdminNotifications: () => request('/admin/notifications'),
  broadcastNotification: (payload) => request('/admin/notifications/broadcast', { method: 'POST', body: JSON.stringify(payload) }),

  // Activity Audit Logs
  getAdminActivityLogs: () => request('/admin/activity-logs'),

  // Reports
  getAdminReportData: (type) => request(`/admin/reports/${type}`),

  // Platform Settings
  getAdminSettings: () => request('/admin/settings'),
  updateAdminSettings: (payload) => request('/admin/settings', { method: 'PUT', body: JSON.stringify(payload) })
};
