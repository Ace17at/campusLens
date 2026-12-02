import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { api, getAccessToken, SERVER_ORIGIN, setAccessToken, setAuthFailureHandler } from '../lib/api';

const AuthContext = createContext(null);
let initialRefreshPromise = null;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    localStorage.removeItem('campuslens-has-session');
  }, []);

  useEffect(() => {
    setAuthFailureHandler(clearSession);
    if (!localStorage.getItem('campuslens-has-session')) {
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    (async () => {
      try {
        if (!initialRefreshPromise) {
          initialRefreshPromise = api.post('/auth/refresh').finally(() => {
            initialRefreshPromise = null;
          });
        }
        const { data } = await initialRefreshPromise;
        if (mounted) {
          setAccessToken(data.accessToken);
          setUser(data.user);
        }
      } catch {
        if (mounted) clearSession();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [clearSession]);

  useEffect(() => {
    if (!user || import.meta.env.MODE === 'test') return undefined;
    const token = getAccessToken();
    if (!token) return undefined;

    const socket = io(SERVER_ORIGIN || window.location.origin, {
      withCredentials: true,
      auth: { token },
    });

    socket.on('notification:new', ({ notification }) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      const msg =
        notification?.type === 'match_found'
          ? `New ${notification.payload?.tier || ''} match found!`
          : notification?.type === 'claim_submitted'
            ? `New claim on "${notification.payload?.itemTitle || 'your item'}"`
            : notification?.type === 'claim_reviewed'
              ? `Your claim was ${notification.payload?.status}`
              : 'New notification';
      toast.success(msg);
    });

    return () => {
      socket.disconnect();
    };
  }, [user, queryClient]);

  const login = async (credentials) => {
    const { data } = await api.post('/auth/login', credentials);
    localStorage.setItem('campuslens-has-session', '1');
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('campuslens-has-session', '1');
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    clearSession();
    queryClient.clear();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
