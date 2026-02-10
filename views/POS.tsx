
import React, { useState, useEffect, useMemo } from 'react';
import { Product, OrderItem, SaleType, Order, OrderStatus, OrderStatusLabels, User, Client, DeliveryDriver, TableSession } from '../types';
import { db, BusinessSettings } from '../services/db';
import { Icons, PLACEHOLDER_FOOD_IMAGE, formatImageUrl } from '../constants';
import CustomAlert from '../components/CustomAlert';

interface POSProps {
  currentUser: User;
}

const POS: React.FC<POSProps> = ({ currentUser }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [saleType, setSaleType] = useState<SaleType>(SaleType.COUNTER);
  const [activeCategory, setActiveCategory] = useState<string>('Todos');
  const [paymentMethod, setPaymentMethod] = useState<string>('DINHEIRO');
  const [orders, setOrders] = useState<Order[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [showClientList, setShowClientList] = useState(false);

  const [isAvulso, setIsAvulso] = useState(false);
  const [avulsoData, setAvulsoData] = useState({ name: '', phone: '', address: '' });

  const [tableNumberInput, setTableNumberInput] = useState('');
  const [tableNumber, setTableNumber] = useState<number | ''>('');
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  
  const [pendingTables, setPendingTables] = useState<TableSession[]>([]);
  const [isLoadingTable, setIsLoadingTable] = useState(false);
  const [currentTableStatus, setCurrentTableStatus] = useState<OrderStatus | null>(null);

  const [alertConfig, setAlertConfig] = useState<{isOpen: boolean, title: string, message: string, onConfirm: () => void, type: 'INFO' | 'DANGER'}>({
    isOpen: false, title: '', message: '', onConfirm: () => {}, type: 'INFO'
  });

  const showAlert = (title: string, message: string, type: 'INFO' | 'DANGER' = 'INFO') => {
    setAlertConfig({ isOpen: true, title, message, onConfirm: () => setAlertConfig(prev => ({...prev, isOpen: false})), type });
  };

  useEffect(() => {
    refreshAllData();
  }, []);

  const refreshAllData = async () => {
    const [p, o, s, c, ts] = await Promise.all([
      db.getProducts(),
      db.getOrders(),
      db.getSettings(),
      db.getClients(),
      db.getTableSessions()
    ]);
    setProducts(p);
    setOrders(o);
    setBusinessSettings(s);
    setClients(c);
    setPendingTables(ts.filter(t => t.status === 'billing'));
  };

  const addToCart = (product: Product) => {
    setCart(prev => [...prev, { 
      uid: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      productId: product.id, 
      quantity: 1, 
      price: product.price,
      isReady: false
    }]);
  };

  // Função para remover apenas 1 unidade de um produto agrupado
  const removeFromCart = (productId: string) => {
    setCart(prev => {
      const idx = prev.findLastIndex(it => it.productId === productId);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 1);
      return next;
    });
  };

  const loadTableSession = async (sess: TableSession) => {
    setIsLoadingTable(true);
    setCart(sess.items);
    setSaleType(SaleType.TABLE);
    setTableNumber(sess.tableNumber);
    setTableNumberInput(sess.tableNumber.toString());
    
    const tableOrder = orders.find(o => o.id === `TABLE-${sess.tableNumber}`);
    setCurrentTableStatus(tableOrder?.status || OrderStatus.PENDING);
    
    if (sess.clientId) {
        const cl = clients.find(c => c.id === sess.clientId);
        if (cl) setSelectedClient(cl);
    } else if (sess.clientName) {
        const cl = clients.find(c => c.name === sess.clientName);
        if (cl) setSelectedClient(cl);
    }

    setTimeout(() => setIsLoadingTable(false), 500);
  };

  const handleManualTableLoad = async () => {
    const num = parseInt(tableNumberInput);
    if (isNaN(num)) return showAlert("Erro", "Digite um número de mesa válido.", "DANGER");
    
    const allSess = await db.getTableSessions();
    const sess = allSess.find(t => t.tableNumber === num);
    
    if (sess) {
      loadTableSession(sess);
    } else {
      showAlert("Mesa Vazia", "Mesa não encontrada ou não possui consumo ativo.", "INFO");
    }
  };

  const handleLaunchToTable = async () => {
    const num = parseInt(tableNumberInput);
    if (isNaN(num)) return showAlert("Erro", "Selecione ou digite uma mesa válida.", "DANGER");
    if (cart.length === 0) return showAlert("Carrinho Vazio", "Adicione produtos antes de lançar.", "INFO");

    const allSess = await db.getTableSessions();
    const existingSess = allSess.find(t => t.tableNumber === num);
    
    if (!existingSess) {
      return showAlert("Mesa Inativa", "Esta mesa não possui uma sessão ativa iniciada por um garçom.", "DANGER");
    }

    const mergedItems = [...existingSess.items, ...cart];
    
    const updatedSess: TableSession = {
      ...existingSess,
      items: mergedItems,
    };

    const kitchenOrder: Order = {
      id: `TABLE-${num}`,
      clientId: existingSess.clientId || 'ANONYMOUS',
      clientName: existingSess.clientName || `Mesa ${num}`,
      items: mergedItems,
      total: mergedItems.reduce((acc, it) => acc + (it.price * it.quantity), 0),
      status: OrderStatus.PREPARING,
      type: SaleType.TABLE,
      createdAt: existingSess.startTime,
      tableNumber: num,
      waiterId: existingSess.waiterId
    };

    await db.saveTableSession(updatedSess);
    await db.saveOrder(kitchenOrder, currentUser);
    await db.logAction(currentUser, 'TABLE_ADD_ITEM', `Lançamento PDV na Mesa ${num}.`);

    showAlert("Sucesso", `Produtos lançados com sucesso na Mesa ${num}.`);
    
    setCart([]);
    setTableNumber('');
    setTableNumberInput('');
    setCurrentTableStatus(null);
    await refreshAllData();
  };

  const handleFinalize = async () => {
    if (cart.length === 0) return;

    const isTableSale = saleType === SaleType.TABLE;
    const isDelivery = saleType === SaleType.OWN_DELIVERY;
    const finalTableNum = isTableSale ? parseInt(tableNumberInput) : null;

    if (isTableSale) {
      if (isNaN(finalTableNum!)) return showAlert("Erro", "Por favor, informe o número da mesa.", "DANGER");
      const tableOrder = orders.find(o => o.id === `TABLE-${finalTableNum}`);
      if (tableOrder && tableOrder.status === OrderStatus.PREPARING) {
        return showAlert("Produção Ativa", "ATENÇÃO: Checkout bloqueado. Esta mesa ainda possui itens EM PREPARO na cozinha.", "DANGER");
      }
    }

    if (isDelivery) {
        if (isAvulso) {
            if (!avulsoData.name || !avulsoData.address || !avulsoData.phone) {
                return showAlert("Dados Faltantes", "Para Delivery Avulso, preencha Nome, Endereço e Telefone.", "DANGER");
            }
        } else {
            if (!selectedClient) {
                return showAlert("Cliente Requerido", "Para Delivery, selecione um cliente cadastrado ou use a opção 'Avulso'.", "DANGER");
            }
        }
    }

    const finalClientName = isTableSale 
        ? (pendingTables.find(t => t.tableNumber === finalTableNum)?.clientName || `Mesa ${finalTableNum}`) 
        : (isAvulso ? avulsoData.name : (selectedClient?.name || 'Consumidor Padrão'));

    const finalAddress = isDelivery 
        ? (isAvulso ? avulsoData.address : (selectedClient?.addresses[0] || 'Endereço não informado'))
        : (isTableSale ? (pendingTables.find(t => t.tableNumber === finalTableNum)?.clientAddress || undefined) : undefined);

    const finalPhone = isDelivery 
        ? (isAvulso ? avulsoData.phone : (selectedClient?.phone || 'N/A'))
        : (isTableSale ? (pendingTables.find(t => t.tableNumber === finalTableNum)?.clientPhone || undefined) : undefined);

    const existingTableOrderId = isTableSale ? `TABLE-${finalTableNum}` : null;

    const orderData: Order = {
      id: existingTableOrderId || editingOrderId || `PED-${Date.now()}`,
      clientId: isTableSale ? 'ANONYMOUS' : (isAvulso ? 'AVULSO' : (selectedClient?.id || 'ANONYMOUS')),
      clientName: finalClientName,
      clientAddress: finalAddress,
      clientPhone: finalPhone,
      items: [...cart],
      total: cart.reduce((acc, item) => acc + (item.price * item.quantity), 0),
      status: isTableSale ? OrderStatus.DELIVERED : OrderStatus.PREPARING,
      type: saleType,
      createdAt: (existingTableOrderId || editingOrderId) ? orders.find(o => o.id === (existingTableOrderId || editingOrderId))?.createdAt || new Date().toISOString() : new Date().toISOString(),
      paymentMethod: paymentMethod,
      tableNumber: isTableSale ? finalTableNum! : undefined,
      waiterId: isTableSale ? orders.find(o => o.id === existingTableOrderId)?.waiterId : undefined
    };

    await db.saveOrder(orderData, currentUser);
    if (isTableSale) await db.deleteTableSession(finalTableNum!);
    
    setCart([]);
    setSelectedClient(null);
    setClientSearch('');
    setTableNumber('');
    setTableNumberInput('');
    setCurrentTableStatus(null);
    setIsAvulso(false);
    setAvulsoData({ name: '', phone: '', address: '' });
    setPrintingOrder(orderData);
    await refreshAllData();
  };

  const getFriendlySaleType = (type: SaleType | string) => {
    switch (type) {
      case SaleType.COUNTER: return 'Balcão';
      case SaleType.TABLE: return 'Mesa';
      case SaleType.OWN_DELIVERY: return 'Delivery';
      default: return type;
    }
  };

  // Cálculo de itens agrupados para exibição na área de pagamentos e cupons
  const groupedCart = useMemo(() => {
    const grouped: Record<string, { product: Product | undefined, quantity: number, price: number }> = {};
    cart.forEach(item => {
      if (!grouped[item.productId]) {
        grouped[item.productId] = {
          product: products.find(p => p.id === item.productId),
          quantity: 0,
          price: item.price
        };
      }
      grouped[item.productId].quantity += item.quantity;
    });
    return Object.entries(grouped);
  }, [cart, products]);

  const groupedPrintingItems = useMemo(() => {
    if (!printingOrder) return [];
    const grouped: Record<string, { product: Product | undefined, quantity: number, price: number }> = {};
    printingOrder.items.forEach(item => {
      if (!grouped[item.productId]) {
        grouped[item.productId] = {
          product: products.find(p => p.id === item.productId),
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
        <CustomAlert {...alertConfig} onConfirm={alertConfig.onConfirm} />
        
        <div className="flex gap-6 flex-1 min-h-0">
          <div className="w-72 flex flex-col gap-4 shrink-0">
            <div className="bg-orange-50 p-6 rounded-[2rem] border border-orange-100 flex-1 flex flex-col overflow-hidden">
               <h3 className="text-[10px] font-black text-orange-600 uppercase tracking-widest mb-4 flex items-center gap-2">
                 <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse"></div>
                 Aguardando Recebimento
               </h3>
               <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                  {pendingTables.length > 0 ? pendingTables.map(t => (
                    <button 
                      key={t.tableNumber} 
                      onClick={() => loadTableSession(t)}
                      className={`w-full p-4 bg-white rounded-2xl shadow-sm border border-transparent hover:border-orange-500 hover:shadow-md transition-all text-left group ${tableNumber === t.tableNumber ? 'ring-4 ring-orange-500 border-orange-500' : ''}`}
                    >
                       <p className="font-black text-slate-800 text-sm uppercase">Mesa {t.tableNumber}</p>
                       <p className="text-[9px] font-black text-slate-400 uppercase mt-0.5 truncate">{t.clientName || 'S/ Identificação'}</p>
                       <p className="text-[10px] font-bold text-orange-500 mt-1 uppercase tracking-tighter">Total: R$ {t.items.reduce((acc, it) => acc + (it.price * it.quantity), 0).toFixed(2)}</p>
                    </button>
                  )) : (
                    <div className="text-center py-10 opacity-40">
                       <p className="text-[10px] text-slate-400 font-bold uppercase italic">Nenhuma mesa pendente</p>
                    </div>
                  )}
               </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex gap-2 mb-6 overflow-x-auto pb-2 shrink-0">
              {['Todos', ...new Set(products.map(p => p.category))].map(cat => (
                <button key={cat} onClick={() => setActiveCategory(cat)} className={`px-4 py-2 rounded-full whitespace-nowrap text-[10px] font-black uppercase tracking-widest ${activeCategory === cat ? 'bg-blue-600 text-white shadow-lg shadow-blue-100' : 'bg-white text-slate-600 shadow-sm border'}`}>{cat}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 overflow-y-auto pr-2">
              {products.filter(p => activeCategory === 'Todos' || p.category === activeCategory).map(product => (
                <button key={product.id} onClick={() => addToCart(product)} className="bg-white p-4 rounded-3xl shadow-sm border border-slate-50 hover:border-blue-300 hover:scale-[1.02] transition-all text-left group">
                  <div className="w-full h-32 bg-slate-50 rounded-2xl mb-3 flex items-center justify-center overflow-hidden">
                    <img src={formatImageUrl(product.imageUrl)} onError={e => e.currentTarget.src = PLACEHOLDER_FOOD_IMAGE} className="max-h-full object-contain group-hover:scale-110 transition-transform" />
                  </div>
                  <p className="font-black text-slate-800 line-clamp-1 uppercase text-[10px] tracking-tighter">{product.name}</p>
                  <p className="text-blue-600 font-black mt-1">R$ {product.price.toFixed(2)}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="w-96 bg-white rounded-3xl border border-slate-100 shadow-sm flex flex-col shrink-0 overflow-hidden relative border-l-4 border-l-blue-600/10">
             {isLoadingTable && (
               <div className="absolute inset-0 z-20 bg-white/80 backdrop-blur-sm flex items-center justify-center animate-in fade-in duration-300">
                  <div className="flex flex-col items-center gap-4">
                     <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
                     <p className="text-[10px] font-black text-orange-600 uppercase tracking-widest">Sincronizando Mesa...</p>
                  </div>
               </div>
             )}

             <div className="p-8 border-b border-slate-50">
                <h3 className="font-black text-xl text-slate-800 uppercase tracking-tighter">Área de Pagamento</h3>
                <div className="mt-6 space-y-4">
                   <div className="flex gap-2 bg-slate-100 p-1.5 rounded-2xl">
                      {[SaleType.COUNTER, SaleType.TABLE, SaleType.OWN_DELIVERY].map(type => (
                        <button 
                          key={type} 
                          onClick={() => {
                            setSaleType(type);
                            if (type !== SaleType.TABLE) {
                              setTableNumber('');
                              setTableNumberInput('');
                              setCurrentTableStatus(null);
                            }
                          }} 
                          className={`flex-1 py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${saleType === type ? 'bg-white text-blue-600 shadow-md' : 'text-slate-400'}`}
                        >
                          {getFriendlySaleType(type)}
                        </button>
                      ))}
                   </div>

                   {saleType === SaleType.TABLE && (
                     <div className="space-y-3 animate-in slide-in-from-top-2 duration-300">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Identificar Mesa</label>
                        <div className="flex gap-2">
                          <input type="number" placeholder="Mesa" value={tableNumberInput} onChange={e => setTableNumberInput(e.target.value)} className="w-full p-4 bg-slate-100 border-none rounded-2xl text-[11px] font-black outline-none focus:ring-2 focus:ring-orange-500" />
                          <button onClick={handleManualTableLoad} className="bg-orange-500 text-white px-4 rounded-2xl hover:bg-orange-600 transition-all shadow-lg shadow-orange-100"><Icons.View /></button>
                        </div>
                     </div>
                   )}

                   {saleType !== SaleType.TABLE && (
                     <div className="space-y-4 animate-in slide-in-from-top-2 duration-300">
                        <div className="flex items-center justify-between px-2">
                           <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Identificação do Cliente</label>
                           <button onClick={() => { setIsAvulso(!isAvulso); setSelectedClient(null); setClientSearch(''); }} className={`text-[9px] font-black uppercase px-2 py-1 rounded-lg transition-all ${isAvulso ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
                             {isAvulso ? 'Cadastrado?' : 'Avulso?'}
                           </button>
                        </div>

                        {isAvulso ? (
                           <div className="space-y-2 animate-in zoom-in-95">
                              <input type="text" placeholder="Nome do Cliente" value={avulsoData.name} onChange={e => setAvulsoData({...avulsoData, name: e.target.value})} className="w-full p-3 bg-slate-100 border-none rounded-xl text-[10px] font-black uppercase outline-none focus:ring-2 focus:ring-blue-500" />
                              <input type="text" placeholder="Telefone" value={avulsoData.phone} onChange={e => setAvulsoData({...avulsoData, phone: e.target.value})} className="w-full p-3 bg-slate-100 border-none rounded-xl text-[10px] font-black uppercase outline-none focus:ring-2 focus:ring-blue-500" />
                              {saleType === SaleType.OWN_DELIVERY && (
                                <textarea placeholder="Endereço Completo de Entrega" value={avulsoData.address} onChange={e => setAvulsoData({...avulsoData, address: e.target.value})} className="w-full p-3 bg-slate-100 border-none rounded-xl text-[10px] font-black uppercase outline-none focus:ring-2 focus:ring-blue-500 h-20 resize-none" />
                              )}
                           </div>
                        ) : (
                          <div className="relative">
                            <input type="text" className="w-full p-4 bg-slate-100 border-none rounded-2xl text-[10px] font-black uppercase tracking-widest outline-none focus:ring-2 focus:ring-blue-500" placeholder="Buscar Cliente (CRM)..." value={clientSearch} onChange={(e) => { setClientSearch(e.target.value); setShowClientList(true); }} />
                            {showClientList && clientSearch && (
                              <div className="absolute z-30 w-full bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-40 overflow-y-auto mt-2 p-2">
                                 {clients.filter(c => c.name.toLowerCase().includes(clientSearch.toLowerCase())).map(c => (
                                   <button key={c.id} onClick={() => { setSelectedClient(c); setClientSearch(c.name); setShowClientList(false); }} className="w-full text-left p-3 hover:bg-slate-50 border-b last:border-0 rounded-lg">
                                      <p className="text-[10px] font-black text-slate-800 uppercase tracking-tighter">{c.name}</p>
                                      <p className="text-[8px] text-slate-400 truncate">{c.addresses[0]}</p>
                                   </button>
                                 ))}
                              </div>
                            )}
                            {selectedClient && (
                              <div className="mt-2 bg-blue-50 p-4 rounded-2xl border border-blue-100 flex flex-col gap-1">
                                <div className="flex justify-between items-center">
                                  <span className="text-[10px] font-black text-blue-700 uppercase">{selectedClient.name}</span>
                                  <button onClick={() => setSelectedClient(null)} className="text-blue-400 font-black">×</button>
                                </div>
                                <p className="text-[8px] text-blue-500 font-bold uppercase truncate">{selectedClient.addresses[0]}</p>
                              </div>
                            )}
                          </div>
                        )}
                     </div>
                   )}

                   <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className="w-full p-4 bg-slate-100 border-none rounded-2xl text-[10px] font-black uppercase tracking-widest outline-none focus:ring-2 focus:ring-blue-500 font-bold">
                    <option value="DINHEIRO">Dinheiro Espécie</option>
                    <option value="PIX">Pagamento Via PIX</option>
                    <option value="CRÉDITO">Cartão de Crédito</option>
                    <option value="DÉBITO">Cartão de Débito</option>
                   </select>
                </div>
             </div>

             <div className="flex-1 overflow-y-auto p-8 space-y-4 font-receipt text-[11px]">
                {groupedCart.length > 0 ? groupedCart.map(([id, data]) => (
                  <div key={id} className={`flex justify-between items-center border-b border-dotted pb-2 ${saleType === SaleType.TABLE && currentTableStatus === OrderStatus.PREPARING ? 'animate-moderate-blink text-orange-600' : ''}`}>
                    <div className="flex-1">
                      <p className="font-black uppercase text-slate-800">{data.product?.name || '...'}</p>
                      <p className="text-slate-400 font-bold">{data.quantity} x R$ {data.price.toFixed(2)}</p>
                    </div>
                    {saleType !== SaleType.TABLE && (
                        <button onClick={() => removeFromCart(id)} className="text-red-300 font-black px-2 hover:text-red-500 transition-colors" title="Remover 1 Unid.">×</button>
                    )}
                  </div>
                )) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-300 opacity-50 italic text-center">
                    <p>Terminal Pronto para Venda</p>
                  </div>
                )}
             </div>

             <div className="p-8 bg-slate-50 border-t border-slate-100">
                <div className="flex justify-between items-end mb-6 font-receipt"><span className="font-black text-slate-400 uppercase text-[10px] tracking-widest">VALOR FINAL</span><span className="text-4xl font-black text-blue-600 tracking-tighter">R$ {cart.reduce((acc, item) => acc + (item.price * item.quantity), 0).toFixed(2)}</span></div>
                
                {saleType === SaleType.TABLE && tableNumberInput && (
                  <button onClick={handleLaunchToTable} disabled={cart.length === 0} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-4 rounded-2xl shadow-xl uppercase text-[10px] tracking-widest transition-all active:scale-95 disabled:opacity-30 mb-2">Lançar na Mesa</button>
                )}

                <button 
                  onClick={handleFinalize} 
                  disabled={cart.length === 0 || (saleType === SaleType.TABLE && !tableNumberInput)} 
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-5 rounded-2xl shadow-xl uppercase text-[10px] tracking-widest transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  Finalizar Venda
                </button>
             </div>
          </div>
        </div>

      {printingOrder && businessSettings && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md">
          <div className="relative w-full max-w-[80mm] bg-white p-8 border border-dashed shadow-2xl font-receipt text-[11px] text-black is-receipt animate-in zoom-in duration-200">
             <div className="text-center mb-6 border-b border-dashed pb-4">
                <h2 className="font-black text-sm uppercase tracking-tighter">{businessSettings.name}</h2>
                <p className="text-[9px] font-bold mt-1 uppercase">Comprovante de Pagamento</p>
             </div>
             <div className="space-y-1 mb-4">
                <p>DATA: {new Date(printingOrder.createdAt).toLocaleString('pt-BR')}</p>
                <p>CLIENTE: {printingOrder.clientName}</p>
                {printingOrder.clientPhone && <p>FONE: {printingOrder.clientPhone}</p>}
                {printingOrder.clientAddress && (
                  <p className="font-bold border-t border-dashed mt-2 pt-1 uppercase leading-tight">ENTREGA: {printingOrder.clientAddress}</p>
                )}
                {printingOrder.tableNumber && <p className="font-black">MESA: {printingOrder.tableNumber}</p>}
                <p>MÉTODO: {printingOrder.paymentMethod || 'DINHEIRO'}</p>
             </div>
             <div className="border-t border-dashed my-3 py-3">
                {groupedPrintingItems.map(([id, data]) => (
                  <div key={id} className="flex justify-between font-black uppercase py-0.5">
                    <span>{data.quantity}x {data.product?.name.substring(0, 18)}</span>
                    <span>R$ {(data.quantity * data.price).toFixed(2)}</span>
                  </div>
                ))}
             </div>
             <div className="flex justify-between items-end border-t border-dashed pt-4 mb-6">
                <span className="font-black text-[9px] uppercase tracking-widest">TOTAL:</span>
                <span className="text-2xl font-black">R$ {printingOrder.total.toFixed(2)}</span>
             </div>
             <div className="flex gap-2 no-print">
                <button onClick={() => window.print()} className="flex-1 bg-slate-900 text-white py-4 rounded-2xl font-black uppercase text-[10px] shadow-xl">Imprimir</button>
                <button onClick={() => setPrintingOrder(null)} className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black uppercase text-[10px]">Fechar</button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default POS;
