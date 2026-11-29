/**
 * Shared frontend helpers for Razorpay Standard Checkout loading and payment status badges.
 */

export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function getPaymentBadgeMeta(paymentMethod, paymentStatus) {
  const method = String(paymentMethod || '').toUpperCase();
  const status = String(paymentStatus || 'pending').toLowerCase();

  if (status === 'paid') {
    return {
      label: 'PAID',
      darkClass: 'bg-emerald-950 text-emerald-400 border border-emerald-500/20',
      lightClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200'
    };
  }
  if (status === 'failed') {
    return {
      label: 'FAILED',
      darkClass: 'bg-red-950 text-red-400 border border-red-500/20',
      lightClass: 'bg-red-50 text-red-700 border border-red-200'
    };
  }
  if (status === 'refunded') {
    return {
      label: 'REFUNDED',
      darkClass: 'bg-slate-800 text-slate-300 border border-slate-600/30',
      lightClass: 'bg-gray-100 text-gray-700 border border-gray-200'
    };
  }
  if (status === 'pending_verification') {
    return {
      label: 'PENDING VERIFICATION',
      darkClass: 'bg-amber-950 text-amber-300 border border-amber-500/30',
      lightClass: 'bg-purple-50 text-purple-700 border border-purple-200'
    };
  }
  if (method === 'COD') {
    return {
      label: 'COD – PAYMENT PENDING',
      darkClass: 'bg-orange-950 text-orange-300 border border-orange-500/30',
      lightClass: 'bg-orange-50 text-orange-700 border border-orange-200'
    };
  }
  return {
    label: 'PENDING',
    darkClass: 'bg-amber-950 text-amber-300 border border-amber-500/30',
    lightClass: 'bg-amber-50 text-amber-700 border border-amber-200'
  };
}
