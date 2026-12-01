import React, { useState } from 'react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import {
  Trash2, Plus, Minus, Tag, ArrowRight, ShoppingBag,
  ChevronLeft, Sparkles, ShieldCheck, Check, Crown
} from 'lucide-react';

export default function CartPage({ onBack, onOpenCheckout, onOpenAuth, onOpenGold }) {
  const { cart, updateQuantity, clearCart, applyCoupon, removeCoupon } = useCart();
  const { user, isGoldMember } = useAuth();
  
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  const items = cart.items || [];

  const handleApplyCoupon = async (code) => {
    setCouponError('');
    setCouponSuccess('');
    try {
      const res = await applyCoupon(code || couponInput);
      setCouponSuccess(res.message);
      setCouponInput('');
    } catch (err) {
      setCouponError(err.message);
    }
  };

  const handleRemoveCoupon = async () => {
    setCouponError('');
    setCouponSuccess('');
    await removeCoupon();
  };

  if (items.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-28 h-28 rounded-full bg-snakky-50 flex items-center justify-center text-snakky-500 mb-6">
          <ShoppingBag className="w-12 h-12" />
        </div>
        <h2 className="text-2xl font-black text-gray-900 tracking-tight">Your Cart is Empty</h2>
        <p className="text-xs text-gray-500 max-w-sm mt-2 leading-relaxed">
          Looks like you haven't added anything to your cart yet. Explore our delicious menus and treat yourself today!
        </p>
        <button
          onClick={onBack}
          className="mt-6 px-6 py-3 rounded-2xl bg-snakky-500 text-white font-extrabold text-xs tracking-wider uppercase shadow-lg shadow-snakky-500/25 hover:bg-snakky-600 transition-all"
        >
          Explore Restaurants
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50/50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        
        {/* Back header */}
        <div className="flex items-center justify-between mb-8">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-snakky-600 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Continue Ordering</span>
          </button>
          
          <button
            onClick={clearCart}
            className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Cart
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left: Cart Items & Restaurant Header */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Restaurant banner */}
            {cart.restaurant && (
              <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <img
                    src={cart.restaurant.logo_url || cart.restaurant.banner_url}
                    alt={cart.restaurant.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-gray-100"
                  />
                  <div>
                    <h3 className="font-extrabold text-gray-900 text-base">{cart.restaurant.name}</h3>
                    <p className="text-xs text-gray-400">{cart.restaurant.address}</p>
                    <span className="text-[10px] text-emerald-600 font-bold">
                      ⚡ Delivering in {cart.restaurant.delivery_time_min}-{cart.restaurant.delivery_time_max} mins
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Cart Items List */}
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-5">
              <h3 className="font-extrabold text-gray-900 text-base border-b border-gray-100 pb-4">
                Order Items ({items.length})
              </h3>

              <div className="divide-y divide-gray-100">
                {items.map((item) => (
                  <div key={item.cartItemId} className="py-4 flex items-center justify-between gap-4">
                    
                    <div className="flex items-start gap-3">
                      <span 
                        className={`mt-1 w-3.5 h-3.5 border-2 rounded-sm inline-flex items-center justify-center flex-shrink-0 ${
                          item.is_veg ? 'border-emerald-600' : 'border-red-600'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${item.is_veg ? 'bg-emerald-600' : 'bg-red-600'}`}></span>
                      </span>

                      <div>
                        <h4 className="font-bold text-gray-900 text-sm">{item.name}</h4>
                        <div className="text-xs font-semibold text-gray-600 mt-0.5">₹{item.price}</div>

                        {/* Customizations tags */}
                        {item.customizations && Object.keys(item.customizations).length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {Object.entries(item.customizations).map(([k, v]) => (
                              <span key={k} className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-md font-medium">
                                {Array.isArray(v) ? v.map(o => o.label).join(', ') : (v?.label || String(v))}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Quantity Stepper & Total */}
                    <div className="flex items-center gap-4 flex-shrink-0">
                      <div className="flex items-center bg-gray-50 border border-gray-200 rounded-xl text-snakky-600 font-bold text-xs overflow-hidden">
                        <button
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          className="px-2.5 py-1.5 hover:bg-gray-200 text-gray-600 transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 text-snakky-600 font-extrabold">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          className="px-2.5 py-1.5 hover:bg-gray-200 text-gray-600 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="font-extrabold text-gray-900 text-sm min-w-[60px] text-right">
                        ₹{item.itemTotal}
                      </span>
                    </div>

                  </div>
                ))}
              </div>
            </div>

            {/* Coupons Section */}
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
              <h3 className="font-extrabold text-gray-900 text-sm flex items-center gap-2 mb-4">
                <Tag className="w-4 h-4 text-snakky-500" />
                Apply Coupon Code
              </h3>

              {couponError && (
                <div className="p-3 mb-3 bg-red-50 text-red-600 text-xs font-semibold rounded-xl border border-red-100">
                  {couponError}
                </div>
              )}
              {couponSuccess && (
                <div className="p-3 mb-3 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-xl border border-emerald-100">
                  {couponSuccess}
                </div>
              )}

              {cart.coupon_code ? (
                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <div>
                      <span className="font-black text-xs text-emerald-800">'{cart.coupon_code}' Applied</span>
                      <p className="text-[10px] text-emerald-600">Saved ₹{cart.discount} on this craving order</p>
                    </div>
                  </div>
                  <button
                    onClick={handleRemoveCoupon}
                    className="text-xs font-bold text-red-600 hover:text-red-700"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter coupon code (e.g. SNAKKY50)"
                    value={couponInput}
                    onChange={e => setCouponInput(e.target.value.toUpperCase())}
                    className="flex-1 px-4 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-snakky-500/20 focus:border-snakky-500 uppercase font-mono font-bold"
                  />
                  <button
                    onClick={() => handleApplyCoupon()}
                    className="px-5 py-2 bg-gray-900 hover:bg-black text-white text-xs font-extrabold rounded-xl transition-colors"
                  >
                    Apply
                  </button>
                </div>
              )}

              {/* Quick Coupon suggestions */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-gray-400 font-bold uppercase">Popular Offers:</span>
                {['SNAKKY50', 'FEAST120', 'WELCOME', 'FREEDEL', ...(isGoldMember ? ['GOLD20'] : [])].map(c => (
                  <button
                    key={c}
                    onClick={() => handleApplyCoupon(c)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                      c === 'GOLD20'
                        ? 'text-amber-800 bg-amber-100 hover:bg-amber-200 border-amber-300'
                        : 'text-snakky-600 bg-snakky-50 hover:bg-snakky-100 border-snakky-200'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Right: Bill Breakdown & Checkout CTA */}
          <div className="space-y-6">
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
              <h3 className="font-extrabold text-gray-900 text-base border-b border-gray-100 pb-3">
                Bill Summary
              </h3>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-gray-600">
                  <span>Item Total</span>
                  <span className="font-bold text-gray-800">₹{cart.subtotal}</span>
                </div>

                <div className="flex items-center justify-between text-gray-600">
                  <div className="flex items-center gap-1">
                    <span>Delivery Partner Fee</span>
                    {(cart.delivery_fee === 0 && cart.subtotal > 0) && (
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 rounded">
                        {cart.delivery_saved > 0 ? 'GOLD FREE' : 'FREE'}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-gray-800">
                    {cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}
                  </span>
                </div>

                <div className="flex items-center justify-between text-gray-600">
                  <span>Government Taxes (5% GST)</span>
                  <span className="font-bold text-gray-800">₹{cart.tax}</span>
                </div>

                <div className="flex items-center justify-between text-gray-600">
                  <span>Platform Fee</span>
                  <span className="font-bold text-gray-800">₹{cart.platform_fee}</span>
                </div>

                {cart.gold_discount > 0 && (
                  <div className="flex items-center justify-between text-amber-700 font-bold">
                    <span className="flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      Snakky Gold Savings
                    </span>
                    <span>-₹{cart.gold_discount}</span>
                  </div>
                )}

                {(cart.coupon_discount > 0 || (cart.discount > 0 && !cart.gold_discount)) && (
                  <div className="flex items-center justify-between text-emerald-600 font-bold">
                    <span>Coupon Discount</span>
                    <span>-₹{cart.coupon_discount || cart.discount}</span>
                  </div>
                )}

                {!isGoldMember && onOpenGold && (
                  <button
                    type="button"
                    onClick={onOpenGold}
                    className="w-full p-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl flex items-center justify-between text-left transition-colors"
                  >
                    <div className="flex items-center gap-2 text-[11px] font-bold text-amber-900">
                      <Crown className="w-4 h-4 text-amber-600 fill-amber-500 flex-shrink-0" />
                      <span>Save on delivery & unlock extra 10% off with Gold</span>
                    </div>
                    <span className="text-[10px] font-black text-amber-700 uppercase">Explore →</span>
                  </button>
                )}

                <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-base font-black text-gray-900">
                  <span>Grand Total</span>
                  <span className="text-xl text-snakky-600">₹{cart.grand_total}</span>
                </div>
              </div>

              {/* Proceed CTA */}
              {user ? (
                <button
                  onClick={onOpenCheckout}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-snakky-600 via-snakky-500 to-amber-500 hover:from-snakky-700 hover:to-snakky-600 text-white font-extrabold text-sm tracking-wider uppercase shadow-xl shadow-snakky-500/25 flex items-center justify-center gap-2 transition-all mt-4"
                >
                  <span>Proceed to Pay</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={onOpenAuth}
                  className="w-full py-4 rounded-2xl bg-gray-900 hover:bg-black text-white font-extrabold text-sm tracking-wider uppercase shadow-lg flex items-center justify-center gap-2 transition-all mt-4"
                >
                  <span>Sign In to Place Order</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <div className="p-3 bg-gray-50 rounded-2xl flex items-center gap-2 text-[11px] text-gray-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Safe and secure payments • 100% genuine restaurant kitchens.</span>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
