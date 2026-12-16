import axios from 'axios';
import { pushToast, setConnectionState } from './notifyBus';

const API_BASE_URL = '/api';
const SESSION_MSG = 'Sessão expirada ou não autorizada. Por favor, faça login novamente.';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
});

// Polling continues in idle tabs. Only a recent interaction renews the idle deadline.
let activityAt = 0;
let acknowledgedAt = 0;
const recordActivity = () => { activityAt = Date.now(); };
for (const event of ['pointerdown', 'keydown', 'wheel']) {
  window.addEventListener(event, recordActivity, { passive: true });
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('console_n2_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    if (activityAt > acknowledgedAt && Date.now() - activityAt < 60000) {
      config.headers['X-Session-Activity'] = '1';
      config.sessionActivityAt = activityAt;
    }
  }
  return config;
});

const isLoginRequest = (config) => {
  const url = `${config?.baseURL || ''}${config?.url || ''}`;
  return url.includes('/auth/login');
};

const isExpiredSession = (error) => {
  const currentToken = localStorage.getItem('console_n2_token');
  return currentToken && error.response?.data?.code === 'SESSION_INVALID'
    && error.config?.headers?.Authorization === `Bearer ${currentToken}`;
};

const forceLogout = () => {
  localStorage.removeItem('console_n2_token');
  localStorage.removeItem('console_n2_user');
  sessionStorage.setItem('console_n2_session_notice', SESSION_MSG);
  window.location.assign('/');
};

const isNetworkFailure = (error) => {
  if (error.response) return false;
  const code = error.code || '';
  const message = String(error.message || '');
  return (
    code === 'ERR_NETWORK' ||
    code === 'ECONNABORTED' ||
    message.includes('Network Error') ||
    message.toLowerCase().includes('timeout')
  );
};

api.interceptors.response.use(
  (response) => {
    if (response.config.sessionActivityAt) acknowledgedAt = Math.max(acknowledgedAt, response.config.sessionActivityAt);
    setConnectionState('online');
    return response;
  },
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    if (isNetworkFailure(error)) {
      setConnectionState('offline');
    } else {
      setConnectionState('online');
      const status = error.response?.status;
      const message = error.response?.data?.error || '';
      // Leituras automáticas mostram a recusa na própria tela; a notificação fica para ações do usuário.
      const automatic = error.config?.headers?.['X-Console-Polling'] === '1';
      if (status === 403 && /permiss/i.test(message) && !automatic) {
        pushToast({ type: 'error', message: message || 'Permissão negada.' });
      }
    }

    if (!isLoginRequest(error.config) && isExpiredSession(error)) {
      forceLogout();
    }
    return Promise.reject(error);
  }
);

export default api;
