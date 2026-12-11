import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { setCredentialHandler, promptGoogle, disableGoogleAutoSelect } from "../lib/google";

const AuthContext = createContext(null);

const TOKEN_KEY = "tp_token";
const USER_KEY = "tp_user";
const SAVED_USERNAME_KEY = "tp_saved_username";
// Set once someone signs in with Google on this browser, so we know to
// recognise them automatically next time (and don't nag first-time visitors).
const GOOGLE_USER_KEY = "tp_google_user";

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
  });
  const [googleError, setGoogleError] = useState("");
  const nav = useNavigate();

  const login = useCallback((tokenStr, userObj, rememberUsername) => {
    setToken(tokenStr);
    setUser(userObj);
    localStorage.setItem(TOKEN_KEY, tokenStr);
    localStorage.setItem(USER_KEY, JSON.stringify(userObj));
    if (rememberUsername) {
      localStorage.setItem(SAVED_USERNAME_KEY, userObj.username);
    } else {
      localStorage.removeItem(SAVED_USERNAME_KEY);
    }
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(GOOGLE_USER_KEY);
    disableGoogleAutoSelect();
  }

  function getSavedUsername() {
    return localStorage.getItem(SAVED_USERNAME_KEY) || "";
  }

  // Exchange Google's ID token for our own session.
  useEffect(() => {
    setCredentialHandler(async (credential) => {
      setGoogleError("");
      try {
        const res = await api.post("/auth/google", { credential });
        login(res.data.access_token, { username: res.data.username, email: res.data.email }, false);
        localStorage.setItem(GOOGLE_USER_KEY, "1");
      } catch (e) {
        setGoogleError(e?.response?.data?.detail || "Google sign-in failed.");
      }
    });
    return () => setCredentialHandler(null);
  }, [login]);

  // Returning Google user whose session is gone: sign them back in automatically.
  useEffect(() => {
    if (!token && localStorage.getItem(GOOGLE_USER_KEY)) promptGoogle();
  }, [token]);

  useEffect(() => {
    function handleExpired() {
      setToken(null);
      setUser(null);
      // Google users are signed back in automatically (effect above), so stay put.
      if (!localStorage.getItem(GOOGLE_USER_KEY)) nav("/auth");
    }
    window.addEventListener("auth:expired", handleExpired);
    return () => window.removeEventListener("auth:expired", handleExpired);
  }, [nav]);

  return (
    <AuthContext.Provider value={{ token, user, login, logout, getSavedUsername, googleError, isLoggedIn: !!token }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
