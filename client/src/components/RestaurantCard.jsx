import React from 'react';
import { Star, Clock, MapPin, Heart } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function RestaurantCard({ restaurant, onClick, isFavorite, onToggleFavorite }) {
  const { user } = useAuth();

  const handleFavoriteClick = async (e) => {
    e.stopPropagation();
    if (!user) return;
    try {
      await api.toggleFavorite(restaurant.id);
      if (onToggleFavorite) onToggleFavorite(restaurant.id);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div 
      onClick={onClick}
      className="group bg-white rounded-3xl overflow-hidden border border-gray-100/80 hover:border-snakky-200/80 shadow-sm hover:shadow-snakky transition-all duration-300 cursor-pointer flex flex-col"
    >
      {/* Banner Image with Overlays */}
      <div className="relative h-48 w-full overflow-hidden bg-gray-100">
        <img
          src={restaurant.banner_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=600&q=80'}
          alt={restaurant.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />

        {/* Gradient shadow for text readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>

        {/* Favorite Heart Button */}
        <button
          onClick={handleFavoriteClick}
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center text-gray-700 hover:text-snakky-600 transition-colors shadow-sm"
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-snakky-500 text-snakky-500' : ''}`} />
        </button>

        {/* Pure Veg Badge */}
        {Boolean(restaurant.is_pure_veg) && (
          <span className="absolute top-3 left-3 bg-emerald-600 text-white text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md">
            Pure Veg
          </span>
        )}

        {/* Bottom banner details: Offer tag or Delivery time */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
          <span className="font-extrabold text-sm tracking-wide bg-snakky-600/90 backdrop-blur-md px-2.5 py-1 rounded-lg">
            50% OFF UP TO ₹100
          </span>

          <div className="flex items-center gap-1 text-xs font-bold bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>{restaurant.delivery_time_min}-{restaurant.delivery_time_max} mins</span>
          </div>
        </div>
      </div>

      {/* Content Details */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-extrabold text-gray-900 text-base group-hover:text-snakky-600 transition-colors line-clamp-1">
              {restaurant.name}
            </h3>

            {/* Rating pill */}
            <div className="flex items-center gap-1 bg-emerald-600 text-white font-extrabold text-xs px-2 py-0.5 rounded-lg shadow-sm flex-shrink-0">
              <span>{restaurant.rating.toFixed(1)}</span>
              <Star className="w-3 h-3 fill-white" />
            </div>
          </div>

          {/* Cuisines */}
          <p className="text-xs text-gray-500 mt-1 line-clamp-1 font-medium">
            {Array.isArray(restaurant.cuisines) ? restaurant.cuisines.join(', ') : restaurant.cuisines}
          </p>

          {/* Address / Location */}
          <div className="flex items-center gap-1 text-[11px] text-gray-400 mt-2">
            <MapPin className="w-3 h-3 text-gray-400 flex-shrink-0" />
            <span className="truncate">{restaurant.address}</span>
          </div>
        </div>

        {/* Bottom meta: Cost for two & Min order */}
        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 font-semibold">
          <span>₹{restaurant.cost_for_two} for two</span>
          <span className="text-emerald-600 font-bold">Free delivery above ₹499</span>
        </div>
      </div>
    </div>
  );
}
