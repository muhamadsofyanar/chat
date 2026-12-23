// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { clearInboxSession } from './inboxRecovery';
import axios from 'axios';
import { inboxDebugLog, isInboxDebugActive } from './inboxDebug';
import { inboxLoginDestination } from '../components/inbox/inboxLink';

const debugRequestStartedAt = new WeakMap<object, number>();

function shouldDebugInboxRequest(url?: string) {
  return Boolean(url && /\/(contacts|conversation|typing|send(?:-media)?|history-sync)/.test(url));
}

const api = axios.create({
  baseURL: '/api',
  timeout: 25_000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (isInboxDebugActive() && shouldDebugInboxRequest(config.url)) {
    debugRequestStartedAt.set(config, window.performance.now());
    inboxDebugLog('http.request.start', {
      method: (config.method || 'get').toUpperCase(),
      url: config.url,
    });
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    const requestStartedAt = debugRequestStartedAt.get(res.config);
    if (requestStartedAt !== undefined && shouldDebugInboxRequest(res.config.url)) {
      inboxDebugLog('http.request.success', {
        method: (res.config.method || 'get').toUpperCase(),
        url: res.config.url,
        status: res.status,
        duration_ms: Math.round(window.performance.now() - requestStartedAt),
      });
    }
    return res;
  },
  (err) => {
    const requestUrl = err.config?.url || '';
    const requestStartedAt = err.config ? debugRequestStartedAt.get(err.config) : undefined;
    if (requestStartedAt !== undefined && shouldDebugInboxRequest(requestUrl)) {
      inboxDebugLog('http.request.error', {
        method: (err.config?.method || 'get').toUpperCase(),
        url: requestUrl,
        status: err.response?.status || 0,
        code: err.code || '',
        duration_ms: Math.round(window.performance.now() - requestStartedAt),
      });
    }
    const isLoginRequest = requestUrl === '/login' || requestUrl.endsWith('/login');
    if (err.response?.status === 401 && !isLoginRequest) {
      clearInboxSession();
      localStorage.removeItem('token');
      window.location.href = inboxLoginDestination(window.location.search).replace(/^\/app/, '/login');
    }
    return Promise.reject(err);
  }
);

export default api;
