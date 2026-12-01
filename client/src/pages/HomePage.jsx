import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import RestaurantCard from '../components/RestaurantCard';
import FoodCard from '../components/FoodCard';
import {
  Flame, Star, Sparkles, Tag, Clock, Heart, Crown, MapPin,
  SlidersHorizontal, X, AlertCircle, RotateCcw, Compass, UtensilsCrossed
} from 'lucide-react';

export default function HomePage({
  onSelectRestaurant,
  onOpenCustomizer,
  onOpenAuth,
  onOpenGold,
  searchQuery = '',
  onSearchChange,
  selectedLocation
}) {
  const { user, isGoldMember } = useAuth();
  const [discovery, setDiscovery] = useState({
    categories: [],
    collections: [],
    trendingRestaurants: [],
    recommendedRestaurants: [],
    bestOffers: [],
    nearbyRestaurants: [],
    popularDishes: [],
    banners: [],
    recentlyOrderedDishes: [],
    recentlyViewed: [],
    favoriteFoodIds: [],
    favoriteRestaurantIds: []
  });
  const [restaurants, setRestaurants] = useState([]);
  const [foods, setFoods] = useState([]);
  const [foodsLoading, setFoodsLoading] = useState(true);
  const [foodsError, setFoodsError] = useState('');
  const [foodSort, setFoodSort] = useState('popularity');
  const [favRestaurants, setFavRestaurants] = useState(new Set());
  const [favFoods, setFavFoods] = useState(new Set());

  // Filter & Search States (backed by real /api/restaurants queries)
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedCollection, setSelectedCollection] = useState(null);
  const [selectedCuisine, setSelectedCuisine] = useState('');
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [minRating, setMinRating] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxDeliveryTime, setMaxDeliveryTime] = useState('');
  const [hasOffersOnly, setHasOffersOnly] = useState(false);
  const [sortBy, setSortBy] = useState('popularity');

  const [loading, setLoading] = useState(true);
  const [filtering, setFiltering] = useState(false);
  const [error, setError] = useState('');

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (selectedLocation?.city) params.city = selectedLocation.city;
      if (selectedLocation?.lat) params.lat = selectedLocation.lat;
      if (selectedLocation?.lng) params.lng = selectedLocation.lng;

      const data = await api.getDiscovery(params);
      setDiscovery(data);
      setFavRestaurants(new Set(data.favoriteRestaurantIds || []));
      setFavFoods(new Set(data.favoriteFoodIds || []));
    } catch (err) {
      console.error('Home discovery load error:', err);
      setError(err.message || 'Unable to load restaurants right now.');
    } finally {
      setLoading(false);
    }
  }, [selectedLocation?.city, selectedLocation?.lat, selectedLocation?.lng]);

  useEffect(() => {
    loadDiscovery();
  }, [loadDiscovery, user?.id]);

  // Query backend whenever search or filters change
  const fetchFilteredRestaurants = useCallback(async () => {
    setFiltering(true);
    try {
      const params = { sort: sortBy };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (selectedCategory) params.category = selectedCategory;
      if (selectedCollection) params.collection = selectedCollection;
      if (selectedCuisine) params.cuisine = selectedCuisine;
      if (pureVegOnly) params.pureVeg = 'true';
      if (minRating) params.rating = minRating;
      if (maxPrice) params.maxPrice = maxPrice;
      if (maxDeliveryTime) params.maxDeliveryTime = maxDeliveryTime;
      if (hasOffersOnly) params.hasOffers = 'true';
      if (selectedLocation?.city) params.city = selectedLocation.city;
      if (selectedLocation?.lat) params.lat = selectedLocation.lat;
      if (selectedLocation?.lng) params.lng = selectedLocation.lng;

      const list = await api.getRestaurants(params);
      setRestaurants(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Filter restaurants error:', err);
    } finally {
      setFiltering(false);
    }
  }, [
    searchQuery,
    selectedCategory,
    selectedCollection,
    selectedCuisine,
    pureVegOnly,
    minRating,
    maxPrice,
    maxDeliveryTime,
    hasOffersOnly,
    sortBy,
    selectedLocation
  ]);

  const fetchFoodItems = useCallback(async () => {
    setFoodsLoading(true);
    setFoodsError('');
    try {
      const params = {
        includeUnavailable: 'true',
        sort: foodSort
      };
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (selectedCategory) params.category = selectedCategory;
      if (pureVegOnly) params.isVeg = 'true';
      if (hasOffersOnly) params.hasOffer = 'true';
      if (maxPrice) params.maxPrice = maxPrice;

      const list = await api.getFoodItems(params);
      setFoods(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Food items load error:', err);
      setFoodsError(err.message || 'Unable to load food menu right now.');
    } finally {
      setFoodsLoading(false);
    }
  }, [searchQuery, selectedCategory, pureVegOnly, hasOffersOnly, maxPrice, foodSort]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFilteredRestaurants();
      fetchFoodItems();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchFilteredRestaurants, fetchFoodItems]);

  useEffect(() => {
    const handleCatalogUpdated = () => {
      loadDiscovery();
      fetchFilteredRestaurants();
      fetchFoodItems();
    };
    socket.on('catalog:updated', handleCatalogUpdated);
    return () => {
      socket.off('catalog:updated', handleCatalogUpdated);
    };
  }, [loadDiscovery, fetchFilteredRestaurants, fetchFoodItems]);

  const handleToggleFavRestaurant = (restaurantId) => {
    setFavRestaurants((prev) => {
      const next = new Set(prev);
      if (next.has(restaurantId)) next.delete(restaurantId);
      else next.add(restaurantId);
      return next;
    });
  };

  const handleToggleFavFood = async (foodItemId) => {
    try {
      const res = await api.toggleFavoriteFood(foodItemId);
      setFavFoods((prev) => {
        const next = new Set(prev);
        if (res.isFavorite) next.add(foodItemId);
        else next.delete(foodItemId);
        return next;
      });
    } catch (err) {
      console.error(err);
    }
  };

  const resetAllFilters = () => {
    if (onSearchChange) onSearchChange('');
    setSelectedCategory(null);
    setSelectedCollection(null);
    setSelectedCuisine('');
    setPureVegOnly(false);
    setMinRating('');
    setMaxPrice('');
    setMaxDeliveryTime('');
    setHasOffersOnly(false);
    setSortBy('popularity');
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    selectedCategory ||
    selectedCollection ||
    selectedCuisine ||
    pureVegOnly ||
    minRating ||
    maxPrice ||
    maxDeliveryTime ||
    hasOffersOnly
  );

  return (
    <div className="min-h-screen bg-gray-50/50 pb-24">
      {/* Hero Section */}
      <section className="relative bg-gradient-to-br from-snakky-600 via-snakky-500 to-amber-500 text-white overflow-hidden py-12 px-4 sm:px-6 lg:px-8">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_60%)]" />

        <div className="max-w-7xl mx-auto relative z-10 flex flex-col md:flex-row items-center justify-between gap-10">
          <div className="max-w-2xl text-center md:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-bold mb-4 shadow-sm">
              <Sparkles className="w-4 h-4 text-yellow-300" />
              <span>Freshly Cooked • Delivered Hot Across Bangalore</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-none mb-4">
              Cravings Delivered <br className="hidden sm:inline" />
              <span className="text-yellow-300 underline decoration-white/40 decoration-wavy">To Your Doorstep.</span>
            </h1>

            <p className="text-base sm:text-lg text-white/90 max-w-xl font-medium leading-relaxed mb-6">
              Discover top-rated biryanis, sourdough pizzas, crispy dosas, and gourmet desserts with real-time live GPS tracking.
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 text-xs font-bold">
              <span className="bg-white text-snakky-600 px-3 py-1.5 rounded-full shadow-md">Code: SNAKKY50</span>
              <span className="bg-white/20 text-white border border-white/30 px-3 py-1.5 rounded-full">FEAST120</span>
              <button
                onClick={onOpenGold}
                className="flex items-center gap-1.5 bg-gray-950/90 hover:bg-black text-amber-300 border border-amber-400/40 px-4 py-1.5 rounded-full shadow-lg transition-all"
              >
                <Crown className="w-3.5 h-3.5 fill-amber-400" />
                <span>{isGoldMember ? 'Snakky Gold Active ✓' : 'Try Snakky Gold • Free Delivery'}</span>
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-sm sm:max-w-md hidden md:block">
            <div className="w-80 h-80 rounded-full bg-white/10 backdrop-blur-md p-3 mx-auto shadow-2xl relative">
              <img
                src="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80"
                alt="Biryani Bowl"
                className="w-full h-full object-cover rounded-full shadow-inner ring-4 ring-white/30"
              />
              <div className="absolute -top-4 -left-4 bg-white text-gray-900 rounded-2xl p-3 shadow-xl flex items-center gap-3 border border-gray-100">
                <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center font-black">🛵</div>
                <div>
                  <div className="text-xs font-bold">20-35 Mins</div>
                  <div className="text-[10px] text-gray-400">Live Rider GPS</div>
                </div>
              </div>
              <div className="absolute -bottom-4 -right-4 bg-white text-gray-900 rounded-2xl p-3 shadow-xl flex items-center gap-3 border border-gray-100">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 font-black">⭐ 4.9</div>
                <div>
                  <div className="text-xs font-bold">Verified Reviews</div>
                  <div className="text-[10px] text-gray-400">100% Real Orders</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 space-y-12">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 flex items-center justify-between gap-4 text-xs font-bold">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
            <button
              onClick={loadDiscovery}
              className="px-3 py-1.5 bg-white border border-red-200 rounded-xl hover:bg-red-100 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* 1. Food Categories Carousel */}
        <section>
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">What's on your mind?</h2>
              <p className="text-xs text-gray-500 mt-1">Tap a category to filter kitchens instantly</p>
            </div>
            {selectedCategory && (
              <button
                onClick={() => setSelectedCategory(null)}
                className="text-xs font-bold text-snakky-600 hover:underline flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Clear Category
              </button>
            )}
          </div>

          {loading ? (
            <div className="flex gap-4 overflow-x-auto pb-2">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <div key={n} className="flex flex-col items-center flex-shrink-0 animate-pulse">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gray-200" />
                  <div className="h-3 w-14 bg-gray-200 rounded mt-2" />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-4 overflow-x-auto pb-4 no-scrollbar">
              {discovery.categories.map((cat) => {
                const isSelected = selectedCategory === cat.slug;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(isSelected ? null : cat.slug)}
                    className={`flex flex-col items-center flex-shrink-0 group focus:outline-none transition-all ${
                      isSelected ? 'scale-105' : 'hover:scale-105'
                    }`}
                  >
                    <div
                      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden p-1 transition-all ${
                        isSelected
                          ? 'ring-4 ring-snakky-500 shadow-lg shadow-snakky-500/20'
                          : 'bg-white shadow-sm group-hover:shadow-md'
                      }`}
                    >
                      <img
                        src={cat.image_url}
                        alt={cat.name}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                    <span
                      className={`text-xs font-bold mt-2 transition-colors ${
                        isSelected ? 'text-snakky-600' : 'text-gray-700 group-hover:text-snakky-600'
                      }`}
                    >
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Curated Collections */}
        {!hasActiveFilters && discovery.collections.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <Compass className="w-5 h-5 text-snakky-500" />
                  <h2 className="text-2xl font-black text-gray-900 tracking-tight">Curated Collections</h2>
                </div>
                <p className="text-xs text-gray-500 mt-1">Handpicked food lists for every mood & craving</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {discovery.collections.map((col) => (
                <button
                  key={col.tag}
                  onClick={() => setSelectedCollection(col.tag)}
                  className="group relative h-36 rounded-3xl overflow-hidden text-left shadow-sm hover:shadow-snakky transition-all"
                >
                  <img
                    src={col.cover_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=500&q=80'}
                    alt={col.tag}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <div className="text-xs font-black leading-tight line-clamp-2">{col.tag}</div>
                    <div className="text-[10px] text-amber-300 font-bold mt-0.5">{col.count} Places ➔</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 3. Best Offers & Discounts */}
        {!hasActiveFilters && discovery.bestOffers.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-snakky-500" />
                <h2 className="text-xl font-black text-gray-900 tracking-tight">Best Offers & Discounts</h2>
              </div>
              <button
                onClick={() => setHasOffersOnly(true)}
                className="text-xs font-bold text-snakky-600 hover:underline"
              >
                See all offers ➔
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {discovery.bestOffers.slice(0, 3).map((rest, idx) => {
                const gradients = [
                  'from-orange-500 to-amber-500',
                  'from-red-600 to-pink-600',
                  'from-emerald-600 to-teal-600'
                ];
                return (
                  <button
                    key={rest.id}
                    onClick={() => onSelectRestaurant(rest.id)}
                    className={`bg-gradient-to-r ${gradients[idx % 3]} text-white rounded-3xl p-5 text-left shadow-sm hover:shadow-lg transition-all`}
                  >
                    <span className="text-[10px] font-extrabold uppercase tracking-wider bg-black/25 px-2.5 py-1 rounded-full">
                      {rest.discount_percent ? `${rest.discount_percent}% OFF` : 'HOT DEAL'}
                    </span>
                    <h3 className="text-lg font-black mt-3 line-clamp-1">{rest.name}</h3>
                    <p className="text-xs text-white/90 mt-1 line-clamp-1">{rest.offer_text}</p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. Recently Ordered Dishes (Authenticated) */}
        {!hasActiveFilters && user && discovery.recentlyOrderedDishes?.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-5">
              <RotateCcw className="w-5 h-5 text-snakky-500" />
              <div>
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">Order Again</h2>
                <p className="text-xs text-gray-500">Your recently ordered favorites</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {discovery.recentlyOrderedDishes.slice(0, 3).map((dish) => (
                <FoodCard
                  key={`recent-${dish.id}`}
                  item={dish}
                  onOpenCustomizer={onOpenCustomizer}
                  isFavorite={favFoods.has(dish.id)}
                  onToggleFavorite={handleToggleFavFood}
                  onOpenAuth={onOpenAuth}
                />
              ))}
            </div>
          </section>
        )}

        {/* 5. Recently Viewed Restaurants (Authenticated) */}
        {!hasActiveFilters && user && discovery.recentlyViewed?.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-5">
              <Clock className="w-5 h-5 text-amber-500" />
              <div>
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">Recently Viewed Kitchens</h2>
                <p className="text-xs text-gray-500">Pick up right where you left off</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {discovery.recentlyViewed.slice(0, 3).map((rest) => (
                <RestaurantCard
                  key={`rv-${rest.id}`}
                  restaurant={rest}
                  onClick={() => onSelectRestaurant(rest.id)}
                  isFavorite={favRestaurants.has(rest.id)}
                  onToggleFavorite={handleToggleFavRestaurant}
                  onOpenAuth={onOpenAuth}
                />
              ))}
            </div>
          </section>
        )}

        {/* 6. Popular Dishes */}
        {!hasActiveFilters && (
          <section>
            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-snakky-500 fill-snakky-500" />
                  <h2 className="text-2xl font-black text-gray-900 tracking-tight">Popular Dishes Right Now</h2>
                </div>
                <p className="text-xs text-gray-500 mt-1">Bestsellers ordered most across SNAKKY</p>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-40 rounded-2xl bg-white border border-gray-100 animate-pulse p-4" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {discovery.popularDishes.slice(0, 6).map((dish) => (
                  <FoodCard
                    key={dish.id}
                    item={dish}
                    onOpenCustomizer={onOpenCustomizer}
                    isFavorite={favFoods.has(dish.id)}
                    onToggleFavorite={handleToggleFavFood}
                    onOpenAuth={onOpenAuth}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* 6B. Complete Food Menu (Backed by GET /api/food) */}
        <section id="food-menu-section">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="w-5 h-5 text-snakky-500" />
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                  {selectedCategory ? `Food Menu • ${selectedCategory}` : 'Explore Food Menu'}
                </h2>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {foodsLoading
                  ? 'Loading fresh dishes...'
                  : `${foods.length} dish${foods.length === 1 ? '' : 'es'} available from partner kitchens`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={foodSort}
                onChange={(e) => setFoodSort(e.target.value)}
                className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:outline-none focus:border-snakky-500"
              >
                <option value="popularity">Dishes: Popular</option>
                <option value="rating">Dishes: Top Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {foodsError ? (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-6 flex items-center justify-between gap-4 text-xs font-bold">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{foodsError}</span>
              </div>
              <button
                onClick={fetchFoodItems}
                className="px-3.5 py-2 bg-white border border-red-200 rounded-xl hover:bg-red-100 transition-colors"
              >
                Retry
              </button>
            </div>
          ) : foodsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-40 rounded-2xl bg-white border border-gray-100 animate-pulse p-4" />
              ))}
            </div>
          ) : foods.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 text-center border border-gray-100 shadow-sm">
              <UtensilsCrossed className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <h3 className="text-base font-black text-gray-900">No dishes match your filters</h3>
              <p className="text-xs text-gray-500 mt-1">Try clearing your search or category filter to browse all dishes.</p>
              {hasActiveFilters && (
                <button
                  onClick={resetAllFilters}
                  className="mt-4 px-4 py-2 bg-snakky-500 hover:bg-snakky-600 text-white text-xs font-bold rounded-xl"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {foods.map((dish) => (
                <FoodCard
                  key={`menu-${dish.id}`}
                  item={dish}
                  onOpenCustomizer={onOpenCustomizer}
                  isFavorite={favFoods.has(dish.id)}
                  onToggleFavorite={handleToggleFavFood}
                  onOpenAuth={onOpenAuth}
                />
              ))}
            </div>
          )}
        </section>

        {/* 7. Advanced Search, Filters & Restaurants Directory */}
        <section>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
            <div>
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-snakky-500" />
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                  {selectedLocation?.city
                    ? `Restaurants Near ${selectedLocation.label}`
                    : 'All Top Restaurants in Bangalore'}
                </h2>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {filtering ? 'Updating results...' : `Showing ${restaurants.length} verified kitchens`}
              </p>
            </div>

            {/* Sort selector */}
            <div className="flex items-center gap-2 flex-wrap">
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 focus:outline-none focus:border-snakky-500"
              >
                <option value="popularity">Sort: Popularity</option>
                <option value="rating">Sort: Highest Rating</option>
                <option value="delivery_time">Sort: Fastest Delivery</option>
                <option value="nearby">Sort: Nearest to Me</option>
                <option value="cost_low">Sort: Cost Low to High</option>
                <option value="cost_high">Sort: Cost High to Low</option>
              </select>

              {hasActiveFilters && (
                <button
                  onClick={resetAllFilters}
                  className="px-3 py-2 bg-red-50 text-red-600 rounded-xl text-xs font-bold flex items-center gap-1 hover:bg-red-100"
                >
                  <X className="w-3.5 h-3.5" /> Reset Filters
                </button>
              )}
            </div>
          </div>

          {/* Filter Pills Row */}
          <div className="flex items-center gap-2 flex-wrap mb-6">
            <button
              onClick={() => setPureVegOnly(!pureVegOnly)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                pureVegOnly
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              🌱 Pure Veg
            </button>

            <button
              onClick={() => setMinRating(minRating === '4.5' ? '' : '4.5')}
              className={`flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                minRating === '4.5'
                  ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              <Star className="w-3.5 h-3.5 fill-current" />
              <span>Rating 4.5+</span>
            </button>

            <button
              onClick={() => setMaxDeliveryTime(maxDeliveryTime === '30' ? '' : '30')}
              className={`flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                maxDeliveryTime === '30'
                  ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Under 30 mins</span>
            </button>

            <button
              onClick={() => setMaxPrice(maxPrice === '500' ? '' : '500')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                maxPrice === '500'
                  ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              ₹500 or less (for two)
            </button>

            <button
              onClick={() => setHasOffersOnly(!hasOffersOnly)}
              className={`flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                hasOffersOnly
                  ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Great Offers</span>
            </button>

            <select
              value={selectedCuisine}
              onChange={(e) => setSelectedCuisine(e.target.value)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-gray-200 bg-white text-gray-700 focus:outline-none focus:border-snakky-500"
            >
              <option value="">All Cuisines</option>
              {['Biryani', 'Pizza', 'Burgers', 'South Indian', 'North Indian', 'Chinese', 'Desserts', 'Italian', 'Beverages'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            {selectedCollection && (
              <span className="px-3 py-1.5 rounded-xl text-xs font-black bg-amber-100 text-amber-900 flex items-center gap-1.5">
                {selectedCollection}
                <button onClick={() => setSelectedCollection(null)}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>

          {/* Restaurants Grid */}
          {loading || filtering ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="bg-white rounded-3xl overflow-hidden border border-gray-100 animate-pulse">
                  <div className="h-48 bg-gray-200" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 bg-gray-200 rounded w-2/3" />
                    <div className="h-3 bg-gray-100 rounded w-1/2" />
                    <div className="h-3 bg-gray-100 rounded w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : restaurants.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-gray-100 shadow-sm">
              <Heart className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <h3 className="text-lg font-black text-gray-900">No matching restaurants found</h3>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Try clearing some filters or searching for another dish, cuisine, or neighborhood.
              </p>
              <button
                onClick={resetAllFilters}
                className="mt-5 px-5 py-2.5 bg-snakky-500 hover:bg-snakky-600 text-white text-xs font-extrabold rounded-xl shadow"
              >
                Show All Restaurants
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {restaurants.map((rest) => (
                <RestaurantCard
                  key={rest.id}
                  restaurant={rest}
                  onClick={() => onSelectRestaurant(rest.id)}
                  isFavorite={favRestaurants.has(rest.id)}
                  onToggleFavorite={handleToggleFavRestaurant}
                  onOpenAuth={onOpenAuth}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
