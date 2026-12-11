import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type User } from '../api/client';

type Auth = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  setupAuthority: (body: {
    name: string;
    email: string;
    password: string;
    department_title: string;
    setup_key: string;
  }) => Promise<void>;
  logout: () => void;
};

const C = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (localStorage.getItem('token')) {
      api
        .me()
        .then(setUser)
        .catch(() => {
          localStorage.removeItem('token');
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const store = async (p: Promise<{ access_token: string; user: User }>) => {
    const r = await p;
    localStorage.setItem('token', r.access_token);
    setUser(r.user);
  };

  return (
    <C.Provider
      value={{
        user,
        loading,
        login: (email, password) => store(api.login({ email, password })),
        signup: (name, email, password) => store(api.signup({ name, email, password })),
        setupAuthority: (body) => store(api.setupAuthority(body)),
        logout: () => {
          localStorage.removeItem('token');
          setUser(null);
        },
      }}
    >
      {children}
    </C.Provider>
  );
}

export function useAuth() {
  const c = useContext(C);
  if (!c) throw new Error('AuthProvider missing');
  return c;
}
