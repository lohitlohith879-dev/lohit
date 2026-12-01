import React from 'react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { resolveAssetUrl } from '../services/config';
import { Plus, Minus, Star, Flame, Heart } from 'lucide-react';

export default function FoodCard({ item, onOpenCustomizer, isFavorite = false, onToggleFavorite, onOpenAuth }) {
  const { cart, addToCart, updateQuantity } = useCart();
  const { user } = useAuth();

  const cartItems = cart.items ? cart.items.filter(it => it.foodItemId === item.id) : [];
  const totalQty = cartItems.reduce((sum, it) => sum + it.quantity, 0);

  const isAvailable = item.is_available !== 0 && item.is_available !== false;
  const fallbackImg = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80';

  const hasCustomizations = item.customization_options && item.customization_options.length > 0;
  const discountPct = item.discount_percent > 0
    ? item.discount_percent
    : (item.original_price && item.original_price > item.price
      ? Math.round(((item.original_price - item.price) / item.original_price) * 100)
      : 0);

  const handleAdd = async () => {
    if (!user && onOpenAuth) {
      onOpenAuth();
      return;
    }
    if (hasCustomizations) {
      onOpenCustomizer(item);
    } else {
      await addToCart(item, 1, {});
    }
  };

  const handleIncrement = async () => {
    if (hasCustomizations) {
      onOpenCustomizer(item);
    } else if (cartItems.length > 0) {
      updateQuantity(cartItems[0].cartItemId, cartItems[0].quantity + 1);
    } else {
      await addToCart(item, 1, {});
    }
  };

  const handleDecrement = () => {
    if (cartItems.length > 0) {
      const first = cartItems[0];
      updateQuantity(first.cartItemId, first.quantity - 1);
    }
  };

  const handleFav = (e) => {
    e.stopPropagation();
    if (!user) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    if (onToggleFavorite) onToggleFavorite(item.id);
  };

  return (
    <div className="group bg-white rounded-2xl p-4 border border-gray-100 hover:border-snakky-200 shadow-sm hover:shadow-snakky transition-all flex flex-col justify-between">
      <div className="flex gap-4">
        {/* Left: Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center flex-wrap gap-1.5 mb-2">
            <span
              className={`w-4 h-4 border-2 rounded-sm flex items-center justify-center p-0.5 ${
                item.is_veg ? 'border-emerald-600' : 'border-red-600'
              }`}
              title={item.is_veg ? 'Pure Vegetarian' : 'Non-Vegetarian'}
            >
              <span className={`w-2 h-2 rounded-full ${item.is_veg ? 'bg-emerald-600' : 'bg-red-600'}`}></span>
            </span>

            {Boolean(item.is_bestseller) && (
              <span className="flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                <Flame className="w-3 h-3 text-amber-500 fill-amber-500" />
                Bestseller
              </span>
            )}

            {discountPct > 0 && (
              <span className="text-[10px] font-black text-snakky-600 bg-snakky-50 px-2 py-0.5 rounded-full border border-snakky-200">
                {discountPct}% OFF
              </span>
            )}

            {item.category_name && (
              <span className="text-[10px] font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full">
                {item.category_name}
              </span>
            )}

            {!isAvailable && (
              <span className="text-[10px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                Unavailable
              </span>
            )}
          </div>

          <h3 className="font-bold text-gray-900 text-sm group-hover:text-snakky-600 transition-colors line-clamp-1">
            {item.name}
          </h3>

          {item.restaurant_name && (
            <p className="text-[11px] font-semibold text-gray-400 truncate mt-0.5">
              {item.restaurant_name}
            </p>
          )}

          <div className="flex items-center gap-2 mt-1">
            <span className="font-extrabold text-gray-900 text-base">₹{item.price}</span>
            {item.original_price && item.original_price > item.price && (
              <span className="text-xs text-gray-400 line-through">₹{item.original_price}</span>
            )}
            {item.rating && (
              <span className="flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <Star className="w-2.5 h-2.5 fill-emerald-600 text-emerald-600" />
                {Number(item.rating).toFixed(1)}
              </span>
            )}
          </div>

          <p className="text-xs text-gray-500 mt-2 line-clamp-2 leading-relaxed">
            {item.description}
          </p>

          <span className="inline-block mt-2 text-[10px] text-gray-400 font-medium">
            {item.calories ? `🔥 ${item.calories} kcal • ` : ''}{item.preparation_time || 15} mins prep
          </span>
        </div>

        {/* Right: Food Image & Add Button */}
        <div className="relative flex flex-col items-center flex-shrink-0">
          <div className="w-28 h-28 rounded-2xl overflow-hidden bg-gray-100 shadow-sm relative">
            <img
              src={resolveAssetUrl(item.image_url) || fallbackImg}
              onError={(e) => {
                if (e.currentTarget.src !== fallbackImg) {
                  e.currentTarget.src = fallbackImg;
                }
              }}
              alt={item.name}
              className={`w-full h-full object-cover transition-transform duration-300 ${isAvailable ? 'group-hover:scale-105' : 'grayscale opacity-70'}`}
              loading="lazy"
            />
            {onToggleFavorite && (
              <button
                onClick={handleFav}
                title={isFavorite ? 'Remove from Saved Dishes' : 'Save Dish'}
                className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
              >
                <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-snakky-500 text-snakky-500' : 'text-gray-600'}`} />
              </button>
            )}
          </div>

          {/* Add to Cart / Quantity Stepper */}
          <div className="absolute -bottom-3 shadow-md rounded-xl bg-white border border-gray-100 overflow-hidden">
            {!isAvailable ? (
              <span className="px-4 py-1.5 bg-gray-100 text-gray-500 font-bold text-[11px] uppercase tracking-wide block cursor-not-allowed">
                Sold Out
              </span>
            ) : totalQty > 0 ? (
              <div className="flex items-center bg-white text-snakky-600 font-bold text-xs">
                <button
                  onClick={handleDecrement}
                  className="px-2.5 py-1.5 hover:bg-snakky-50 text-gray-600 hover:text-snakky-600 transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-extrabold text-snakky-600 text-xs">
                  {totalQty}
                </span>
                <button
                  onClick={handleIncrement}
                  className="px-2.5 py-1.5 hover:bg-snakky-50 text-gray-600 hover:text-snakky-600 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={handleAdd}
                className="px-6 py-1.5 bg-white hover:bg-snakky-500 text-snakky-600 hover:text-white font-extrabold text-xs tracking-wider uppercase transition-all duration-200 flex items-center gap-1"
              >
                <span>ADD</span>
                <Plus className="w-3 h-3" />
              </button>
            )}
          </div>

          {hasCustomizations && (
            <span className="text-[9px] text-gray-400 font-medium mt-4">
              Customisable
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
