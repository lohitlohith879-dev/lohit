import React from 'react';
import { useCart } from '../context/CartContext';
import { Plus, Minus, Star, Flame } from 'lucide-react';

export default function FoodCard({ item, onOpenCustomizer }) {
  const { cart, addToCart, updateQuantity } = useCart();

  // Find if this item is in the cart
  const cartItems = cart.items ? cart.items.filter(it => it.foodItemId === item.id) : [];
  const totalQty = cartItems.reduce((sum, it) => sum + it.quantity, 0);

  const hasCustomizations = item.customization_options && item.customization_options.length > 0;

  const handleAdd = () => {
    if (hasCustomizations) {
      onOpenCustomizer(item);
    } else {
      addToCart(item, 1, {});
    }
  };

  const handleIncrement = () => {
    if (hasCustomizations) {
      onOpenCustomizer(item);
    } else if (cartItems.length > 0) {
      updateQuantity(cartItems[0].cartItemId, cartItems[0].quantity + 1);
    } else {
      addToCart(item, 1, {});
    }
  };

  const handleDecrement = () => {
    if (cartItems.length > 0) {
      const first = cartItems[0];
      updateQuantity(first.cartItemId, first.quantity - 1);
    }
  };

  return (
    <div className="group bg-white rounded-2xl p-4 border border-gray-100 hover:border-snakky-200 shadow-sm hover:shadow-snakky transition-all flex flex-col justify-between">
      <div className="flex gap-4">
        {/* Left: Info */}
        <div className="flex-1">
          {/* Veg / Non-Veg badge & Bestseller */}
          <div className="flex items-center gap-2 mb-2">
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
          </div>

          <h3 className="font-bold text-gray-900 text-sm group-hover:text-snakky-600 transition-colors line-clamp-1">
            {item.name}
          </h3>

          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-extrabold text-gray-900 text-base">₹{item.price}</span>
            {item.original_price && item.original_price > item.price && (
              <span className="text-xs text-gray-400 line-through">₹{item.original_price}</span>
            )}
          </div>

          <p className="text-xs text-gray-500 mt-2 line-clamp-2 leading-relaxed">
            {item.description}
          </p>

          {item.calories && (
            <span className="inline-block mt-2 text-[10px] text-gray-400 font-medium">
              🔥 {item.calories} kcal • {item.preparation_time || 15} mins prep
            </span>
          )}
        </div>

        {/* Right: Food Image & Add Button */}
        <div className="relative flex flex-col items-center flex-shrink-0">
          <div className="w-28 h-28 rounded-2xl overflow-hidden bg-gray-100 shadow-sm">
            <img
              src={item.image_url}
              alt={item.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          </div>

          {/* Add to Cart / Quantity Stepper */}
          <div className="absolute -bottom-3 shadow-md rounded-xl bg-white border border-gray-100 overflow-hidden">
            {totalQty > 0 ? (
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
