import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  login as loginRequest,
  signup as signupRequest,
  getProfile,
  refreshSession,
  logout as logoutRequest,
  updateProfile as updateProfileRequest,
  changePassword as changePasswordRequest,
  deleteAccount as deleteAccountRequest,
} from "../services/authApi";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const clearSession = () => { setAccessToken(null); setUser(null); };
    window.addEventListener("briefready:session-expired", clearSession);
    let active = true;
    refreshSession()
      .then((data) => {
        if (active) {
          setAccessToken(data.access_token);
          setUser(data.user);
        }
      })
      .catch(() => {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.removeEventListener("briefready:session-expired", clearSession); };
  }, []);

  const login = useCallback(async (email, password, rememberMe = false) => {
    setLoading(true);

    try {
      const data = await loginRequest(email, password, rememberMe);

      setAccessToken(data.access_token);
      setUser(data.user);

      return data.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback(async (payload) => {
    setLoading(true);

    try {
      return await signupRequest(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try { await logoutRequest(); } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) return null;

    const profile = await getProfile();
    setUser(profile);

    return profile;
  }, [accessToken]);

  const updateProfile = useCallback(async (payload) => {
    const profile = await updateProfileRequest(payload);
    setUser(profile);
    return profile;
  }, []);

  const changePassword = useCallback((payload) => changePasswordRequest(payload), []);

  const deleteAccount = useCallback(async (password) => {
    await deleteAccountRequest(password);
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      loading,
      isAuthenticated: Boolean(accessToken && user),
      login,
      signup,
      logout,
      refreshProfile,
      updateProfile,
      changePassword,
      deleteAccount,
    }),
    [
      user,
      accessToken,
      loading,
      login,
      signup,
      logout,
      refreshProfile,
      updateProfile,
      changePassword,
      deleteAccount,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
