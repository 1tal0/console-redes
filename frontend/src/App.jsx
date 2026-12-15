import React, { useState, useEffect, useSyncExternalStore } from 'react';
import {
  Menu,
  X,
  LayoutDashboard,
  Server,
  Folder,
  Mail,
  Terminal,
  ScrollText,
  Users,
  Shield,
  Settings,
  FlaskConical,
  Globe,
  Router,
  ClockArrowUp,
  LogOut
} from 'lucide-react';
import LoginView from './components/LoginView';
import DashboardView from './components/DashboardView';
import ServersView from './components/ServersView';
import FtpView from './components/FtpView';
import MailView from './components/MailView';
import SshView from './components/SshView';
import LogsView from './components/LogsView';
import UsersView from './components/UsersView';
import AuditView from './components/AuditView';
import ServicesView from './components/ServicesView';
import DnsView from './components/DnsView';
import DhcpView from './components/DhcpView';
import NtpView from './components/NtpView';
import LabView from './components/LabView';
import api from './services/api';
import { POLLING_HEADERS } from './services/polling';
import { SessionOperationsProvider } from './context/SessionOperationsContext';
import { pushToast, subscribeConnection } from './services/notifyBus';

const HOME_PATH = '/observabilidade';

const PAGES = [
  { path: HOME_PATH, label: 'Observabilidade', icon: LayoutDashboard, View: DashboardView },
  { path: '/servidores', label: 'Servidores', icon: Server, View: ServersView },
  {
    path: '/servicos', label: 'Gestão de Serviços', icon: Settings, View: ServicesView,
    allowed: ({ role, permissions = [] }) => role === 'admin' ||
      (role === 'operador' && permissions.some(permission => permission.startsWith('services.')))
  },
  {
    path: '/arquivos', label: 'Arquivos & FTP', icon: Folder, View: FtpView,
    props: (user, can) => ({ canUpload: can('ftp.upload'), canReadFiles: user.role !== 'operador' || can('ftp.read') })
  },
  {
    path: '/correio', label: 'Correio E-mail', icon: Mail, View: MailView,
    props: (user, can) => ({ mailboxes: user.mailboxes || [], canSend: can('mail.send'), canReadMail: user.role !== 'operador' || can('mail.read') })
  },
  {
    path: '/ssh', label: 'Operação SSH', readerLabel: 'OpenSSH', icon: Terminal, View: SshView,
    props: (_user, can) => ({ canChangeHostname: can('ssh.hostname'), canReadSsh: can('ssh.read') })
  },
  {
    path: '/logs', label: 'Logs do Servidor', icon: ScrollText, View: LogsView,
    allowed: (user, can) => user.role === 'leitor' || can('logs.read')
  },
  { path: '/usuarios', label: 'Gerenciamento de Usuários', icon: Users, View: UsersView, allowed: isAdmin },
  { path: '/auditoria', label: 'Trilha de Auditoria', icon: Shield, View: AuditView, allowed: user => ['admin', 'operador'].includes(user.role) },
  { path: '/dns', label: 'DNS (BIND 9)', icon: Globe, View: DnsView },
  { path: '/dhcp', label: 'DHCP (Kea)', icon: Router, View: DhcpView },
  { path: '/ntp', label: 'Sincronização NTP', icon: ClockArrowUp, View: NtpView },
  { path: '/laboratorio', label: 'Laboratório', icon: FlaskConical, View: LabView, allowed: (_user, can) => can('lab.read'),
    props: (user, can) => ({ userId: user.id }) }
];

function isAdmin(user) {
  return user.role === 'admin';
}

function subscribePath(listener) {
  window.addEventListener('popstate', listener);
  window.addEventListener('console-n2:navigate', listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener('console-n2:navigate', listener);
  };
}

function getPath() {
  return window.location.pathname;
}

function navigate(path, replace = false) {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event('console-n2:navigate'));
}

