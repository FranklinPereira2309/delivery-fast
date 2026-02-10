
import React, { useState, useEffect } from 'react';
import Layout from './components/Layout';
import Dashboard from './views/Dashboard';
import POS from './views/POS';
import Tables from './views/Tables';
import Kitchen from './views/Kitchen';
import CRM from './views/CRM';
import Inventory from './views/Inventory';
import Logistics from './views/Logistics';
import SalesMonitor from './views/SalesMonitor';
import Login from './components/Login';
import AuditLogs from './views/AuditLogs';
import { db, BusinessSettings } from './services/db';
import { User, Waiter } from './types';
import CustomAlert from './components/CustomAlert';

const WaiterManagement: React.FC = () => {
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [formData, setFormData] = useState({ name: '', phone: '' });

  useEffect(() => { refresh(); }, []);
  const refresh = async () => setWaiters(await db.getWaiters());

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    await db.saveWaiter({ id: `wa-${Date.now()}`, ...formData });
    setFormData({ name: '', phone: '' });
    refresh();
  };

  const deleteWaiter = async (id: string) => {
    if (confirm("Excluir este garçom?")) {
      await db.deleteWaiter(id);
      refresh();
    }
  };

  return (
    <div className="space-y-6">
      <h3 className="text-xl font-bold text-slate-800">Cadastro de Garçons</h3>
      <form onSubmit={handleAdd} className="flex gap-4">
        <input type="text" placeholder="Nome Completo" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="flex-1 p-3 bg-slate-50 border border-slate-200 rounded-xl" />
        <input type="text" placeholder="Telefone" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-48 p-3 bg-slate-50 border border-slate-200 rounded-xl" />
        <button type="submit" className="bg-blue-600 text-white px-6 py-3 rounded-xl font-bold">Cadastrar</button>
      </form>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {waiters.map(w => (
          <div key={w.id} className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex justify-between items-center">
            <div>
              <p className="font-bold text-slate-800">{w.name}</p>
              <p className="text-xs text-slate-500">{w.phone}</p>
            </div>
            <button onClick={() => deleteWaiter(w.id)} className="text-red-400 hover:text-red-600">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

const UserManagementInternal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    permissions: [] as string[]
  });

  const availableModules = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'pos', label: 'PDV / Vendas' },
    { id: 'sales-monitor', label: 'Monitor de Vendas' },
    { id: 'tables', label: 'Gestão de Mesas' },
    { id: 'kitchen', label: 'Cozinha' },
    { id: 'crm', label: 'Clientes (CRM)' },
    { id: 'inventory', label: 'Estoque / Cardápio' },
    { id: 'logistics', label: 'Logística' },
    { id: 'settings', label: 'Configurações' }
  ];

  useEffect(() => { refresh(); }, []);
  const refresh = async () => setUsers(await db.getUsers());

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const userData: User = {
      id: editingUser?.id || `user-${Date.now()}`,
      ...formData,
      createdAt: editingUser?.createdAt || new Date().toISOString()
    };
    await db.saveUser(userData);
    setIsModalOpen(false);
    refresh();
  };

  const openEdit = (u: User) => {
    setEditingUser(u);
    setFormData({ name: u.name, email: u.email, password: u.password, permissions: u.permissions });
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-xl font-bold text-slate-800">Controle de Acesso de Usuários</h3>
        <button onClick={() => { setEditingUser(null); setFormData({name:'', email:'', password:'', permissions:['dashboard']}); setIsModalOpen(true); }} className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-bold">Novo Usuário</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {users.map(u => (
          <div key={u.id} className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex justify-between items-center">
            <div>
              <p className="font-bold text-slate-800">{u.name}</p>
              <p className="text-[10px] text-slate-400 uppercase tracking-widest">{u.permissions.join(' • ')}</p>
            </div>
            <button onClick={() => openEdit(u)} className="text-blue-500 hover:text-blue-700 font-bold text-xs uppercase">Editar</button>
          </div>
        ))}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
           <div className="bg-white rounded-[2.5rem] shadow-2xl p-8 w-full max-w-lg border border-white/20">
              <h4 className="text-xl font-black text-slate-800 uppercase mb-6">{editingUser ? 'Editar' : 'Novo'} Usuário</h4>
              <form onSubmit={handleSave} className="space-y-4">
                 <input type="text" placeholder="Nome" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-3 bg-slate-100 rounded-xl border-none outline-none font-bold text-sm" />
                 <input type="email" placeholder="E-mail" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full p-3 bg-slate-100 rounded-xl border-none outline-none font-bold text-sm" />
                 <input type="password" placeholder="Senha" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} className="w-full p-3 bg-slate-100 rounded-xl border-none outline-none font-bold text-sm" />
                 
                 <div className="pt-4 border-t border-slate-100">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Módulos Permitidos:</p>
                    <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-2">
                       {availableModules.map(m => (
                          <label key={m.id} className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg cursor-pointer hover:bg-slate-100">
                             <input 
                               type="checkbox" 
                               checked={formData.permissions.includes(m.id)}
                               onChange={() => {
                                  const next = formData.permissions.includes(m.id) 
                                    ? formData.permissions.filter(p => p !== m.id)
                                    : [...formData.permissions, m.id];
                                  setFormData({...formData, permissions: next});
                               }}
                             />
                             <span className="text-[11px] font-bold text-slate-600">{m.label}</span>
                          </label>
                       ))}
                    </div>
                 </div>

                 <div className="flex gap-2 pt-4">
                    <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 font-bold text-slate-400">Cancelar</button>
                    <button type="submit" className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold">Salvar</button>
                 </div>
              </form>
           </div>
        </div>
      )}
    </div>
  );
};

