import React from 'react';
import { Heart, ShieldCheck, Truck, Headphones, Sparkles } from 'lucide-react';

export default function Footer({ onOpenAdminLogin }) {
  return (
    <footer className="bg-gray-950 text-white pt-16 pb-12 border-t border-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Features bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-12 border-b border-gray-800">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-snakky-500/10 flex items-center justify-center text-snakky-500">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-gray-100">Superfast Delivery</h4>
              <p className="text-xs text-gray-400">Average 28 mins to doorstep</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-gray-100">100% Hygienic</h4>
              <p className="text-xs text-gray-400">Verified gourmet restaurants</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-gray-100">Live GPS Tracking</h4>
              <p className="text-xs text-gray-400">Watch your rider in real time</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-purple-500/10 flex items-center justify-center text-purple-400">
              <Headphones className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-gray-100">24/7 Live Support</h4>
              <p className="text-xs text-gray-400">Instant resolution for cravings</p>
            </div>
          </div>
        </div>

        {/* Main Columns */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 py-12">
          <div className="col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-9 h-9 rounded-xl bg-snakky-500 flex items-center justify-center text-white font-black text-xl">
                S
              </div>
              <span className="text-2xl font-black tracking-tight text-white">SNAKKY</span>
            </div>
            <p className="text-xs text-gray-400 leading-relaxed max-w-sm mb-6">
              SNAKKY is India's most loved gourmet food delivery platform. Delivering sizzling hot biryanis, artisanal wood-fired pizzas, gourmet smash burgers and irresistible desserts straight to your doorstep.
            </p>
            <div className="text-xs text-gray-500">
              © 2026 SNAKKY Technologies India Pvt Ltd. All rights reserved.
            </div>
          </div>

          <div>
            <h5 className="font-bold text-xs uppercase tracking-wider text-gray-300 mb-4">Company</h5>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><a href="#" className="hover:text-snakky-400 transition-colors">About Us</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Team & Culture</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Careers</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Snakky Blog</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Bug Bounty</a></li>
            </ul>
          </div>

          <div>
            <h5 className="font-bold text-xs uppercase tracking-wider text-gray-300 mb-4">For Partners</h5>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Partner with Us</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Restaurant Dashboard</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Ride with Snakky</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Delivery Fleet</a></li>
              {onOpenAdminLogin && (
                <li>
                  <button
                    onClick={onOpenAdminLogin}
                    className="hover:text-purple-400 transition-colors text-purple-300/80 flex items-center gap-1 mt-1 font-semibold"
                  >
                    <span>Super Admin Portal →</span>
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h5 className="font-bold text-xs uppercase tracking-wider text-gray-300 mb-4">Legal & Cities</h5>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Terms of Service</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Privacy Policy</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Refund Policy</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Bangalore Delivery</a></li>
              <li><a href="#" className="hover:text-snakky-400 transition-colors">Hyderabad Delivery</a></li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-8 border-t border-gray-900 flex flex-col sm:flex-row items-center justify-between text-xs text-gray-500 gap-4">
          <p>Crafted with hunger & passion for fine food delivery.</p>
          <div className="flex items-center gap-4">
            <span>Payment Security: 256-bit SSL Protected</span>
            <span>Razorpay Verified</span>
          </div>
        </div>

      </div>
    </footer>
  );
}
