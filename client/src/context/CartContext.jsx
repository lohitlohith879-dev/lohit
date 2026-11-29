import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [cart, setCart] = useState({
    items: [],
    restaurant: null,
    subtotal: 0,
    delivery_fee: 0,
    tax: 0,
    platform_fee: 5,
    discount: 0,
    coupon_code: null,
    grand_total: 0
  });
  const [loading, setLoading] = useState(false);
  const [customizerItem, setCustomizerItem] = useState(null);

  // Fetch cart whenever user logs in or mounts
  const fetchCart = async () => {
    if (!user) {
      setCart({
        items: [],
        restaurant: null,
        subtotal: 0,
        delivery_fee: 0,
        tax: 0,
        platform_fee: 5,
        discount: 0,
        coupon_code: null,
        grand_total: 0
      });
      return;
    }
    try {
      setLoading(true);
      const data = await api.getCart();
      setCart(data);
    } catch (err) {
      console.error('Fetch cart error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCart();
  }, [user]);

  const addToCart = async (foodItem, quantity = 1, customizations = {}) => {
    if (!user) {
      return { requiresAuth: true };
    }
    try {
      const data = await api.addToCart({
        foodItemId: foodItem.id,
        quantity,
        customizations
      });
      setCart(data);
      return { success: true };
    } catch (err) {
      console.error('Add to cart failed:', err);
      throw err;
    }
  };

  const updateQuantity = async (cartItemId, quantity) => {
    try {
      const data = await api.updateCartItem({ cartItemId, quantity });
      setCart(data);
    } catch (err) {
      console.error('Update item failed:', err);
    }
  };

  const clearCart = async () => {
    try {
      await api.clearCart();
      fetchCart();
    } catch (err) {
      console.error('Clear cart failed:', err);
    }
  };

  const applyCoupon = async (code) => {
    try {
      const res = await api.applyCoupon(code);
      await fetchCart();
      return res;
    } catch (err) {
      throw err;
    }
  };

  const removeCoupon = async () => {
    try {
      const res = await api.removeCoupon();
      await fetchCart();
      return res;
    } catch (err) {
      throw err;
    }
  };

  const totalItemCount = cart.items ? cart.items.reduce((sum, it) => sum + it.quantity, 0) : 0;

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        totalItemCount,
        addToCart,
        updateQuantity,
        clearCart,
        applyCoupon,
        removeCoupon,
        fetchCart,
        customizerItem,
        setCustomizerItem
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
