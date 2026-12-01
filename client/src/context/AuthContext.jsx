import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('snakky_token'));
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState('login'); // 'login', 'register', 'forgot'
  const [notifications, setNotifications] = useState([]);
  const [activeMembership, setActiveMembership] = useState(null);

  const logout = useCallback(() => {
    localStorage.removeItem('snakky_token');
    setToken(null);
    setUser(null);
    setNotifications([]);
    setActiveMembership(null);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!localStorage.getItem('snakky_token')) return;
    try {
      const list = await api.getNotifications();
      setNotifications(Array.isArray(list) ? list : []);
    } catch (_) {}
  }, []);

  const refreshMembership = useCallback(async () => {
    if (!localStorage.getItem('snakky_token')) return;
    try {
      const res = await api.getMyMembership();
      setActiveMembership(res?.activeMembership || null);
    } catch (_) {}
  }, []);

  const markNotificationRead = async (id) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    } catch (_) {}
  };

  useEffect(() => {
    async function loadUser() {
      if (token) {
        try {
          const res = await api.getMe();
          if (res?.user) {
            setUser(res.user);
            await Promise.all([refreshNotifications(), refreshMembership()]);
          }
        } catch (err) {
          console.error('Failed to restore session:', err);
          if (err?.status === 401 || err?.status === 403) {
            logout();
          }
        }
      }
      setLoading(false);
    }
    loadUser();
  }, [token, logout, refreshNotifications, refreshMembership]);

  // Real-time user notifications via Socket.IO
  useEffect(() => {
    if (!user?.id) return;
    const joinUserRoom = () => socket.emit('join:user', user.id);
    joinUserRoom();

    const handleNewNotification = (notif) => {
      if (!notif) return;
      setNotifications((prev) => [notif, ...prev].slice(0, 30));
    };

    socket.on('connect', joinUserRoom);
    socket.on('user:notification', handleNewNotification);
    return () => {
      socket.off('connect', joinUserRoom);
      socket.off('user:notification', handleNewNotification);
    };
  }, [user?.id]);

  const login = async (email, password) => {
    const res = await api.login({ email, password });
    if (!res?.token || !res?.user) {
      throw new Error('Invalid login response from server.');
    }
    localStorage.setItem('snakky_token', res.token);
    setToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
    return res;
  };

  const adminLogin = async (email, password) => {
    const res = await api.adminLogin({ email, password });
    if (!res?.token || !res?.user || res.user.role !== 'admin') {
      throw new Error('Invalid administrator authentication response.');
    }
    localStorage.setItem('snakky_token', res.token);
    setToken(res.token);
    setUser(res.user);
    return res;
  };

  const register = async (payload) => {
    const res = await api.register(payload);
    if (!res?.token || !res?.user) {
      throw new Error('Invalid registration response from server.');
    }
    localStorage.setItem('snakky_token', res.token);
    setToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
    return res;
  };

  const switchDemoRole = async (role) => {
    try {
      const res = await api.demoLogin(role);
      localStorage.setItem('snakky_token', res.token);
      setToken(res.token);
      setUser(res.user);
      return res;
    } catch (err) {
      console.error('Role switch failed:', err);
    }
  };

  const refreshUser = async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
    } catch (err) {
      console.error(err);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        adminLogin,
        register,
        logout,
        switchDemoRole,
        refreshUser,
        authModalOpen,
        setAuthModalOpen,
        authModalTab,
        setAuthModalTab,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        activeMembership,
        isGoldMember: Boolean(activeMembership),
        refreshMembership
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
