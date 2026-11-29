import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import RestaurantCard from '../components/RestaurantCard';
import FoodCard from '../components/FoodCard';
import { 
  Search, Flame, Star, Sparkles, Filter, ArrowRight, Tag, 
  Clock, ShieldCheck, Heart, ChevronRight 
} from 'lucide-react';

export default function HomePage({ onSelectRestaurant, onOpenCustomizer, onOpenAuth }) {
  const [categories, setCategories] = useState([]);
  const [restaurants, setRestaurants] = useState([]);
  const [recommendedDishes, setRecommendedDishes] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [sortBy, setSortBy] = useState('rating');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        const [cats, rests, dishes] = await Promise.all([
          api.getCategories(),
          api.getRestaurants(),
          api.getRecommendedDishes()
        ]);
        setCategories(cats);
        setRestaurants(rests);
        setRecommendedDishes(dishes);
      } catch (err) {
        console.error('Home load error:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Filter restaurants
  const filteredRestaurants = restaurants.filter(r => {
    if (pureVegOnly && !r.is_pure_veg) return false;
    return true;
  });

  const handleCategoryClick = async (catSlug) => {
    if (selectedCategory === catSlug) {
      setSelectedCategory(null);
      const res = await api.getRestaurants({ sort: sortBy });
      setRestaurants(res);
    } else {
      setSelectedCategory(catSlug);
      const res = await api.getRestaurants({ category: catSlug, sort: sortBy });
      setRestaurants(res);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50/50 pb-20">
      
      {/* Hero Section with Vibrant Branding */}
      <section className="relative bg-gradient-to-br from-snakky-600 via-snakky-500 to-amber-500 text-white overflow-hidden py-14 px-4 sm:px-6 lg:px-8">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_60%)]"></div>
        
        <div className="max-w-7xl mx-auto relative z-10 flex flex-col md:flex-row items-center justify-between gap-10">
          <div className="max-w-2xl text-center md:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-bold mb-4 shadow-sm">
              <Sparkles className="w-4 h-4 text-yellow-300" />
              <span>Flat 50% OFF on First 3 Craving Orders</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-none mb-4">
              Cravings Delivered <br className="hidden sm:inline" />
              <span className="text-yellow-300 underline decoration-white/40 decoration-wavy">To Your Doorstep.</span>
            </h1>

            <p className="text-base sm:text-lg text-white/90 max-w-xl font-medium leading-relaxed mb-8">
              Explore authentic Hyderabadi biryanis, Neapolitan pizzas, smash burgers, and sweet treats from Bangalore’s top-rated kitchens.
            </p>

            {/* Promo coupons row */}
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="text-white/80">Use Code:</span>
              <span className="bg-white text-snakky-600 px-3 py-1 rounded-full shadow-md">SNAKKY50</span>
              <span className="bg-white/20 text-white border border-white/30 px-3 py-1 rounded-full">FEAST120</span>
              <span className="bg-white/20 text-white border border-white/30 px-3 py-1 rounded-full">FREEDEL</span>
            </div>
          </div>

          {/* Hero Food Visual Collage */}
          <div className="relative w-full max-w-sm sm:max-w-md hidden md:block">
            <div className="w-80 h-80 rounded-full bg-white/10 backdrop-blur-md p-3 mx-auto shadow-2xl relative">
              <img
                src="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80"
                alt="Biryani Bowl"
                className="w-full h-full object-cover rounded-full shadow-inner ring-4 ring-white/30 animate-spin-slow"
              />
              {/* Floating Pill 1 */}
              <div className="absolute -top-4 -left-4 bg-white text-gray-900 rounded-2xl p-3 shadow-xl flex items-center gap-3 border border-gray-100">
                <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-600 font-black">
                  🛵
                </div>
                <div>
                  <div className="text-xs font-bold">25 Mins</div>
                  <div className="text-[10px] text-gray-400">Superfast Delivery</div>
                </div>
              </div>

              {/* Floating Pill 2 */}
              <div className="absolute -bottom-4 -right-4 bg-white text-gray-900 rounded-2xl p-3 shadow-xl flex items-center gap-3 border border-gray-100">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 font-black">
                  ⭐ 4.9
                </div>
                <div>
                  <div className="text-xs font-bold">Chef's Choice</div>
                  <div className="text-[10px] text-gray-400">5k+ 5-Star Reviews</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 space-y-14">
        
        {/* 1. Food Categories Carousel */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                What's on your mind?
              </h2>
              <p className="text-xs text-gray-500 mt-1">Explore by craving, cuisine or mood</p>
            </div>
          </div>

          <div className="flex items-center gap-4 overflow-x-auto pb-4 no-scrollbar">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  onClick={() => handleCategoryClick(cat.slug)}
                  className={`flex flex-col items-center flex-shrink-0 group focus:outline-none transition-all ${
                    isSelected ? 'scale-105' : 'hover:scale-105'
                  }`}
                >
                  <div className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden p-1 transition-all ${
                    isSelected 
                      ? 'ring-4 ring-snakky-500 shadow-lg shadow-snakky-500/20' 
                      : 'bg-white shadow-sm group-hover:shadow-md'
                  }`}>
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      className="w-full h-full object-cover rounded-full"
                    />
                  </div>
                  <span className={`text-xs font-bold mt-2 transition-colors ${
                    isSelected ? 'text-snakky-600' : 'text-gray-700 group-hover:text-snakky-600'
                  }`}>
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Today's Special Offers & Promos */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-3xl p-6 relative overflow-hidden shadow-sm">
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-1 rounded-full">
              Deal of the Day
            </span>
            <h3 className="text-2xl font-black mt-3 leading-tight">Royal Biryani Feast</h3>
            <p className="text-xs text-white/90 mt-1">Free double mutton seekh with family pack</p>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-xs font-black bg-white text-orange-600 px-3 py-1 rounded-xl">Code: BIRYANI50</span>
              <ArrowRight className="w-5 h-5 text-white" />
            </div>
          </div>

          <div className="bg-gradient-to-r from-red-600 to-pink-600 text-white rounded-3xl p-6 relative overflow-hidden shadow-sm">
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-1 rounded-full">
              Pizza Party
            </span>
            <h3 className="text-2xl font-black mt-3 leading-tight">Woodfired 1+1 Free</h3>
            <p className="text-xs text-white/90 mt-1">On all Toscano Neapolitan artisanal pizzas</p>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-xs font-black bg-white text-red-600 px-3 py-1 rounded-xl">Code: PIZZAPARTY</span>
              <ArrowRight className="w-5 h-5 text-white" />
            </div>
          </div>

          <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-3xl p-6 relative overflow-hidden shadow-sm">
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-black/20 px-2.5 py-1 rounded-full">
              Pure Desi Ghee
            </span>
            <h3 className="text-2xl font-black mt-3 leading-tight">South Indian Tiffins</h3>
            <p className="text-xs text-white/90 mt-1">Crispy podi dosas & steaming filter coffee</p>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-xs font-black bg-white text-emerald-700 px-3 py-1 rounded-xl">Code: DOSALOVE</span>
              <ArrowRight className="w-5 h-5 text-white" />
            </div>
          </div>
        </section>

        {/* 3. Recommended & Trending Dishes */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-snakky-500 fill-snakky-500" />
                <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                  Trending Dishes Near You
                </h2>
              </div>
              <p className="text-xs text-gray-500 mt-1">Most loved orders right now</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {recommendedDishes.slice(0, 6).map((dish) => (
              <FoodCard
                key={dish.id}
                item={dish}
                onOpenCustomizer={onOpenCustomizer}
              />
            ))}
          </div>
        </section>

        {/* 4. Popular Restaurants Near Me */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                Top Restaurants in Bangalore
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Showing {filteredRestaurants.length} premium kitchens delivering right now
              </p>
            </div>

            {/* Filter buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setPureVegOnly(!pureVegOnly)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  pureVegOnly
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                🌱 Pure Veg
              </button>

              <button
                onClick={() => setSortBy(sortBy === 'rating' ? 'default' : 'rating')}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  sortBy === 'rating'
                    ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                <Star className="w-3.5 h-3.5 fill-current" />
                <span>Ratings 4.5+</span>
              </button>

              <button
                onClick={() => setSortBy('delivery_time')}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  sortBy === 'delivery_time'
                    ? 'bg-snakky-500 text-white border-snakky-500 shadow-sm'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Fast Delivery</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredRestaurants.map((rest) => (
              <RestaurantCard
                key={rest.id}
                restaurant={rest}
                onClick={() => onSelectRestaurant(rest.id)}
                isFavorite={favorites.includes(rest.id)}
              />
            ))}
          </div>
        </section>

      </div>
    </div>
  );
}
