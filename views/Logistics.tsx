
import React, { useState, useEffect, useMemo } from 'react';
import { DeliveryDriver, Order, OrderStatus, OrderStatusLabels, SaleType, User, Product } from '../types';
import { db, BusinessSettings } from '../services/db';
import { Icons } from '../constants';

const Logistics: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'ENTREGAS' | 'FROTA'>('ENTREGAS');
  const [drivers, setDrivers] = useState<DeliveryDriver[]>([]);
  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DeliveryDriver | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    plate: '',
    model: '',
    brand: '',
    type: 'Moto' as 'Moto' | 'Carro' | 'Bicicleta'
  });

  useEffect(() => {
    refreshData();
    const session = db.getCurrentSession();
    if (session) setCurrentUser(session.user);
    
    const interval = setInterval(refreshData, 3000);
    return () => clearInterval(interval);
  }, []);

  const refreshData = async () => {
    const [allDrivers, allOrders, allProds, settings] = await Promise.all([
      db.getDrivers(),
      db.getOrders(),
      db.getProducts(),
      db.getSettings()
    ]);
    setDrivers(allDrivers);
    setProducts(allProds);
    setBusinessSettings(settings);
    setReadyOrders(allOrders.filter(o => 
      o.type === SaleType.OWN_DELIVERY && 
      [OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED].includes(o.status)
    ).sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
  };

  const openDriverModal = (driver?: DeliveryDriver) => {
    if (driver) {
      setEditingDriver(driver);
      setFormData({
        name: driver.name,
        phone: driver.phone,
        email: driver.email || '',
        address: driver.address || '',
        plate: driver.vehicle.plate === 'N/A' ? '' : driver.vehicle.plate,
        model: driver.vehicle.model,
        brand: driver.vehicle.brand,
        type: driver.vehicle.type
      });
    } else {
      setEditingDriver(null);
      setFormData({ name: '', phone: '', email: '', address: '', plate: '', model: '', brand: '', type: 'Moto' });
    }
    setIsModalOpen(true);
  };

  const saveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    const driver: DeliveryDriver = {
      id: editingDriver?.id || `DRV-${Date.now()}`,
      name: formData.name,
      phone: formData.phone,
      email: formData.email,
      address: formData.address,
      vehicle: {
        plate: formData.type === 'Bicicleta' ? (formData.plate || 'N/A') : formData.plate,
        model: formData.model,
        brand: formData.brand,
        type: formData.type
      },
      status: editingDriver?.status || 'AVAILABLE'
    };
    await db.saveDriver(driver);
    refreshData();
    setIsModalOpen(false);
  };

  const deleteDriver = async (id: string) => {
    if (confirm("Remover entregador da frota ativa?")) {
      await db.deleteDriver(id);
      refreshData();
    }
  };

  const assignDriver = async (orderId: string, driverId: string) => {
    if (!currentUser) return;
    await db.updateOrderStatus(orderId, OrderStatus.OUT_FOR_DELIVERY, currentUser, driverId);
    refreshData();
  };

  const updateDeliveryStatus = async (orderId: string, status: OrderStatus) => {
    if (!currentUser) return;
    await db.updateOrderStatus(orderId, status, currentUser);
    refreshData();
  };

  const getDriverName = (driverId?: string) => {
    if (!driverId) return 'Desconhecido';
    return drivers.find(d => d.id === driverId)?.name || 'Removido';
  };

  // Agrupamento para o cupom de entrega
  const groupedPrintingItems = useMemo(() => {
    if (!printingOrder) return [];
    const grouped: Record<string, { name: string, quantity: number, price: number }> = {};
    printingOrder.items.forEach(item => {
      const prod = products.find(p => p.id === item.productId);
      if (!grouped[item.productId]) {
        grouped[item.productId] = {
          name: prod?.name || '...',
          quantity: 0,
          price: item.price
        };
      }
      grouped[item.productId].quantity += item.quantity;
    });
    return Object.entries(grouped);
  }, [printingOrder, products]);

  return (
    <div className="flex flex-col h-full gap-6">
      <div className="flex gap-4 border-b border-slate-200 shrink-0">
        <button onClick={() => setActiveTab('ENTREGAS')} className={`pb-4 px-2 font-bold transition-all ${activeTab === 'ENTREGAS' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}>Triagem de Logística</button>
        <button onClick={() => setActiveTab('FROTA')} className={`pb-4 px-2 font-bold transition-all ${activeTab === 'FROTA' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}>Frota de Entregadores</button>
      </div>

      {activeTab === 'ENTREGAS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 overflow-y-auto pb-8">
          {readyOrders.length > 0 ? readyOrders.map(order => (
            <div key={order.id} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col gap-4 group hover:shadow-xl transition-all">
              <div className="flex justify-between items-start">
                <div>
                  <h4 className="font-black text-slate-800 uppercase text-lg">{order.id.split('-')[1] || order.id}</h4>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{order.clientName}</p>
                </div>
                <div className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase text-white shadow-sm ${
                  order.status === OrderStatus.READY ? 'bg-emerald-500' : 
                  order.status === OrderStatus.OUT_FOR_DELIVERY ? 'bg-blue-600' : 'bg-slate-900'
                }`}>
                  {OrderStatusLabels[order.status]}
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl flex flex-col gap-2">
                <div className="flex items-center gap-2">
                   <Icons.Logistics />
                   <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Destino:</p>
                </div>
                <p className="text-xs font-bold text-slate-700 leading-tight">{order.clientAddress || 'Endereço não informado'}</p>
              </div>

              <div className="flex justify-between items-center text-sm font-black text-slate-900 border-t border-slate-50 pt-3">
                <div className="flex items-center gap-2">
                   <span className="text-[10px] text-slate-400 uppercase">Total:</span>
                   <span>R$ {order.total.toFixed(2)}</span>
                </div>
                <button 
                  onClick={() => setPrintingOrder(order)}
                  className="p-2 text-slate-300 hover:text-blue-500 hover:bg-blue-50 rounded-xl transition-all"
                  title="Imprimir Cupom de Entrega"
                >
                  <Icons.Print />
                </button>
              </div>

              {order.status === OrderStatus.READY ? (
                <div className="mt-4 space-y-3">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Vincular Entregador:</p>
                  <div className="flex flex-col gap-2 max-h-40 overflow-y-auto pr-1">
                    {drivers.length > 0 ? drivers.map(driver => (
                      <button 
                        key={driver.id} 
                        onClick={() => assignDriver(order.id, driver.id)}
                        className="flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-2xl text-left hover:border-blue-500 hover:bg-blue-50 transition-all group/btn"
                      >
                        <div className="w-8 h-8 bg-slate-900 rounded-lg flex items-center justify-center text-white text-[10px] font-black">{driver.name.charAt(0)}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-black text-slate-800 truncate">{driver.name}</p>
                          <p className="text-[9px] text-slate-400 uppercase font-bold">{driver.vehicle.model}</p>
                        </div>
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-slate-200 group-hover/btn:text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg>
                      </button>
                    )) : (
                      <p className="text-[10px] text-slate-400 font-bold text-center italic py-2">Nenhum entregador online.</p>
                    )}
                  </div>
                </div>
              ) : order.status === OrderStatus.OUT_FOR_DELIVERY ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                    <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white font-black uppercase shadow-md">{getDriverName(order.driverId).charAt(0)}</div>
                    <div className="flex-1">
                       <p className="text-xs font-black text-blue-900 truncate">Com: {getDriverName(order.driverId)}</p>
                       <p className="text-[9px] text-blue-400 font-black uppercase mt-0.5">Veículo: {drivers.find(d => d.id === order.driverId)?.vehicle.plate || 'N/A'}</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => updateDeliveryStatus(order.id, OrderStatus.DELIVERED)}
                    className="w-full py-4 bg-slate-900 hover:bg-black text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-xl active:scale-95"
                  >
                    Confirmar Entrega Realizada
                  </button>
                </div>
              ) : (
                <div className="mt-4 p-4 bg-emerald-50 border border-emerald-100 rounded-2xl text-center">
                   <p className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">Entrega Finalizada</p>
                   <p className="text-[9px] text-emerald-400 font-bold uppercase mt-1">Por: {getDriverName(order.driverId)}</p>
                </div>
              )}
            </div>
          )) : (
            <div className="col-span-full py-20 text-center bg-white rounded-3xl border-2 border-dashed border-slate-100">
               <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 mx-auto text-slate-200 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
               <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Sem entregas pendentes no momento...</p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 flex-1 flex flex-col overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
            <div>
              <h3 className="font-black text-slate-800 uppercase tracking-tight text-xl">Gerenciamento da Frota</h3>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Entregadores cadastrados para o estabelecimento.</p>
            </div>
            <button 
              onClick={() => openDriverModal()} 
              className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-2xl text-[10px] font-black uppercase shadow-lg shadow-blue-100 transition-all"
            >
              + Novo Entregador
            </button>
          </div>
          <div className="overflow-y-auto flex-1">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-[10px] uppercase font-black tracking-widest">
                  <th className="px-6 py-4">Entregador</th>
                  <th className="px-6 py-4">Veículo</th>
                  <th className="px-6 py-4">Placa</th>
                  <th className="px-6 py-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drivers.length > 0 ? drivers.map(driver => (
                  <tr key={driver.id} className="hover:bg-slate-50 group transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-slate-900 rounded-xl flex items-center justify-center text-white text-[11px] font-black uppercase">{driver.name.substring(0,2)}</div>
                        <p className="font-bold text-slate-800 text-sm uppercase">{driver.name}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-xs font-bold text-slate-600">{driver.vehicle.brand} {driver.vehicle.model}</p>
                      <span className="text-[9px] uppercase font-black text-blue-500 bg-blue-50 px-2 py-0.5 rounded-md">{driver.vehicle.type}</span>
                    </td>
                    <td className="px-6 py-4 text-xs font-mono font-black text-slate-800">{driver.vehicle.plate || 'N/A'}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => openDriverModal(driver)} className="p-2 text-slate-300 hover:text-blue-600" title="Editar"><Icons.Dashboard /></button>
                        <button onClick={() => deleteDriver(driver.id)} className="p-2 text-slate-300 hover:text-red-500" title="Excluir"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} className="px-6 py-12 text-center text-slate-300 italic text-sm font-medium uppercase tracking-widest">Sem entregadores cadastrados.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CUPOM DE ENTREGA AGRUPADO */}
      {printingOrder && businessSettings && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md">
           <div className="relative w-full max-w-[80mm] bg-white p-8 border border-dashed shadow-2xl font-receipt text-[11px] text-black print-container is-receipt animate-in zoom-in duration-200">
              <div className="text-center mb-6 border-b border-dashed pb-4">
                 <h2 className="font-black text-sm uppercase tracking-tighter">{businessSettings.name}</h2>
                 <p className="text-[9px] font-bold mt-1">CUPOM DE ENTREGA</p>
                 <p className="text-[10px] font-black mt-2">PEDIDO: {printingOrder.id.split('-')[1] || printingOrder.id}</p>
              </div>

              <div className="space-y-4 mb-6">
                 <div>
                    <p className="font-black uppercase text-[10px]">Cliente:</p>
                    <p className="text-xs font-black">{printingOrder.clientName}</p>
                 </div>
                 <div>
                    <p className="font-black uppercase text-[10px]">Endereço de Entrega:</p>
                    <p className="text-xs font-black leading-tight border border-slate-200 p-2 rounded-lg bg-slate-50">{printingOrder.clientAddress || 'Endereço não cadastrado'}</p>
                 </div>
              </div>

              <div className="border-y border-dashed py-4 mb-4">
                 <p className="font-black uppercase text-[9px] mb-2 text-center">Itens do Pedido</p>
                 {groupedPrintingItems.map(([id, data]) => (
                    <div key={id} className="flex justify-between font-black uppercase py-0.5 border-b border-slate-50 last:border-0">
                      <span>{data.quantity}x {data.name.substring(0, 20)}</span>
                      <span>R$ {(data.quantity * data.price).toFixed(2)}</span>
                    </div>
                 ))}
              </div>

              <div className="flex justify-between items-end border-b border-dashed pb-4 mb-4">
                 <span className="font-black text-[9px] uppercase">TOTAL A RECEBER:</span>
                 <span className="text-xl font-black">R$ {printingOrder.total.toFixed(2)}</span>
              </div>

              <div className="flex gap-2 no-print">
                 <button onClick={() => window.print()} className="flex-1 bg-slate-900 text-white py-3 rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-xl">Imprimir</button>
                 <button onClick={() => setPrintingOrder(null)} className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-2xl font-black uppercase text-[10px] tracking-widest">Fechar</button>
              </div>
           </div>
        </div>
      )}

      {/* Modal Frota */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in duration-200">
            <div className="p-8 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <h3 className="text-2xl font-black text-slate-800 uppercase tracking-tighter">{editingDriver ? 'Editar Entregador' : 'Novo Entregador'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 transition-all"><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <form onSubmit={saveDriver} className="p-10 space-y-8">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nome Completo</label>
                  <input type="text" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-50 font-bold text-sm" placeholder="Ex: Roberto Carlos" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Celular / Whats</label>
                  <input type="text" required value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-bold text-sm" placeholder="(00) 00000-0000" />
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100">
                 <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-6">Informações do Veículo</h4>
                 <div className="grid grid-cols-4 gap-4">
                    <div className="space-y-1 col-span-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tipo</label>
                      <select value={formData.type} onChange={e => setFormData({...formData, type: e.target.value as any})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-bold text-sm">
                        <option value="Moto">Moto</option>
                        <option value="Carro">Carro</option>
                        <option value="Bicicleta">Bicicleta</option>
                      </select>
                    </div>
                    <div className="space-y-1 col-span-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Placa</label>
                      <input type="text" value={formData.plate} onChange={e => setFormData({...formData, plate: e.target.value.toUpperCase()})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-bold text-sm uppercase font-mono" placeholder="ABC-1234" />
                    </div>
                    <div className="space-y-1 col-span-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Marca</label>
                      <input type="text" value={formData.brand} onChange={e => setFormData({...formData, brand: e.target.value})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-bold text-sm" placeholder="Ex: Honda" />
                    </div>
                    <div className="space-y-1 col-span-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Modelo</label>
                      <input type="text" value={formData.model} onChange={e => setFormData({...formData, model: e.target.value})} className="w-full p-4 bg-slate-100 border-none rounded-2xl focus:ring-2 focus:ring-blue-500 font-bold text-sm" placeholder="Ex: CB 500" />
                    </div>
                 </div>
              </div>

              <button type="submit" className="w-full py-5 bg-blue-600 text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all">Confirmar Registro</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Logistics;