const SplashScreen: React.FC = () => (
  <div className="fixed inset-0 z-[9999] bg-slate-900 flex flex-col items-center justify-center animate-in fade-in duration-500">
    <div className="relative">
      <div className="w-24 h-24 bg-blue-600 rounded-3xl flex items-center justify-center shadow-2xl shadow-blue-500/20 transform -rotate-12 animate-bounce">
        <span className="text-white text-4xl font-black">DF</span>
      </div>
      <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-emerald-500 rounded-full border-4 border-slate-900 animate-pulse"></div>
    </div>
    <div className="mt-8 text-center">
      <h1 className="text-4xl font-black text-white tracking-tighter uppercase mb-2">Delivery Fast</h1>
      <div className="h-1 w-12 bg-blue-500 mx-auto rounded-full mb-4"></div>
      <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.3em]">Fransoft Developer®</p>
    </div>
    <div className="absolute bottom-12 w-48 h-1 bg-slate-800 rounded-full overflow-hidden">
      <div className="h-full bg-blue-600 animate-[loading_3s_ease-in-out_forwards]"></div>
    </div>
    <style>{`
      @keyframes loading {
        0% { width: 0%; }
        100% { width: 100%; }
      }
    `}</style>
  </div>
);

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSplashVisible, setIsSplashVisible] = useState(true);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);

  // Estados dos Alertas
  const [isResetAlertOpen, setIsResetAlertOpen] = useState(false);
  const [isSavedAlertOpen, setIsSavedAlertOpen] = useState(false);

  useEffect(() => {
    const init = async () => {
      const session = db.getCurrentSession();
      if (session) {
        setCurrentUser(session.user);
      }
      const s = await db.getSettings();
      setSettings(s);
      setIsLoading(false);
      
      // SplashScreen timer
      setTimeout(() => {
        setIsSplashVisible(false);
      }, 3000);
    };
    init();
  }, []);

  const handleLogin = (user: User) => {
    setCurrentUser(user);
    if (user.permissions.length > 0) {
      setActiveTab(user.permissions[0]);
    }
  };

  const handleLogout = async () => {
    await db.logout();
    setCurrentUser(null);
  };

  const handleResetSystem = async () => {
    setIsResetAlertOpen(false);
    await db.resetDatabase();
    // Limpar estado explicitamente e forçar refresh total para garantir que volte à tela de Admin Master
    setCurrentUser(null);
    window.location.href = window.location.origin; // Força retorno à raiz
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settings) {
      await db.saveSettings(settings);
      setIsSavedAlertOpen(true);
    }
  };

  if (isSplashVisible) return <SplashScreen />;

  if (isLoading || !settings) return <div className="h-screen w-screen flex items-center justify-center bg-slate-50 text-slate-400 font-medium">Carregando sistema...</div>;

  if (!currentUser) {
    return <Login onLoginSuccess={handleLogin} />;
  }

  const renderContent = () => {
    if (!currentUser.permissions.includes(activeTab)) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-slate-400">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          <p className="text-lg font-bold">Acesso Restrito</p>
          <p>Você não tem permissão para acessar este módulo.</p>
        </div>
      );
    }

    switch (activeTab) {
      case 'dashboard': return <Dashboard />;
      case 'pos': return <POS currentUser={currentUser} />;
      case 'sales-monitor': return <SalesMonitor />;
      case 'tables': return <Tables currentUser={currentUser} />;
      case 'kitchen': return <Kitchen />;
      case 'crm': return <CRM />;
      case 'inventory': return <Inventory />;
      case 'logistics': return <Logistics />;
      case 'settings':
        return (
          <div className="max-w-6xl space-y-8 pb-12">
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
              <div className="flex justify-between items-start mb-6">
                <h3 className="text-xl font-bold text-slate-800">Configurações do Estabelecimento</h3>
                <button 
                  onClick={() => setActiveTab('sales-monitor')}
                  className="bg-slate-100 hover:bg-blue-50 text-blue-600 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border border-blue-100"
                >
                  Abrir Monitor de Vendas
                </button>
              </div>
              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-slate-600">Nome Fantasia</label>
                    <input type="text" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 transition-all font-medium" value={settings.name} onChange={e => setSettings({...settings, name: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-slate-600">CNPJ</label>
                    <input type="text" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 transition-all font-medium" value={settings.cnpj} onChange={e => setSettings({...settings, cnpj: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-slate-600">Quantidade de Mesas</label>
                    <input type="number" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 transition-all font-medium" value={settings.tableCount} onChange={e => setSettings({...settings, tableCount: parseInt(e.target.value)})} />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <label className="text-sm font-semibold text-slate-600">Endereço Completo</label>
                    <input type="text" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 transition-all font-medium" value={settings.address} onChange={e => setSettings({...settings, address: e.target.value})} />
                  </div>
                </div>
                <button type="submit" className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100">Salvar Alterações</button>
              </form>
            </div>
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100"><WaiterManagement /></div>
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100"><UserManagementInternal /></div>
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100"><AuditLogs /></div>
            <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
              <h3 className="text-xl font-bold mb-6 text-red-600">Zona de Perigo</h3>
              <p className="text-sm text-slate-500 mb-4">A reinicialização apagará permanentemente todos os pedidos, clientes e configurações.</p>
              <button 
                onClick={() => setIsResetAlertOpen(true)} 
                className="bg-red-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-red-700 transition-all shadow-lg shadow-red-100 flex items-center gap-2"
              >
                Reiniciar Sistema (Reset)
              </button>
            </div>
          </div>
        );
      default: return <Dashboard />;
    }
  };

  return (
    <Layout activeTab={activeTab} setActiveTab={setActiveTab} currentUser={currentUser} onLogout={handleLogout}>
      {renderContent()}
      <CustomAlert 
        isOpen={isResetAlertOpen}
        title="⚠️ ATENÇÃO CRÍTICA"
        message="Esta ação irá apagar TODOS os dados do sistema e restaurar os padrões de fábrica. Após confirmar, você precisará logar novamente como Admin Master."
        type="DANGER"
        onConfirm={handleResetSystem}
        onCancel={() => setIsResetAlertOpen(false)}
      />
      <CustomAlert 
        isOpen={isSavedAlertOpen}
        title="SUCESSO"
        message="As configurações do estabelecimento foram atualizadas com sucesso no banco de dados local."
        type="SUCCESS"
        onConfirm={() => setIsSavedAlertOpen(false)}
      />
    </Layout>
  );
};

export default App;
