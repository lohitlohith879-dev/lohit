import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { loadRazorpayScript } from '../utils/paymentHelpers';
import {
  Crown, Check, Truck, Percent, Tag, ShieldCheck, AlertCircle, Sparkles, Calendar, ArrowLeft
} from 'lucide-react';
import confetti from 'canvas-confetti';

export default function GoldMembershipPage({ onBack, onOpenAuth }) {
  const { user, activeMembership, isGoldMember, refreshMembership } = useAuth();
  const [plans, setPlans] = useState([]);
  const [history, setHistory] = useState([]);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [subscribingPlanId, setSubscribingPlanId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const loadPlans = async () => {
    try {
      setLoading(true);
      const res = await api.getMembershipPlans();
      setPlans(res.plans || []);
      setRazorpayConfigured(Boolean(res.razorpayConfigured));
      if (user) {
        const myRes = await api.getMyMembership();
        setHistory(myRes.history || []);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to load Snakky Gold plans.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, [user]);

  const handleSubscribe = async (plan) => {
    if (!user) {
      onOpenAuth();
      return;
    }

    try {
      setSubscribingPlanId(plan.id);
      setFeedback(null);

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout SDK.');
      }

      const orderRes = await api.createMembershipOrder(plan.id);
      const options = {
        key: orderRes.key_id,
        amount: orderRes.razorpayOrder?.amount || Math.round(plan.price * 100),
        currency: 'INR',
        name: 'SNAKKY Gold',
        description: `${plan.name} (${plan.duration_days} Days)`,
        order_id: orderRes.razorpayOrder?.id,
        prefill: {
          name: user.name || '',
          email: user.email || '',
          contact: user.phone || ''
        },
        theme: { color: '#d97706' },
        handler: async (response) => {
          try {
            const ver = await api.verifyMembershipPayment({
              membershipId: orderRes.membershipId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            setFeedback({ type: 'success', message: ver.message || 'Welcome to Snakky Gold!' });
            await refreshMembership();
            await loadPlans();
          } catch (verErr) {
            setFeedback({ type: 'error', message: verErr.message || 'Payment verification failed.' });
          } finally {
            setSubscribingPlanId(null);
          }
        },
        modal: {
          ondismiss: () => {
            setSubscribingPlanId(null);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err) {
      setSubscribingPlanId(null);
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleCancel = async () => {
    if (!confirm('Cancel your active Snakky Gold membership?')) return;
    try {
      await api.cancelMembership();
      await refreshMembership();
      await loadPlans();
      setFeedback({ type: 'info', message: 'Snakky Gold membership cancelled.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50/60 via-white to-gray-50 pb-24">
      {/* Premium Gold Hero */}
      <section className="bg-gradient-to-br from-gray-950 via-gray-900 to-amber-950 text-white py-14 px-4 sm:px-8">
        <div className="max-w-5xl mx-auto">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:text-white mb-6 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Restaurants</span>
            </button>
          )}

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-xs font-black uppercase tracking-wider mb-4">
                <Crown className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span>SNAKKY GOLD VIP</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                Unlimited Free Deliveries & <span className="text-amber-400">Extra VIP Savings</span>
              </h1>
              <p className="text-sm text-gray-300 mt-4 leading-relaxed">
                Unlock instant backend-verified benefits on every order: zero delivery fee above your plan threshold, automatic extra percentage off, and exclusive <code className="text-amber-300 font-bold">GOLD20</code> coupon access.
              </p>
            </div>

            {isGoldMember && activeMembership && (
              <div className="bg-gradient-to-br from-amber-500 to-yellow-600 text-gray-950 rounded-3xl p-6 shadow-2xl max-w-sm w-full border border-amber-300">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black/15 px-2.5 py-1 rounded-full">
                    Active Membership
                  </span>
                  <Crown className="w-6 h-6 fill-gray-950" />
                </div>
                <h3 className="text-xl font-black mt-3">{activeMembership.name}</h3>
                <p className="text-xs font-bold mt-1 opacity-85">
                  Free delivery above ₹{activeMembership.freeDeliveryMinOrder} • {activeMembership.extraDiscountPercent}% extra off
                </p>
                <div className="mt-4 pt-3 border-t border-black/15 flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    Valid until {new Date(activeMembership.expiresAt).toLocaleDateString()}
                  </span>
                  <button
                    onClick={handleCancel}
                    className="text-[11px] underline font-black hover:opacity-75"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-8 mt-10 space-y-10">
        {feedback && (
          <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : feedback.type === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}>
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Benefits Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-3xl p-6 border border-amber-100 shadow-sm">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
              <Truck className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-gray-900 text-base">Zero Delivery Fees</h3>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              Automatically waived on cart & checkout once your order meets your Gold minimum threshold.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-amber-100 shadow-sm">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
              <Percent className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-gray-900 text-base">Automatic Gold Discount</h3>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              Up to 15% extra savings applied directly by our server on every order across partner kitchens.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-amber-100 shadow-sm">
            <div className="w-11 h-11 rounded-2xl bg-snakky-50 text-snakky-600 flex items-center justify-center mb-4">
              <Tag className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-gray-900 text-base">Exclusive GOLD20 Coupon</h3>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              Stack extra savings with the members-only <strong className="text-snakky-600">GOLD20</strong> promo code validated at checkout.
            </p>
          </div>
        </div>

        {/* Plans */}
        <div>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-black text-gray-900">Choose Your Snakky Gold Plan</h2>
              <p className="text-xs text-gray-500 mt-1">Verified securely via Razorpay payment gateway</p>
            </div>
            {!razorpayConfigured && (
              <span className="text-[11px] font-bold bg-amber-100 text-amber-800 px-3 py-1 rounded-full">
                Requires live Razorpay keys on backend
              </span>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-72 rounded-3xl bg-white border border-gray-100 p-6 animate-pulse space-y-4">
                  <div className="h-4 bg-gray-200 rounded w-1/2" />
                  <div className="h-8 bg-gray-200 rounded w-1/3" />
                  <div className="h-20 bg-gray-100 rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((plan, idx) => {
                const isPopular = idx === 1;
                const isCurrent = activeMembership?.planId === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-3xl p-6 border flex flex-col justify-between transition-all ${
                      isPopular
                        ? 'bg-gradient-to-b from-amber-50 to-white border-amber-300 shadow-lg ring-2 ring-amber-400/30'
                        : 'bg-white border-gray-200 shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
                          {plan.duration_days} Days
                        </span>
                        {isPopular && (
                          <span className="text-[10px] font-black uppercase bg-gray-900 text-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> Most Popular
                          </span>
                        )}
                      </div>

                      <h3 className="text-xl font-black text-gray-900 mt-3">{plan.name}</h3>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-3xl font-black text-gray-900">₹{plan.price}</span>
                        <span className="text-xs text-gray-400 font-semibold">/ {plan.duration_days} days</span>
                      </div>

                      <p className="text-xs text-gray-500 mt-3 leading-relaxed">{plan.description}</p>

                      <ul className="mt-5 space-y-2 text-xs text-gray-700 font-semibold">
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span>
                            {Number(plan.free_delivery_min_order) === 0
                              ? 'Free delivery on ALL orders'
                              : `Free delivery above ₹${plan.free_delivery_min_order}`}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span>{plan.extra_discount_percent}% extra Gold member discount</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span>Access to exclusive GOLD20 coupon</span>
                        </li>
                      </ul>
                    </div>

                    <button
                      onClick={() => handleSubscribe(plan)}
                      disabled={subscribingPlanId === plan.id || isCurrent}
                      className={`mt-6 w-full py-3 rounded-2xl font-extrabold text-xs uppercase tracking-wider transition-all ${
                        isCurrent
                          ? 'bg-emerald-100 text-emerald-800 cursor-default'
                          : 'bg-gradient-to-r from-amber-500 to-snakky-500 hover:from-amber-600 hover:to-snakky-600 text-white shadow-md'
                      }`}
                    >
                      {isCurrent
                        ? 'Current Active Plan ✓'
                        : subscribingPlanId === plan.id
                        ? 'Opening Razorpay...'
                        : `Join Gold for ₹${plan.price}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Past Membership History */}
        {history.length > 0 && (
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
            <h3 className="font-extrabold text-gray-900 text-sm mb-4 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Your Membership Billing History</span>
            </h3>
            <div className="divide-y divide-gray-100 text-xs">
              {history.map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-gray-900">{h.name}</div>
                    <div className="text-[11px] text-gray-400">
                      {h.starts_at ? `From ${new Date(h.starts_at).toLocaleDateString()} to ${new Date(h.expires_at).toLocaleDateString()}` : `Created ${new Date(h.created_at).toLocaleDateString()}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-gray-900">₹{h.amount_paid}</div>
                    <span className={`text-[10px] font-bold uppercase ${
                      h.status === 'active' ? 'text-emerald-600' : 'text-gray-400'
                    }`}>
                      {h.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
