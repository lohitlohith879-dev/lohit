import React from 'react';
import { Star, Clock, MapPin, Heart, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { resolveAssetUrl } from '../services/config';
import { useAuth } from '../context/AuthContext';

export default function RestaurantCard({ restaurant, onClick, isFavorite, onToggleFavorite, onOpenAuth }) {
  const { user } = useAuth();

  const handleFavoriteClick = async (e) => {
    e.stopPropagation();
    if (!user) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    try {
      await api.toggleFavorite(restaurant.id);
      if (onToggleFavorite) onToggleFavorite(restaurant.id);
    } catch (err) {
      console.error(err);
    }
  };

  const offerBadge = restaurant.offer_text || (restaurant.discount_percent > 0 ? `${restaurant.discount_percent}% OFF` : '50% OFF UP TO ₹100');

  return (
    <div
      onClick={onClick}
      className="group bg-white rounded-3xl overflow-hidden border border-gray-100/80 hover:border-snakky-200/80 shadow-sm hover:shadow-snakky transition-all duration-300 cursor-pointer flex flex-col"
    >
      {/* Banner Image with Overlays */}
      <div className="relative h-48 w-full overflow-hidden bg-gray-100">
        <img
          src={resolveAssetUrl(restaurant.banner_url) || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=600&q=80'}
          alt={restaurant.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

        {/* Favorite Heart Button */}
        <button
          onClick={handleFavoriteClick}
          title={isFavorite ? 'Remove from Saved Kitchens' : 'Save Kitchen'}
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center text-gray-700 hover:text-snakky-600 transition-colors shadow-sm"
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-snakky-500 text-snakky-500' : ''}`} />
        </button>

        {/* Top Left Badges */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          {Boolean(restaurant.is_pure_veg) && (
            <span className="bg-emerald-600 text-white text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md">
              Pure Veg
            </span>
          )}
          {restaurant.collection_tag && (
            <span className="bg-black/60 backdrop-blur-md text-amber-300 text-[10px] font-extrabold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md">
              <Sparkles className="w-2.5 h-2.5" />
              {restaurant.collection_tag}
            </span>
          )}
        </div>

        {/* Bottom banner details */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-white">
          <span className="font-extrabold text-xs tracking-wide bg-snakky-600/95 backdrop-blur-md px-2.5 py-1 rounded-lg truncate">
            {offerBadge}
          </span>

          <div className="flex items-center gap-1 text-xs font-bold bg-black/65 backdrop-blur-md px-2.5 py-1 rounded-lg flex-shrink-0">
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

            <div className="flex items-center gap-1 bg-emerald-600 text-white font-extrabold text-xs px-2 py-0.5 rounded-lg shadow-sm flex-shrink-0">
              <span>{Number(restaurant.rating || 4.5).toFixed(1)}</span>
              <Star className="w-3 h-3 fill-white" />
            </div>
          </div>

          <p className="text-xs text-gray-500 mt-1 line-clamp-1 font-medium">
            {Array.isArray(restaurant.cuisines) ? restaurant.cuisines.join(', ') : restaurant.cuisines}
          </p>

          <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 mt-2">
            <div className="flex items-center gap-1 min-w-0">
              <MapPin className="w-3 h-3 text-gray-400 flex-shrink-0" />
              <span className="truncate">{restaurant.address}</span>
            </div>
            {restaurant.distance_km !== undefined && restaurant.distance_km !== null && (
              <span className="text-[10px] font-bold text-gray-500 flex-shrink-0">
                {restaurant.distance_km} km
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 font-semibold">
          <span>₹{restaurant.cost_for_two} for two</span>
          <span className="text-emerald-600 font-bold">
            {restaurant.item_count ? `${restaurant.item_count} dishes` : 'Free delivery ₹499+'}
          </span>
        </div>
      </div>
    </div>
  );
}