function getSavedUser() {
  try {
    return localStorage.getItem('console_n2_token')
      ? JSON.parse(localStorage.getItem('console_n2_user'))
      : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(getSavedUser);
  const pathname = useSyncExternalStore(subscribePath, getPath);
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [connection, setConnection] = useState('online');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => subscribeConnection(setConnection), []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let refreshing = false;
    const refreshSession = async () => {
      const token = localStorage.getItem('console_n2_token');
      if (!token || refreshing) return;
      refreshing = true;
      try {
        // Verificação automática da sessão (montagem, a cada 15 s e ao focar a janela): fora da trilha quando bem-sucedida.
        const { data } = await api.get('/auth/me', { headers: POLLING_HEADERS });
        if (active && token === localStorage.getItem('console_n2_token')) {
          localStorage.setItem('console_n2_user', JSON.stringify(data.user));
          setUser(data.user);
        }
      } catch {
        // Em caso de falha de rede, a próxima consulta tenta atualizar a sessão.
      } finally {
        refreshing = false;
      }
    };
    void refreshSession();
    const timer = window.setInterval(refreshSession, 15000);
    window.addEventListener('focus', refreshSession);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshSession);
    };
  }, [userId]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post('/auth/logout', null, { timeout: 2500 });
    } catch (err) {
      if (err.response?.data?.code !== 'SESSION_INVALID') {
        pushToast({ type: 'error', message: 'O servidor não confirmou a saída. Tente novamente.' });
        setLoggingOut(false);
        return;
      }
    }
    localStorage.removeItem('console_n2_token');
    localStorage.removeItem('console_n2_user');
    setUser(null);
    navigate('/', true);
    setLoggingOut(false);
  };

  const can = permission => user?.role === 'admin' || (user?.permissions || []).includes(permission);
  const pages = user ? PAGES.filter(page => !page.allowed || page.allowed(user, can)) : [];
  const selectedPage = pages.find(page => page.path === pathname.replace(/\/+$/, ''));

  useEffect(() => {
    if (user && !selectedPage) {
      navigate(HOME_PATH, true);
    }
  }, [user, selectedPage]);

  const handleNavigate = (event, path) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (pathname !== path) {
      navigate(path);
      window.scrollTo(0, 0);
    }
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const connectionBanner = connection === 'offline' ? (
    <div className="bg-amber-500/15 border-b border-amber-500/40 text-amber-200 text-xs text-center px-3 py-2">
      ⚠️ Conexão perdida com o servidor 192.168.100.10. Tentando reconectar...
    </div>
  ) : null;

  if (!user) {
    return (
      <>
        {connectionBanner}
        <LoginView onLoginSuccess={(u) => setUser(u)} />
      </>
    );
  }

  const expanded = isSidebarOpen;
  const PageView = selectedPage?.View;

  return (
    <SessionOperationsProvider>
      <div className="min-h-dvh bg-slate-900 text-slate-100 flex">
        {expanded && (
          <button
            type="button"
            aria-label="Fechar menu"
            className="fixed inset-0 z-30 bg-slate-950/60 md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        <aside
          className={`z-40 bg-slate-800 border-r border-slate-700 flex flex-col overflow-hidden transition-all duration-300
            md:sticky md:top-0 md:h-dvh md:shrink-0
            max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:h-dvh
            ${expanded ? 'w-64' : 'w-16'}`}
        >
          <div className={`h-16 shrink-0 border-b border-slate-700 flex items-center gap-2 ${expanded ? 'px-3' : 'px-0 justify-center'}`}>
            <button
              type="button"
              onClick={() => setIsSidebarOpen((open) => !open)}
              aria-label={expanded ? 'Recolher menu' : 'Expandir menu'}
              aria-expanded={expanded}
              className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              {expanded ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            {expanded && (
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">Console N2</p>
                <p className="text-[10px] text-slate-400 font-mono truncate">Debian 192.168.100.10</p>
              </div>
            )}
          </div>

          <nav className="flex-1 overflow-y-auto py-2 px-2">
            <ul className="space-y-1">
              {pages.map((page) => {
                const Icon = page.icon;
                const active = selectedPage === page;
                const label = (user.role === 'leitor' && page.readerLabel) || page.label;
                return (
                  <li key={page.path}>
                    <a
                      href={page.path}
                      title={label}
                      aria-label={label}
                      onClick={event => handleNavigate(event, page.path)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center rounded-lg py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                        expanded ? 'gap-3 px-2.5' : 'justify-center px-0'
                      } ${
                        active
                          ? 'bg-indigo-500/15 text-indigo-300'
                          : 'text-slate-300 hover:bg-slate-700/60'
                      }`}
                    >
                      <Icon className="size-4 shrink-0" />
                      {expanded && <span className="truncate text-left">{label}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 min-h-dvh">
          <header className="sticky top-0 z-20 h-16 bg-slate-800 border-b border-slate-700 px-3 md:px-6 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-base md:text-lg font-bold leading-tight break-words">Painel Administrativo - Servidor Debian</h1>
              <p className="text-[11px] text-slate-400 font-mono truncate">192.168.100.10</p>
            </div>

            <div className="flex items-center gap-2 md:gap-3 shrink-0 min-w-0">
              <div className="text-right min-w-0 max-w-[42vw] sm:max-w-none">
                <p className="text-xs sm:text-sm font-semibold text-slate-200 truncate max-w-[28vw] sm:max-w-[12rem]">{user.name}</p>
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <span className={`inline-block text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${
                    connection === 'offline'
                      ? 'bg-red-500/20 text-red-400 border-red-500/30'
                      : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  }`}>
                    {connection === 'offline' ? 'Desconectado' : 'Conectado'}
                  </span>
                  <span className="inline-block text-[10px] uppercase font-bold px-2 py-0.5 bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 rounded">
                    Perfil: {user.role}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 h-9 text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 px-3 rounded transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                <LogOut className="size-3.5" />
                {loggingOut ? 'Saindo…' : 'Sair'}
              </button>
            </div>
          </header>

          {connectionBanner}

          <main className="flex-1 p-3 md:p-6 w-full max-w-7xl mx-auto">
            {PageView && <PageView userRole={user.role} can={can} {...selectedPage.props?.(user, can)} />}
          </main>
        </div>
      </div>
    </SessionOperationsProvider>
  );
}
