import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { resolveAssetUrl } from '../services/config';
import { useAuth } from '../context/AuthContext';
import FoodCard from '../components/FoodCard';
import {
  Star, Clock, MapPin, ChevronLeft, Heart,
  Search, ShieldCheck, ShoppingBag, Flame, MessageSquare
} from 'lucide-react';
import { useCart } from '../context/CartContext';

export default function RestaurantDetailsPage({ restaurantId, onBack, onOpenCustomizer, onGoToCart, onOpenAuth }) {
  const { cart, totalItemCount } = useCart();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchItem, setSearchItem] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [favFoodIds, setFavFoodIds] = useState(new Set());

  useEffect(() => {
    async function loadRestaurant() {
      setLoading(true);
      setError('');
      try {
        const res = await api.getRestaurantDetails(restaurantId);
        setData(res);
        setIsFavorite(Boolean(res.isFavorite));
        if (user) {
          api.recordRestaurantView(restaurantId).catch(() => {});
          api.getFavoriteFoods().then((foods) => {
            if (Array.isArray(foods)) setFavFoodIds(new Set(foods.map(f => f.id)));
          }).catch(() => {});
        }
      } catch (err) {
        console.error(err);
        setError(err.message || 'Failed to load restaurant menu.');
      } finally {
        setLoading(false);
      }
    }
    loadRestaurant();
  }, [restaurantId, user]);

  const handleToggleFavoriteRestaurant = async () => {
    if (!user) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    try {
      const res = await api.toggleFavorite(data.restaurant.id);
      setIsFavorite(Boolean(res.isFavorite));
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleFavoriteFood = async (foodId) => {
    if (!user) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    try {
      const res = await api.toggleFavoriteFood(foodId);
      setFavFoodIds((prev) => {
        const next = new Set(prev);
        if (res.isFavorite) next.add(foodId);
        else next.delete(foodId);
        return next;
      });
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-12 space-y-6 animate-pulse">
        <div className="h-56 bg-gray-200 rounded-3xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-36 bg-gray-100 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data || !data.restaurant) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <p className="text-gray-500 font-bold">{error || 'Restaurant not found.'}</p>
        <button onClick={onBack} className="mt-4 px-5 py-2.5 bg-snakky-500 text-white rounded-xl text-xs font-bold">
          Go Back
        </button>
      </div>
    );
  }

  const { restaurant, recommendedItems = [], menuByCategory = {}, reviews = [] } = data;

  return (
    <div className="min-h-screen bg-gray-50/40 pb-28">
      {/* Top back bar */}
      <div className="bg-white border-b border-gray-100 py-3 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-snakky-600 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back to Restaurants</span>
          </button>
          <span className="text-xs text-gray-400 font-medium truncate max-w-[240px]">
            Home / {restaurant.city || 'Bangalore'} / <strong className="text-gray-700">{restaurant.name}</strong>
          </span>
        </div>
      </div>

      {/* Cover Banner + Restaurant Hero */}
      <div className="bg-white border-b border-gray-100 shadow-sm">
        {restaurant.banner_url && (
          <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6">
            <div className="relative h-48 sm:h-64 rounded-3xl overflow-hidden shadow-md">
              <img
                src={resolveAssetUrl(restaurant.banner_url)}
                alt={restaurant.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="absolute top-4 right-4 flex items-center gap-2">
                <button
                  onClick={handleToggleFavoriteRestaurant}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold shadow-lg backdrop-blur-md transition-all ${
                    isFavorite
                      ? 'bg-snakky-500 text-white'
                      : 'bg-white/90 text-gray-800 hover:bg-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-white' : ''}`} />
                  <span>{isFavorite ? 'Saved' : 'Save Kitchen'}</span>
                </button>
              </div>
              {restaurant.offer_text && (
                <div className="absolute bottom-4 left-4 bg-snakky-600/95 text-white text-xs font-black px-3.5 py-1.5 rounded-xl shadow">
                  🏷️ {restaurant.offer_text}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-7">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden shadow-md border border-gray-100 flex-shrink-0 bg-gray-50">
                <img
                  src={resolveAssetUrl(restaurant.logo_url || restaurant.banner_url)}
                  alt={restaurant.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div>
                <div className="flex items-center flex-wrap gap-2">
                  <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                    {restaurant.name}
                  </h1>
                  {Boolean(restaurant.is_pure_veg) && (
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase">
                      Pure Veg
                    </span>
                  )}
                </div>

                <p className="text-xs text-gray-500 mt-1 max-w-xl font-medium">
                  {restaurant.description}
                </p>

                <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-gray-600 font-semibold">
                  <span className="text-snakky-600">
                    {Array.isArray(restaurant.cuisines) ? restaurant.cuisines.join(' • ') : restaurant.cuisines}
                  </span>
                  <span>•</span>
                  <div className="flex items-center gap-1 text-gray-500">
                    <MapPin className="w-3.5 h-3.5 text-gray-400" />
                    <span>{restaurant.address}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Meta Cards */}
            <div className="flex items-center gap-3 w-full md:w-auto border-t md:border-t-0 pt-4 md:pt-0">
              <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100 text-center flex-1 md:flex-initial min-w-[90px]">
                <div className="flex items-center justify-center gap-1 text-emerald-700 font-black text-lg">
                  <Star className="w-4 h-4 fill-emerald-600 text-emerald-600" />
                  <span>{Number(restaurant.rating || 4.5).toFixed(1)}</span>
                </div>
                <div className="text-[10px] text-emerald-800 font-bold uppercase tracking-wider mt-0.5">
                  {restaurant.total_ratings}+ Ratings
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-2xl border border-amber-100 text-center flex-1 md:flex-initial min-w-[90px]">
                <div className="flex items-center justify-center gap-1 text-amber-700 font-black text-lg">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>{restaurant.delivery_time_min}-{restaurant.delivery_time_max}</span>
                </div>
                <div className="text-[10px] text-amber-800 font-bold uppercase tracking-wider mt-0.5">
                  Delivery Mins
                </div>
              </div>

              <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200 text-center flex-1 md:flex-initial min-w-[90px]">
                <div className="font-black text-gray-800 text-lg">
                  ₹{restaurant.cost_for_two}
                </div>
                <div className="text-[10px] text-gray-500 font-bold uppercase tracking-wider mt-0.5">
                  Cost for Two
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-gray-100 flex items-center gap-6 overflow-x-auto text-xs text-gray-600 font-bold">
            <span className="flex items-center gap-1.5 text-snakky-600 whitespace-nowrap">
              🏷️ 50% OFF up to ₹100 | Code: SNAKKY50
            </span>
            <span className="text-gray-300">•</span>
            <span className="flex items-center gap-1.5 text-gray-700 whitespace-nowrap">
              👑 Gold Members get Free Delivery & Extra Savings
            </span>
            <span className="text-gray-300">•</span>
            <span className="flex items-center gap-1.5 text-gray-700 whitespace-nowrap">
              ⏰ Open {restaurant.opening_time} - {restaurant.closing_time}
            </span>
          </div>
        </div>
      </div>

      {/* Menu Filter bar */}
      <div className="sticky top-20 z-30 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm py-3 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setVegOnly(!vegOnly)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-all flex-shrink-0 ${
                vegOnly
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${vegOnly ? 'bg-white' : 'bg-emerald-600'}`} />
              <span>Veg Only</span>
            </button>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {Object.keys(menuByCategory).map((catName) => (
                <button
                  key={catName}
                  onClick={() => {
                    const el = document.getElementById(`cat-${catName}`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="px-3 py-1 rounded-full text-xs font-bold text-gray-600 hover:text-snakky-600 hover:bg-snakky-50 transition-colors whitespace-nowrap"
                >
                  {catName} ({menuByCategory[catName].length})
                </button>
              ))}
            </div>
          </div>

          <div className="relative max-w-xs w-full">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search in menu..."
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-full focus:outline-none focus:ring-1 focus:ring-snakky-500"
            />
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 mt-8 space-y-12">
        {/* Recommended Dishes */}
        {recommendedItems.length > 0 && !searchItem && (
          <section>
            <div className="flex items-center gap-2 mb-5">
              <Flame className="w-5 h-5 text-snakky-500 fill-snakky-500" />
              <h2 className="text-xl font-black text-gray-900 tracking-tight">Chef's Recommended Dishes</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {recommendedItems
                .filter(it => (!vegOnly || it.is_veg))
                .map(item => (
                  <FoodCard
                    key={`rec-${item.id}`}
                    item={item}
                    onOpenCustomizer={onOpenCustomizer}
                    isFavorite={favFoodIds.has(item.id)}
                    onToggleFavorite={handleToggleFavoriteFood}
                    onOpenAuth={onOpenAuth}
                  />
                ))}
            </div>
          </section>
        )}

        {/* Food items grouped by category */}
        {Object.entries(menuByCategory).map(([catName, items]) => {
          const filteredItems = items.filter((it) => {
            if (vegOnly && !it.is_veg) return false;
            if (
              searchItem &&
              !it.name.toLowerCase().includes(searchItem.toLowerCase()) &&
              !(it.description || '').toLowerCase().includes(searchItem.toLowerCase())
            ) {
              return false;
            }
            return true;
          });

          if (filteredItems.length === 0) return null;

          return (
            <section key={catName} id={`cat-${catName}`}>
              <div className="flex items-center gap-3 mb-6">
                <h2 className="text-xl font-black text-gray-900 tracking-tight">{catName}</h2>
                <span className="text-xs text-gray-400 font-bold">({filteredItems.length} items)</span>
                <div className="flex-1 h-px bg-gray-200" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredItems.map((item) => (
                  <FoodCard
                    key={item.id}
                    item={item}
                    onOpenCustomizer={onOpenCustomizer}
                    isFavorite={favFoodIds.has(item.id)}
                    onToggleFavorite={handleToggleFavoriteFood}
                    onOpenAuth={onOpenAuth}
                  />
                ))}
              </div>
            </section>
          );
        })}

        {/* Verified Customer Reviews Section */}
        <section className="pt-8 border-t border-gray-200">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl font-black text-gray-900 tracking-tight">
                Verified Customer Reviews ({reviews.length})
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">Only customers with delivered orders can leave verified reviews</p>
            </div>
          </div>

          {reviews.length === 0 ? (
            <div className="p-8 bg-white rounded-2xl border border-gray-100 text-center text-xs text-gray-400">
              No verified reviews yet. Be the first to rate this kitchen after your delivery!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={rev.user_avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=100&q=80'}
                        alt={rev.user_name}
                        className="w-9 h-9 rounded-full object-cover"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-gray-900">{rev.user_name}</span>
                          {Boolean(rev.is_verified_purchase) && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                              <ShieldCheck className="w-3 h-3" /> Verified
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400">{new Date(rev.created_at).toLocaleDateString()}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 bg-emerald-600 text-white font-extrabold text-[11px] px-2 py-0.5 rounded-md">
                      <span>{rev.rating}</span>
                      <Star className="w-3 h-3 fill-white" />
                    </div>
                  </div>

                  {rev.review_text && (
                    <p className="text-xs text-gray-600 leading-relaxed">"{rev.review_text}"</p>
                  )}

                  {Array.isArray(rev.photos) && rev.photos.length > 0 && (
                    <div className="flex gap-2 flex-wrap">
                      {rev.photos.map((photo, idx) => (
                        <img
                          key={idx}
                          src={resolveAssetUrl(photo)}
                          alt="Customer review dish"
                          className="w-16 h-16 rounded-xl object-cover border border-gray-200"
                        />
                      ))}
                    </div>
                  )}

                  {rev.restaurant_reply && (
                    <div className="p-3 bg-snakky-50/70 rounded-xl border border-snakky-100 text-xs">
                      <div className="font-extrabold text-snakky-700 flex items-center gap-1 text-[11px]">
                        <MessageSquare className="w-3 h-3" /> Response from {restaurant.name}
                      </div>
                      <p className="text-gray-700 mt-1">{rev.restaurant_reply}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Floating Cart Bottom Bar */}
      {totalItemCount > 0 && (
        <div className="fixed bottom-16 md:bottom-4 left-4 right-4 z-40 max-w-md mx-auto">
          <div className="bg-gradient-to-r from-snakky-600 to-snakky-500 text-white rounded-2xl p-4 shadow-2xl flex items-center justify-between">
            <div>
              <span className="text-xs font-bold block">{totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} added</span>
              <span className="text-lg font-black">₹{cart.grand_total}</span>
            </div>

            <button
              onClick={onGoToCart}
              className="flex items-center gap-2 bg-white text-snakky-600 px-5 py-2.5 rounded-xl font-extrabold text-xs tracking-wider uppercase shadow-md hover:bg-gray-50 transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>View Cart</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
